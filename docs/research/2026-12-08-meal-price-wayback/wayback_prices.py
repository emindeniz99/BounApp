"""Search the Wayback Machine for Boğaziçi cafeteria meal prices, 2000 to 2024.

Used for docs/research/2026-12-08-meal-price-wayback.md. The session that
wrote it cannot reach web.archive.org, so this runs once on GitHub's runners
(.github/workflows/research-wayback-prices-4.yml on a research branch) and
commits what it found.

    python3 -I wayback_prices.py OUT_DIR

Runs 1 to 3 asked the CDX index for whole sites and URL prefixes. Run 1's
subdomain listing put URLs with people's names into a commit, and
archive.org refused GitHub's runners after about one request a minute, so
those runs read 6 to 30 captures each. Run 4, this version, asks the index
only for the exact pages the note's "next targets" list names (or a narrow
prefix under one of them), keeps only rows for those pages, waits 60
seconds between requests and reads in this order, so a timeout leaves the
most wanted pages read:

    a. The main site's "Yemek ve Kantin" page (tr_TR and tr-TR, both
       domains, and an English page about food if the index has one): one
       capture per quarter from 2014-10 to 2019-12, then one per half year
       to 2023, nearest to mid-2017 first.
    b. Every distinct capture of the cafeteria front pages,
       yemekhane.boun.edu.tr/ (2020 to 2023) and yemekhane.bogazici.edu.tr/
       (2023-11 to 2024-08), that no earlier run read.
    c. The old main site, 2000 to 2011: campus/cafeteria/,
       campus/repairs/kafeterya.html, services/yemek_listesi.html (one a
       year), its yemek_listesi_files/sheet00N pages (one per sheet a year),
       government/yemekhane_denetleme.html, government/rules/yemekbursu.pdf.
    d. With time left, more Turkish "Yemek ve Kantin" captures from 2016 to
       2018, one a month, nearest to mid-2017 first.

Keeps only text around a price (TL, YTL, ₺, lira, kuruş) that has a meal
word nearby, with e-mail addresses, phone numbers and names after a title
removed. No page is saved. Writes OUT_DIR/cdx.json (each query and the
captures it listed of the target pages), OUT_DIR/fetches.json (one entry
per fetch) and OUT_DIR/snippets.json (each distinct snippet once, with
every capture that showed it), rewritten after every fetch so a run cut
short still leaves what it read.
"""

import html.parser
import io
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
import zlib
from pathlib import Path

CDX = "https://web.archive.org/cdx/search/cdx"
UA = "boun.app research (https://boun.app; one-off archive search)"
FETCH_CAP = 320
LINKED_CAP = 15  # of FETCH_CAP, for fee documents linked from fetched pages
SLEEP = 60  # seconds between requests: archive.org refused runners asking faster
MAX_BYTES = 4_000_000
CDX_DEADLINE = 40 * 60
DEADLINE = 315 * 60  # no fetch starts later; the step stops at 330 minutes, the job at 340
START = time.monotonic()

OK = "statuscode:200"
FOOD_EN = r"original:(?i).*(yemek|kantin|food|cafeteria|dining|meal|restaurant).*"

