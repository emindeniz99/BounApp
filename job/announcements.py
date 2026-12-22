"""Cafeteria announcements: announcements.json from the cafeteria site.

The site lists its announcement URLs in an XML sitemap,
https://yemekhane.bogazici.edu.tr/tr/site/announcements. Two things about it,
seen on 2026-12-07:

- Its URLs name the host bogazici.edu.tr, which answers with the
  university's own announcement list, not the cafeteria's announcement. The
  same path on yemekhane.bogazici.edu.tr is the announcement, so only the
  path is taken from the sitemap.
- It is newest first except for four 2026 menu notices (ids 5325-5333)
  appended at the end. The site numbers announcements in the order it makes
  them, so the newest are chosen by id, which needs no page fetch.

Titles, dates and text are only on each announcement's page. A page is
fetched once: an announcement already in announcements.json keeps what the
file has, including first_seen, the Istanbul date this job first saw it.
So a later edit on the site does not reach the file.

A page is checked to be the announcement asked for (its canonical URL ends
in the id) and to have a title and a date; anything else fails the source.
A failing page is left out and tried again on the next run.
"""

import datetime
import html.parser
import re
import time
import urllib.parse
from xml.etree import ElementTree

SITE = "https://yemekhane.bogazici.edu.tr"
SITEMAP = f"{SITE}/tr/site/announcements"
KEEP = 50  # announcements in the file
BODY_CHARS = 400  # the body is a preview; the link has the rest
PAGE_INTERVAL = 1.0  # seconds between the starts of two page requests
# A first run sees the site's whole backlog on one day. An announcement counts
# as new only when it was published at most this long before the job saw it.
FRESH = datetime.timedelta(days=7)
MONTHS = {
    m: i
    for i, m in enumerate(
        ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"],
        1,
    )
}
# Price changes are announced as "Öğrenci Yemek Ücretlerinin Güncellenmesi" and
# "Personel ve Misafir Yemek Ücretlerinin Güncellenmesi (Hakkında)". The prices
# are in the text (lines per meal, or a table by salary band); job/prices.py
# reads them from the announcement's page into prices.json.
PRICE_UPDATE = re.compile(r"ücret\w* güncel")
AUDIENCES = {"student": "öğrenci", "staff": "personel"}
BLOCKS = {"p", "br", "div", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "table", "ul", "ol"}


def lower(text):
    return text.replace("İ", "i").replace("I", "ı").lower()


def sitemap(data):
    """[(id, url on the cafeteria host)] in the sitemap's order.

    XML note: CPython's expat limits entity expansion and ElementTree fetches
    no external entities, so the university's file is parsed with the
    standard library.
    """
    root = ElementTree.fromstring(data)  # noqa: S314 (see the note above)
    entries = []
    for loc in root.iter():
        if not loc.tag.endswith("}loc") and loc.tag != "loc":
            continue
        path = urllib.parse.urlsplit((loc.text or "").strip()).path
        m = re.fullmatch(r"/tr/announcements/[\w-]+/(\d+)", path)
        if not m:
            raise ValueError(f"unexpected announcement URL in the sitemap: {loc.text!r}")
        entries.append((m[1], SITE + path))
    if not entries:
        raise ValueError(f"no announcement URLs in {SITEMAP}")
    return entries


