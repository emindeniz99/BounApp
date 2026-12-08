"""Search the Wayback Machine for Boğaziçi cafeteria meal prices, 2000 to 2024.

Used for docs/research/2026-12-08-meal-price-wayback.md. The session that
wrote it cannot reach web.archive.org, so this runs once on GitHub's runners
(.github/workflows/research-wayback-prices.yml) and commits what it found.

    python3 -I wayback_prices.py OUT_DIR

1. Asks the CDX index which pages of the university's sites (boun.edu.tr
   until about 2020, bogazici.edu.tr after) were saved, keeping URLs that
   look like cafeteria, fee or SKS pages. CDX "collapse=digest" drops a
   capture whose content equals the one before it, so each row left is a
   version of the page.
2. Picks at most one version per URL per half year, highest-scoring URLs
   first, up to FETCH_CAP captures, and fetches each in the raw id_ form
   (no Wayback toolbar), one request every SLEEP seconds or slower. Small
   PDF, Word and Office files the pages link to with a price-like name are
   fetched at the same date.
3. Keeps only text around a price (TL, YTL, ₺, lira, kuruş) that has a
   meal word nearby, with e-mail addresses, phone numbers and names after
   a title removed. No page is saved.

Run 1 (results/run-1) asked every subdomain and spent its fetches on
research pages whose titles say "fiyat", and archive.org refused
connections at one request every 1.5 seconds. Run 2, this version, asks
only the cafeteria, SKS and main sites, fetches only from those hosts, waits
6 seconds between requests and also keeps bare amounts ("2,50") in a table
that names a fee.

Run 2 read 29 captures and found no price: archive.org refused GitHub's
runners after about one request a minute, so most of the run was waiting.
Run 3, this version, waits 35 seconds between requests, skips captures
runs 1 and 2 read, and reads only FOCUS: the front pages of the cafeteria
and SKS sites (today's cafeteria front page carries the price table), then
any main-site page about meals, then the old SKS site's pages.

Writes OUT_DIR/cdx.json (the queries and the candidate URLs),
OUT_DIR/fetches.json (one line per fetch) and OUT_DIR/snippets.json (each
distinct snippet once, with every capture that showed it).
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
FETCH_CAP = 400
LINKED_CAP = 60  # of FETCH_CAP, for documents linked from fetched pages
SLEEP = 35
MAX_BYTES = 4_000_000
DEADLINE = 48 * 60  # seconds after start; the job's timeout is 60 minutes
START = time.monotonic()

# Words in a URL that make it worth a look. ü appears as ü, %c3%bc or %fc.
KEYWORDS = (r"yemek|(u|%c3%bc|%fc)cret|fiyat|tarife|beslenme|food|meal|cafeteria|dining|"
            r"kafeterya|catering|tabldot|sks|bucard|lokanta|restoran|kantin")
KEYWORD_FILTER = f"original:(?i).*({KEYWORDS}).*"
# For the main sites, meal words only: their fee pages are tuition and dorms.
MEAL_FILTER = r"original:(?i).*(yemek|kantin|kafeterya|cafeteria|dining|food|meal|beslenme|tabldot|sks).*"
ASSETS = r"(?i).*(\.(css|js|png|gif|jpe?g|ico|svg|woff2?|ttf|swf|flv|mp4|mp3|zip|rar)(\?.*)?$|/misc/|/modules/|/themes/|/sites/all/|/files/styles/).*"
NO_ASSETS = f"!original:{ASSETS}"
# Dish pages and monthly menus of the cafeteria sites: many, and the earlier
# search found no price on any of them.
DISHES = (r"!original:(?i).*/(corbalar|ana-yemekler|ara-sicaklar|tatlilar|salatalar|"
          r"pilavlar|vejetaryen|zeytinyaglilar|yardimci-yemekler|meyveler|icecekler|"
          r"aylik-menu/\d|calendar|node-field-tarih).*")
OK = "statuscode:200"
PAGES = "mimetype:(text/html|application/pdf|application/msword|application/vnd.*|text/plain)"

# (name, url, extra parameters). urlkey drops "www.", so "boun.edu.tr/*"
# covers www.boun.edu.tr too; matchType=domain adds every subdomain.
QUERIES = [
    ("yemekhane-boun", "yemekhane.boun.edu.tr/*", {"filter": [OK, PAGES, NO_ASSETS, DISHES]}),
    ("yemekhane-bogazici", "yemekhane.bogazici.edu.tr/*", {"filter": [OK, PAGES, NO_ASSETS, DISHES]}),
    ("sks-boun", "sks.boun.edu.tr/*", {"filter": [OK, PAGES, NO_ASSETS]}),
    ("sks-bogazici", "sks.bogazici.edu.tr/*", {"filter": [OK, PAGES, NO_ASSETS]}),
    ("boun-services", "boun.edu.tr/services/*", {"filter": [OK, PAGES, NO_ASSETS]}),
    ("bogazici-services", "bogazici.edu.tr/services/*", {"filter": [OK, PAGES, NO_ASSETS]}),
    ("boun-kampus-yasami", "boun.edu.tr/tr_TR/Content/Kampus_Yasami/*", {"filter": [OK, PAGES, NO_ASSETS]}),
    ("bogazici-main", "bogazici.edu.tr/*", {"filter": [OK, PAGES, NO_ASSETS, MEAL_FILTER]}),
    # Refused or reset in runs 1 and 2; last, so its failure costs nothing else.
    ("boun-main", "boun.edu.tr/*", {"filter": [OK, PAGES, NO_ASSETS, MEAL_FILTER]}),
]
# (URL pattern, pace) in order: round i of a pattern comes at i * pace. A
# round is one capture per URL per half year.
FOCUS = [
    (re.compile(r"(?i)^https?://yemekhane\.(boun|bogazici)\.edu\.tr(:\d+)?/?$"), 1),
    (re.compile(r"(?i)^https?://(www\.)?sks\.(boun|bogazici)\.edu\.tr(:\d+)?/?$"), 1),
    (re.compile(r"(?i)//(www\.)?(boun|bogazici)\.edu\.tr(:\d+)?/(?!.*(KampusYemekKantin|yemek_listesi\.pdf))"
                r".*(yemek|kantin|kafeterya|cafeteria|dining|meal|food)"), 1),
    (re.compile(r"(?i)//(www\.)?sks\.boun\.edu\.tr(:\d+)?/(anasayfa|index)\.aspx\?(menu=33(&duyuru=48)?)?$"), 2),
    (re.compile(r"(?i)KampusYemekKantin"), 4),
]
# Run 1's subdomain-wide queries found nothing on other hosts worth a
# fetch, so only these hosts are fetched.
HOSTS = re.compile(r"(?i)^(www\.)?((yemekhane|sks)\.)?(boun|bogazici)\.edu\.tr(:80|:443)?$")
FIELDS = ["urlkey", "timestamp", "original", "mimetype", "digest", "length"]

# URL scores, from the path and query only (the host of a cafeteria site
# names it on every page): 3 names a price or fee, 2 a meal service or the
# front page of a cafeteria or SKS site, 1 anything else a query kept, or a
# fee that is not for meals (tuition, dorms, sports). Excluded: personal
# pages (a "~" path or people.*: private individuals), logins, searches, feeds.
SCORE3 = re.compile(r"(?i)((u|%c3%bc|%fc)cret|fiyat|tarife|price|(?<![a-z])fees?\b|bucard|"
                    r"yemek-servis|yemek-?hizmet|ogle|aksam|kahvalti(?!-menu)|kantin|duyuru|"
                    r"anasayfa\.aspx|index\.aspx|yemekhaneler/|yemek_listesi)")
SCORE2 = re.compile(r"(?i)(yemek|tabldot|beslenme|food|meal|dining|cafeteria|kafeterya|"
                    r"announcement|haber|news)")
DEMOTE = re.compile(r"(?i)(ogrenim|katki|katk%c4%b1|harc|tuition|egitim|yurt|dorm|konut|lojman|"
                    r"spor|sport|otopark|parking|kayit|registration|yabanci|international|lisansustu)")
FRONT = re.compile(r"(?i)^(yemekhane|sks|www\.sks)\.")
SKIP = re.compile(r"(?i)(~|//people\.|user/(login|password|register)|/search|\?q=search|/feed|"
                  r"\.xml$|/rss|/login|/print/|/sites/default/files/styles/|/node/\d+/(edit|delete))")
DOC_EXT = re.compile(r"(?i)\.(pdf|docx?|xlsx?)(\?.*)?$")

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


def get(url, timeout=120, tries=4, limit=MAX_BYTES + 1):
    """(status, content type, final URL, body); status 0 when it never answered."""
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    wait, error = 60, ""  # archive.org refuses connections for a while when asked too fast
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
        print(f"  retry {attempt + 1} after {error}; waiting {wait}s", flush=True)
        time.sleep(wait)
        wait = min(wait * 2, 240)
    return 0, error, url, b""


def cdx(pattern, extra):
    params = [("url", pattern), ("output", "json"), ("fl", ",".join(FIELDS)),
              ("collapse", "digest"), ("from", "2000"), ("to", "2024"), ("limit", "60000")]
    for key, value in extra.items():
        for v in value if isinstance(value, list) else [value]:
            params.append((key, v))
    url = f"{CDX}?{urllib.parse.urlencode(params)}"
    status, kind, _, body = get(url, timeout=240, tries=3, limit=200_000_000)
    if status != 200:
        raise RuntimeError(f"CDX answered {status} {kind}")
    rows = json.loads(body or b"[]")
    return url, [dict(zip(FIELDS, r)) for r in rows[1:]]  # the first row is the header


def score(url):
    parts = urllib.parse.urlsplit(url)
    if SKIP.search(url) or not HOSTS.match(parts.netloc):
        return 0
    path = f"{parts.path}?{parts.query}"
    if DEMOTE.search(path):
        return 1
    if SCORE3.search(path):
        return 3
    if SCORE2.search(path):
        return 2
    if FRONT.search(parts.netloc) and re.fullmatch(r"(?i)/?(index\.\w+)?\??", path):
        return 2
    return 1


def half(ts):
    return ts[:4] + ("a" if ts[4:6] <= "06" else "b")


def plan(rows):
    """[(score, urlkey, timestamp, original)] in fetch order.

    Round i takes each URL's i-th half year. Score 3 and 2 URLs interleave,
    score 2 at half the pace; score 1 comes after both.
    """
    done = already_read()
    versions = {}
    for r in rows:
        group = next((g for g, (pattern, _) in enumerate(FOCUS) if pattern.search(r["original"])), None)
        if group is None or score(r["original"]) == 0:
            continue
        if (norm(r["original"]), half(r["timestamp"])) in done:
            continue
        per_url = versions.setdefault(r["urlkey"], {"group": group, "halves": {}})
        per_url["halves"].setdefault(half(r["timestamp"]), (r["timestamp"], r["original"]))
    ranked = []
    for key, v in sorted(versions.items()):
        for i, (ts, original) in enumerate(sorted(v["halves"].values())):
            ranked.append((i * FOCUS[v["group"]][1], v["group"], key, ts, original))
    ranked.sort()
    return [(3, key, ts, original) for _, _, key, ts, original in ranked]


def norm(url):
    """A URL without scheme, port and www., to match captures across runs."""
    parts = urllib.parse.urlsplit(url)
    host = re.sub(r"^www\.|:\d+$", "", parts.netloc.lower())
    return f"{host}{parts.path.rstrip('/')}?{parts.query}"


def already_read():
    """(URL, half year) of every capture earlier runs read, from results/run-*/fetches.json."""
    done = set()
    for f in Path(__file__).parent.glob("results/run-*/fetches.json"):
        for e in json.loads(f.read_text(encoding="utf-8"))["fetches"]:
            if e.get("status") == 200:
                done.add((norm(e["url"]), half(e.get("captured") or e["timestamp"])))
    return done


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


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    listing, rows = {}, []
    for name, pattern, extra in QUERIES:
        if elapsed() > 20 * 60:
            listing[name] = {"pattern": pattern, "error": "skipped: CDX queries took 20 minutes"}
            continue
        try:
            url, found = cdx(pattern, extra)
            rows += found
            per_url = {}
            for r in found:
                u = per_url.setdefault(r["urlkey"], {"url": r["original"], "versions": 0,
                                                     "first": r["timestamp"], "last": r["timestamp"],
                                                     "types": set()})
                u["versions"] += 1
                u["first"], u["last"] = min(u["first"], r["timestamp"]), max(u["last"], r["timestamp"])
                u["types"].add(r["mimetype"])
            kept = [dict(v, types=sorted(v["types"]), score=score(v["url"]))
                    for v in per_url.values() if score(v["url"])]
            kept.sort(key=lambda v: (-v["score"], v["url"]))
            listing[name] = {"query": url, "rows": len(found), "urls": len(per_url), "candidates": kept[:2500]}
            print(f"{name}: {len(found)} versions of {len(per_url)} URLs ({elapsed():.0f}s)", flush=True)
        except Exception as e:  # noqa: BLE001 (one failed query must not hide the others)
            listing[name] = {"pattern": pattern, "error": str(e)}
            print(f"{name}: {e}", flush=True)
        time.sleep(40)
    Path(out, "cdx.json").write_text(json.dumps(listing, ensure_ascii=False, indent=1), encoding="utf-8")

    # One plan over all queries; a URL two queries found counts once.
    seen, unique = set(), []
    for r in rows:
        if (r["urlkey"], r["timestamp"]) not in seen:
            seen.add((r["urlkey"], r["timestamp"]))
            unique.append(r)
    order = plan(unique)
    print(f"plan: {len(order)} captures, fetching at most {FETCH_CAP}", flush=True)

    fetches, found, linked, queued_docs = [], {}, [], set()
    queue = [(s, ts, url, None) for s, _, ts, url in order]
    budget, docs_used = FETCH_CAP, 0
    while queue and budget > 0 and elapsed() < DEADLINE:
        # Linked documents go first, so they are fetched near their page's date.
        item = linked.pop(0) if linked else queue.pop(0)
        s, ts, url, parent = item
        budget -= 1
        status, kind, final, body = get(wayback(ts, url, raw=True))
        entry = {"timestamp": ts, "url": url, "status": status, "type": kind.split(";")[0],
                 "bytes": len(body), "score": s}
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
            for href, anchor in links:
                target = urllib.parse.urljoin(url, href.strip())
                if not DOC_EXT.search(target) or target in queued_docs:
                    continue
                hint = f"{target} {anchor}".lower()
                if not (SCORE3.search(hint) or FOOD.search(hint) or "sks" in hint):
                    continue
                queued_docs.add(target)
                if docs_used < LINKED_CAP and not SKIP.search(target):
                    docs_used += 1
                    linked.append((3, captured, target, url))
                else:
                    fetches.append({"timestamp": captured, "url": target, "status": "not fetched (cap)",
                                    "linked_from": url})
        elif len(body) > MAX_BYTES:
            entry["note"] = "too large, not read"
        fetches.append(entry)
        print(json.dumps({k: entry[k] for k in ("captured", "url", "status", "bytes")} |
                         {"snippets": entry.get("snippets", 0)}, ensure_ascii=False), flush=True)
        time.sleep(SLEEP)
    left = len(queue) + len(linked)
    print(f"stopped with {left} planned captures left, {elapsed():.0f}s", flush=True)

    result = []
    for f in found.values():
        caps = sorted(set(f["captures"]))
        result.append({"url": f["url"], "first": caps[0], "last": caps[-1], "captures": caps,
                       "first_wayback": wayback(caps[0], f["url"]),
                       "last_wayback": wayback(caps[-1], f["url"]),
                       "amounts": f["amounts"], "snippet": f["snippet"]})
    result.sort(key=lambda r: (r["first"], r["url"]))
    summary = {"planned": len(order), "fetched": len(fetches), "left": left,
               "snippets": len(result), "seconds": round(elapsed())}
    Path(out, "fetches.json").write_text(
        json.dumps({"summary": summary, "fetches": fetches}, ensure_ascii=False, indent=1), encoding="utf-8")
    Path(out, "snippets.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(summary), flush=True)
    return 0 if rows else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