# (group, name, url, extra CDX parameters, rows kept). Without matchType the
# index matches the URL exactly; it ignores "www." and the scheme.
KANTIN = "Content/Kampus_Yasami/KampusYemekKantin"
QUERIES = [
    ("a-tr", "boun-tr_TR", f"boun.edu.tr/tr_TR/{KANTIN}", {}, None),
    ("a-tr", "boun-tr-TR", f"boun.edu.tr/tr-TR/{KANTIN}", {}, None),
    ("a-tr", "bogazici-tr_TR", f"bogazici.edu.tr/tr_TR/{KANTIN}", {}, None),
    ("a-tr", "bogazici-tr-TR", f"bogazici.edu.tr/tr-TR/{KANTIN}", {}, None),
    # The English page's path is not known; ask the English content pages
    # for meal words in the URL and keep only those rows.
    ("a-en", "boun-en_US", "boun.edu.tr/en_US/Content/", {"matchType": "prefix", "filter": FOOD_EN}, FOOD_EN),
    ("a-en", "boun-en-US", "boun.edu.tr/en-US/Content/", {"matchType": "prefix", "filter": FOOD_EN}, FOOD_EN),
    ("a-en", "bogazici-en_US", "bogazici.edu.tr/en_US/Content/", {"matchType": "prefix", "filter": FOOD_EN}, FOOD_EN),
    ("a-en", "bogazici-en-US", "bogazici.edu.tr/en-US/Content/", {"matchType": "prefix", "filter": FOOD_EN}, FOOD_EN),
    ("b", "yemekhane-boun", "yemekhane.boun.edu.tr/", {}, None),
    ("b", "yemekhane-bogazici", "yemekhane.bogazici.edu.tr/", {}, None),
    ("c", "campus-cafeteria", "boun.edu.tr/campus/cafeteria/", {"matchType": "prefix"}, None),
    ("c", "repairs-kafeterya", "boun.edu.tr/campus/repairs/kafeterya.html", {}, None),
    ("c", "yemek-listesi", "boun.edu.tr/services/yemek_listesi.html", {}, None),
    ("c", "yemek-listesi-sheets", "boun.edu.tr/services/yemek_listesi_files/sheet", {"matchType": "prefix"}, None),
    ("c", "yemekhane-denetleme", "boun.edu.tr/government/yemekhane_denetleme.html", {}, None),
    ("c", "yemekbursu", "boun.edu.tr/government/rules/yemekbursu.pdf", {}, None),
]
# Date ranges per group, inclusive, as CDX timestamps.
RANGES = {"a-tr": ("20141001", "20231231"), "a-en": ("20141001", "20231231"),
          "yemekhane-boun": ("20200101", "20231231"), "yemekhane-bogazici": ("20231101", "20240831"),
          "c": ("2000", "20111231"), "d": ("20160101", "20181231")}
EN_CAP = 40  # captures of English pages, in case the filter finds several
HOSTS = re.compile(r"(?i)^(www\.)?(yemekhane\.)?(boun|bogazici)\.edu\.tr(:80|:443)?$")
FIELDS = ["urlkey", "timestamp", "original", "mimetype", "digest", "length"]
DOC_EXT = re.compile(r"(?i)\.(pdf|docx?|xlsx?)(\?.*)?$")
FEE_WORD = re.compile(r"(?i)((u|%c3%bc|%fc|ü)cret|fiyat|tarife|price|fee)")

MONEY = re.compile(
    r"(?:(?:₺|YTL|TL)\s*(?P<a>\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?))"
    r"|(?:(?P<b>\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*[-.,]{0,2}\s*"
    r"(?:₺|YTL|YKr|TRL|TRY|TL|[Ll]ira|LİRA|LIRA|[Kk]uru[şs]|KURUŞ|Kr\b|kr\b))"
    r"(?![A-Za-zÇĞİÖŞÜçğıöşü])")
FOOD = re.compile(r"(yemek|öğle|ogle|öğlen|akşam|aksam|kahvalt|öğrenc|ogrenc|tabldot|fiş|fis\b|"
                  r"yemek kart|menü|menu|yemekhane|kafeterya|lunch|dinner|breakfast|meal|"
                  r"student|cafeteria|tabla|abonman|kupon|porsiyon|çorba|corba)")
# An amount without a currency ("2,50") counts when a meal word is just
# before it and a fee word ("ücret", "fiyat", "TL") is in the same table.
BARE = re.compile(r"(?<![\d.,])\d{1,3}(?:\.\d{3})*,\d{2}(?![\d.,])")
MEAL_NEAR = re.compile(r"(öğle|ogle|akşam|aksam|kahvalt|öğrenc|ogrenc|yemek|tabldot|menü|lunch|dinner|breakfast|student)")
FEE_NEAR = re.compile(r"(ücret|ucret|fiyat|tarife|tl\b|ytl|₺|price|fee)")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")
PHONE = re.compile(r"(\+?90[\s-]*)?\(?0?\s*2\d{2}\)?[\s-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}"
                   r"|(dahili|dâhili|ext\.?|tel\.?|telefon|faks|fax)\s*:?\s*[\d\s/-]{3,}", re.I)
UPPER = "A-ZÇĞİÖŞÜÂÎÛ"
NAMEWORD = rf"[{UPPER}][a-zçğıöşüâîû{UPPER}]+\.?"
TITLED = re.compile(
    rf"(?<![\w])(Prof\.|Doç\.|Dr\.|Öğr\.\s*Gör\.|Ögr\.\s*Gör\.|Arş\.\s*Gör\.|Uzm\.|Dyt\.|Yrd\.\s*Doç\.|"
    rf"Sayın|Sn\.|Mr\.|Mrs\.|Ms\.)(\s*(Prof\.|Doç\.|Dr\.))*(\s+{NAMEWORD}){{1,3}}")