class Page(html.parser.HTMLParser):
    """The canonical URL, title, date and text of an announcement page."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.canonical = None
        self.title = self.date = None
        self.lines = []
        self._header = self._title = self._date_box = self._date = False
        self._body = 0  # div depth inside the description; 0 is outside
        self._line = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get("class") or "").split()
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical = a.get("href")
        if self._body:
            if tag == "div":
                self._body += 1
            if tag in BLOCKS:
                self._break()
            elif tag == "td":
                self._line.append(" ")
            return
        if tag == "div" and "inner-page__content-description" in classes and self.title is not None:
            self._body = 1
        elif tag == "div" and "inner-page__content-header" in classes:
            self._header = True
        elif tag == "h2" and "title" in classes and self._header and self.title is None:
            self._title, self.title = True, ""
        elif tag == "div" and "date-box" in classes:
            self._date_box = True
        elif tag == "div" and "text" in classes and self._date_box and self.date is None:
            self._date, self.date = True, ""

    def handle_endtag(self, tag):
        if self._body:
            if tag == "div":
                self._body -= 1
            if tag in BLOCKS:
                self._break()
        elif tag == "h2" and self._title:
            self._title = self._header = False
        elif tag == "div" and self._date:
            self._date = self._date_box = False

    def handle_data(self, data):
        if self._title:
            self.title += data
        elif self._date:
            self.date += data
        elif self._body:
            self._line.append(data)

    def _break(self):
        line = " ".join("".join(self._line).split())
        if line:
            self.lines.append(line)
        self._line = []


def parse_date(text):
    """'13 Kasım 2026' -> '2026-11-13'."""
    m = re.fullmatch(r"(\d{1,2}) (\w+) (\d{4})", " ".join(lower(text).split()))
    if not m or m[2] not in MONTHS:
        raise ValueError(f"unrecognised date {text!r}")
    return datetime.date(int(m[3]), MONTHS[m[2]], int(m[1])).isoformat()


def preview(lines):
    """The text as plain lines, cut at a word before BODY_CHARS."""
    text = "\n".join(lines)
    if len(text) <= BODY_CHARS:
        return text
    cut = text[: BODY_CHARS - 1]
    return cut[: max(cut.rfind(" "), cut.rfind("\n"))].rstrip(" ,;:") + "…"


def parse(page, announcement_id, url):
    """{"title", "date", "body"} from the page; ValueError when it is not that announcement."""
    p = Page()
    p.feed(page)
    p.close()
    if not p.canonical or not re.search(rf"/{announcement_id}/?$", p.canonical):
        raise ValueError(f"{url} is not announcement {announcement_id} (canonical {p.canonical!r})")
    title = " ".join((p.title or "").split())
    if not title:
        raise ValueError(f"no title on {url}")
    if not p.date:
        raise ValueError(f"no date on {url}")
    p._break()
    return {"title": title, "date": parse_date(p.date), "body": preview(p.lines)}


def fresh(a):
    """Published at most FRESH before the job first saw it: not part of a backlog."""
    return a["date"] >= (datetime.date.fromisoformat(a["first_seen"]) - FRESH).isoformat()


def is_new(a, today, days=7):
    """First seen within the last `days` days, today included, and fresh."""
    return fresh(a) and a["first_seen"] > (today - datetime.timedelta(days=days)).isoformat()


def price_announcements(items):
    """{"student": id, "staff": id}: the newest price update for each, where there is one."""
    out = {}
    for a in items:  # newest first
        title = lower(a["title"])
        if PRICE_UPDATE.search(title):
            for audience, word in AUDIENCES.items():
                if word in title:
                    out.setdefault(audience, a["id"])
    return out


def document(get, previous, today, sleep=time.sleep, clock=time.monotonic):
    """(announcements.json document, [errors]).

    Raises when the sitemap is unreadable or lists fewer than half as many as
    the file has, or when no announcement could be read at all, so an empty
    file is never written and a cut-off list never costs the others their
    first_seen.
    """
    entries = sitemap(get(SITEMAP))
    newest = sorted(dict(entries).items(), key=lambda e: int(e[0]), reverse=True)[:KEEP]
    known = {a["id"]: a for a in (previous or {}).get("announcements", [])}
    if len(newest) * 2 < len(known):
        raise ValueError(f"{SITEMAP} lists {len(newest)} announcements, the file has {len(known)}; kept the file")
    items, errors, started = [], [], None
    for announcement_id, url in newest:
        if announcement_id in known:
            items.append(known[announcement_id])
            continue
        if started is not None:
            sleep(max(0.0, PAGE_INTERVAL - (clock() - started)))
        started = clock()
        try:
            found = parse(get(url).decode("utf-8", "replace"), announcement_id, url)
        except Exception as e:  # reported with the source; the others are still written
            errors.append(e)
            continue
        items.append({"id": announcement_id, "url": url, **found, "first_seen": today.isoformat()})
    if not items:
        raise errors[0] if errors else ValueError(f"no announcements in {SITEMAP}")
    items.sort(key=lambda a: (a["date"], int(a["id"])), reverse=True)
    doc = {"source": SITEMAP, "announcements": items}
    if prices := price_announcements(items):
        doc["prices"] = prices
    return doc, errors