ROLE = re.compile(
    rf"((Müdür(ü|ümüz)?|Sorumlusu|Diyetisyen(i)?|Şef(i)?|Başkanı|Koordinatör(ü)?|Uzmanı|"
    rf"Director|Manager|Dietitian|Coordinator)\s*:?\s*)((\s*{NAMEWORD}){{2,3}})")
WIDTH = 160  # characters of snippet each side of a price
CONTEXT = 300  # characters each side searched for a meal word


def elapsed():
    return time.monotonic() - START


def get(url, timeout=90, tries=3, limit=MAX_BYTES + 1, wait=120):
    """(status, content type, final URL, body); status 0 when it never answered.

    A refused or reset connection is retried after `wait` seconds, then
    twice that: archive.org refuses a client for a while when it asks too fast.
    """
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    error = ""
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                body = resp.read(limit)
                return resp.status, resp.headers.get("Content-Type", ""), resp.geturl(), body
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                return e.code, e.headers.get("Content-Type", "") if e.headers else "", url, b""
            error = f"HTTP {e.code}"
        except Exception as e:  # noqa: BLE001 (timeouts and resets: retry, then record)
            error = f"{type(e).__name__}: {e}"
        if attempt == tries - 1:
            break
        print(f"  retry {attempt + 1} after {error}; waiting {wait}s", flush=True)
        time.sleep(wait)
        wait *= 2
    return 0, error, url, b""


def cdx(pattern, extra):
    params = [("url", pattern), ("output", "json"), ("fl", ",".join(FIELDS)),
              ("collapse", "digest"), ("from", "2000"), ("to", "2024"), ("filter", OK), ("limit", "20000")]
    for key, value in extra.items():
        for v in value if isinstance(value, list) else [value]:
            params.append((key, v))
    url = f"{CDX}?{urllib.parse.urlencode(params)}"
    status, kind, _, body = get(url, timeout=240, tries=3, limit=50_000_000)
    if status != 200:
        raise RuntimeError(f"CDX answered {status} {kind}")
    rows = json.loads(body or b"[]")
    return url, [dict(zip(FIELDS, r)) for r in rows[1:]]  # the first row is the header


def norm(url):
    """A URL without scheme, port and www., to match captures across runs."""
    parts = urllib.parse.urlsplit(url)
    host = re.sub(r"^www\.|:\d+$", "", parts.netloc.lower())
    return f"{host}{parts.path.rstrip('/')}?{parts.query}"


def already_read():
    """(URL, timestamp) of every capture earlier runs read, from results/run-*/fetches.json."""
    done = set()
    for f in Path(__file__).parent.glob("results/run-*/fetches.json"):
        for e in json.loads(f.read_text(encoding="utf-8"))["fetches"]:
            if e.get("status") == 200:
                done.add((norm(e["url"]), e.get("captured") or e["timestamp"]))
    return done


def in_range(ts, key):
    lo, hi = RANGES[key]
    return lo <= ts[:len(lo)] and ts[:len(hi)] <= hi


def quarter(ts):
    return f"{ts[:4]}q{(int(ts[4:6]) - 1) // 3 + 1}"


def half(ts):
    return ts[:4] + ("a" if ts[4:6] <= "06" else "b")


def months_from_mid_2017(period):
    """Distance in months from 2017-07 to the middle of a period key."""
    year = int(period[:4])
    rest = period[4:]
    month = {"q1": 2, "q2": 5, "q3": 8, "q4": 11, "a": 4, "b": 10}.get(rest) or int(rest)
    return abs(year * 12 + month - (2017 * 12 + 7))


def first_per(rows, key):
    """The earliest row for each key(row), as {key: row}."""
    out = {}
    for r in sorted(rows, key=lambda r: r["timestamp"]):
        out.setdefault(key(r), r)
    return out


def plan(rows_by_query):
    """[(group, timestamp, original)] in fetch order: a, b, c, then d."""
    done = already_read()
    fresh = {name: [r for r in rows if (norm(r["original"]), r["timestamp"]) not in done]
             for name, rows in rows_by_query.items()}
    group_of = {name: group for group, name, *_ in QUERIES}

    # a: one Turkish capture per period; English ones per page and period.
    def period(r):
        return quarter(r["timestamp"]) if r["timestamp"] < "20200101" else half(r["timestamp"])

    tr = [r for n, rows in fresh.items() if group_of[n] == "a-tr" for r in rows if in_range(r["timestamp"], "a-tr")]
    en = [r for n, rows in fresh.items() if group_of[n] == "a-en" for r in rows if in_range(r["timestamp"], "a-en")
          and HOSTS.match(urllib.parse.urlsplit(r["original"]).netloc)]
    a = [(months_from_mid_2017(p), 0, r) for p, r in first_per(tr, period).items()]
    a += [(months_from_mid_2017(p), 1, r) for (p, _), r in
          first_per(en, lambda r: (period(r), r["urlkey"].replace("en-us", "en_us"))).items()]
    a.sort(key=lambda x: (x[0], x[1], x[2]["timestamp"]))
    en_left = EN_CAP
    order = []
    for _, lang, r in a:
        if lang == 1:
            if en_left == 0:
                continue
            en_left -= 1
        order.append(("a", r["timestamp"], r["original"]))

    # b: every capture not read before, oldest first.
    b = [r for n in ("yemekhane-boun", "yemekhane-bogazici") for r in fresh.get(n, []) if in_range(r["timestamp"], n)]
    order += [("b", r["timestamp"], r["original"]) for r in sorted(b, key=lambda r: r["timestamp"])]

    # c: the old main site, in the order the note lists it.
    for name in ("campus-cafeteria", "repairs-kafeterya", "yemek-listesi", "yemek-listesi-sheets",
                 "yemekhane-denetleme", "yemekbursu"):
        rows = [r for r in fresh.get(name, []) if in_range(r["timestamp"], "c")]
        if name == "yemek-listesi":
            rows = list(first_per(rows, lambda r: r["timestamp"][:4]).values())
        elif name == "yemek-listesi-sheets":
            sheet = lambda r: re.search(r"(?i)sheet(\d+)", r["original"]).group(1)  # noqa: E731
            rows = [r for r in rows if re.search(r"(?i)/yemek_listesi_files/sheet\d+\.html?$", r["original"])]
            rows = list(first_per(rows, lambda r: (r["timestamp"][:4], sheet(r))).values())
        order += [("c", r["timestamp"], r["original"]) for r in sorted(rows, key=lambda r: r["timestamp"])]

    # d: more Turkish captures around 2017, one a month, if time is left.
    taken = {ts for _, ts, _ in order}
    d = [r for r in tr if in_range(r["timestamp"], "d") and r["timestamp"] not in taken]
    d = sorted(first_per(d, lambda r: r["timestamp"][:6]).items(), key=lambda x: (months_from_mid_2017(x[0]), x[0]))
    order += [("d", r["timestamp"], r["original"]) for _, r in d]
    return order


class Text(html.parser.HTMLParser):
    """Visible text and document links of an HTML page."""

    BLOCK = {"p", "br", "div", "tr", "li", "td", "th", "h1", "h2", "h3", "h4", "table", "section"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.links, self.skip, self.href, self.anchor = [], [], 0, None, []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript"):
            self.skip += 1
        if tag in self.BLOCK:
            self.parts.append("\n")
        if tag == "td" or tag == "th":
            self.parts.append(" | ")
        if tag == "a":
            self.href, self.anchor = dict(attrs).get("href"), []

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript") and self.skip:
            self.skip -= 1
        if tag == "a" and self.href:
            self.links.append((self.href, " ".join(self.anchor)))
            self.href = None

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)
            if self.href:
                self.anchor.append(data)


def decode(body, kind):
    names = re.findall(r"charset=[\"']?([\w-]+)", kind)
    names += [n.decode("ascii") for n in re.findall(rb"charset=[\"']?([\w-]+)", body[:4000])]
    names += ["utf-8", "cp1254"]
    for name in names:
        try:
            return body.decode(name)
        except (LookupError, UnicodeDecodeError):
            continue
    return body.decode("cp1254", errors="replace")


def pdf_text(body):
    """Text drawn by Tj/TJ in a PDF's (Flate) streams. Crude: CID fonts give nothing."""
    out = []
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", body, re.S):
        data = m.group(1)
        try:
            data = zlib.decompress(data)
        except zlib.error:
            pass
        for t in re.finditer(rb"\[(.*?)\]\s*TJ|\((.*?)(?<!\\)\)\s*Tj|<([0-9A-Fa-f]+)>\s*Tj", data, re.S):
            if t.group(1) is not None:
                s = b"".join(re.findall(rb"\(((?:\\.|[^\\)])*)\)", t.group(1)))
            elif t.group(2) is not None:
                s = t.group(2)
            else:
                try:
                    s = bytes.fromhex(t.group(3).decode())
                except ValueError:
                    s = b""
            s = re.sub(rb"\\([()\\])", rb"\1", s)
            out.append(s.decode("cp1254", errors="replace"))
        out.append("\n")
    return " ".join(out)


def office_text(body):
    try:
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            xml = " ".join(z.read(n).decode("utf-8", "replace") for n in z.namelist()
                           if n.endswith(".xml") and ("document" in n or "sharedStrings" in n or "sheet" in n))
        return re.sub(r"<[^>]+>", " ", xml)
    except zipfile.BadZipFile:
        # Word 97 keeps text as UTF-16LE or a code page; try both.
        return body.decode("utf-16-le", errors="ignore") + "\n" + body.decode("cp1254", errors="ignore")


def text_of(body, kind, url):
    """(kind of document, visible text, [(href, anchor text)])."""
    head = body[:8].lstrip()
    if head.startswith(b"%PDF"):
        return "pdf", pdf_text(body), []
    if head.startswith(b"PK") or head.startswith(b"\xd0\xcf\x11\xe0"):
        return "office", office_text(body), []
    if "html" in kind or b"<" in body[:500]:
        p = Text()
        try:
            p.feed(decode(body, kind))
        except Exception:  # noqa: BLE001 (broken markup: keep what was read)
            pass
        return "html", "".join(p.parts), p.links
    return "text", decode(body, kind), []


def scrub(s):
    s = EMAIL.sub("[e-mail removed]", s)
    s = PHONE.sub("[phone removed]", s)
    s = TITLED.sub("[name removed]", s)
    s = ROLE.sub(lambda m: m.group(1) + "[name removed]", s)
    return s


def snippets(text, url):
    """[(snippet, amounts)] around each price with a meal word near it."""
    text = re.sub(r"[ \t\r\f\v\xa0]+", " ", text)
    text = re.sub(r"\s*\n\s*", " / ", text)
    page_is_food = bool(FOOD.search(urllib.parse.unquote(url).lower()))
    spans = []
    lower = text.lower()
    hits = [m for m in MONEY.finditer(text)
            if page_is_food or FOOD.search(lower[max(0, m.start() - CONTEXT):m.end() + CONTEXT])]
    taken = {i for m in hits for i in range(m.start(), m.end())}
    hits += [m for m in BARE.finditer(text)
             if m.start() not in taken
             and MEAL_NEAR.search(lower[max(0, m.start() - 120):m.start()])
             and FEE_NEAR.search(lower[max(0, m.start() - 400):m.end() + 400])]
    hits.sort(key=lambda m: m.start())
    for m in hits:
        lo, hi = m.start(), m.end()
        a, b = max(0, lo - WIDTH), min(len(text), hi + WIDTH)
        if spans and a <= spans[-1][1] and b - spans[-1][0] <= 900:
            spans[-1][1] = b
            spans[-1][2].append(m.group(0))
        else:
            spans.append([a, b, [m.group(0)]])
    return [(scrub(text[a:b].strip(" /")), amounts) for a, b, amounts in spans]


def wayback(ts, url, raw=False):
    return f"https://web.archive.org/web/{ts}{'id_' if raw else ''}/{url}"


def write(out, summary, fetches, found):
    result = []
    for f in found.values():
        caps = sorted(set(f["captures"]))
        result.append({"url": f["url"], "first": caps[0], "last": caps[-1], "captures": caps,
                       "first_wayback": wayback(caps[0], f["url"]),
                       "last_wayback": wayback(caps[-1], f["url"]),
                       "amounts": f["amounts"], "snippet": f["snippet"]})
    result.sort(key=lambda r: (r["first"], r["url"]))
    summary = summary | {"snippets": len(result), "seconds": round(elapsed())}
    Path(out, "fetches.json").write_text(
        json.dumps({"summary": summary, "fetches": fetches}, ensure_ascii=False, indent=1), encoding="utf-8")
    Path(out, "snippets.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    return summary


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    listing, rows_by_query = {}, {}
    for group, name, pattern, extra, keep in QUERIES:
        if elapsed() > CDX_DEADLINE:
            listing[name] = {"pattern": pattern, "error": "skipped: CDX queries took 40 minutes"}
            continue
        try:
            url, found = cdx(pattern, extra)
            # A prefix query keeps only rows for the pages asked about.
            if keep:
                found = [r for r in found if re.fullmatch(keep.removeprefix("original:"), r["original"])]
            rows_by_query[name] = found
            per_url = {}
            for r in found:
                per_url.setdefault(r["original"], []).append(r["timestamp"])
            listing[name] = {"group": group, "query": url, "rows": len(found),
                             "urls": {u: sorted(ts) for u, ts in sorted(per_url.items())}}
            print(f"{name}: {len(found)} versions of {len(per_url)} URLs ({elapsed():.0f}s)", flush=True)
        except Exception as e:  # noqa: BLE001 (one failed query must not hide the others)
            listing[name] = {"group": group, "pattern": pattern, "error": str(e)}
            print(f"{name}: {e}", flush=True)
        time.sleep(SLEEP)
    Path(out, "cdx.json").write_text(json.dumps(listing, ensure_ascii=False, indent=1), encoding="utf-8")

    order = plan(rows_by_query)
    planned = {g: sum(1 for x in order if x[0] == g) for g in "abcd"}
    print(f"plan: {len(order)} captures {planned}, fetching at most {FETCH_CAP}", flush=True)

    fetches, found, linked, queued_docs = [], {}, [], set()
    queue = list(order)
    budget, docs_used = FETCH_CAP, 0
    summary = {"planned": len(order), "planned_by_group": planned}
    while queue and budget > 0 and elapsed() < DEADLINE:
        # Linked documents go first, so they are fetched near their page's date.
        group, ts, url, parent = linked.pop(0) if linked else (*queue.pop(0), None)
        budget -= 1
        status, kind, final, body = get(wayback(ts, url, raw=True))
        entry = {"group": group, "timestamp": ts, "url": url, "status": status,
                 "type": kind.split(";")[0], "bytes": len(body)}
        if parent:
            entry["linked_from"] = parent
        # The id_ URL redirects to the nearest capture; record the one read.
        m = re.search(r"/web/(\d{14})id_/", final)
        captured = m.group(1) if m else ts
        entry["captured"] = captured
        if status == 200 and body and len(body) <= MAX_BYTES:
            doc, text, links = text_of(body, kind, url)
            entry["doc"] = doc
            entry["text_chars"] = len(text)
            hits = snippets(text, url)
            entry["snippets"] = len(hits)
            for snippet, amounts in hits:
                key = (urllib.parse.urlsplit(url)._replace(scheme="").geturl(), snippet)
                f = found.setdefault(key, {"url": url, "snippet": snippet, "amounts": amounts, "captures": []})
                f["captures"].append(captured)
            # Follow only a fee document on the university's own hosts.
            for href, anchor in links:
                target = urllib.parse.urljoin(url, href.strip())
                if (not DOC_EXT.search(target) or norm(target) in queued_docs
                        or not HOSTS.match(urllib.parse.urlsplit(target).netloc)
                        or not FEE_WORD.search(urllib.parse.unquote(f"{target} {anchor}"))):
                    continue
                queued_docs.add(norm(target))
                if docs_used < LINKED_CAP:
                    docs_used += 1
                    linked.append((group, captured, target, url))
        elif len(body) > MAX_BYTES:
            entry["note"] = "too large, not read"
        elif status == 0:
            entry["error"] = kind
        fetches.append(entry)
        summary.update(fetched=len(fetches), read=sum(1 for e in fetches if e["status"] == 200),
                       left=len(queue) + len(linked))
        write(out, summary, fetches, found)
        print(json.dumps({k: entry[k] for k in ("group", "captured", "url", "status", "bytes")} |
                         {"snippets": entry.get("snippets", 0), "t": round(elapsed())}, ensure_ascii=False),
              flush=True)
        time.sleep(SLEEP)
    summary.update(fetched=len(fetches), read=sum(1 for e in fetches if e["status"] == 200),
                   left=len(queue) + len(linked))
    summary = write(out, summary, fetches, found)
    print(f"stopped with {summary['left']} planned captures left", flush=True)
    print(json.dumps(summary), flush=True)
    return 0 if rows_by_query else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
