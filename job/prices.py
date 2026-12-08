"""Meal prices: prices.json, the numbers in the cafeteria's price announcements and on its home page.

announcements.json names the announcements; a price update is one whose title
says so (announcements.PRICE_UPDATE) for students or for staff. Its body there
is a 400-character preview, so this reads the update's own page, once.

Two shapes are known, seen on 2026-12-07 in the site's updates since 2024:

- Students: a sentence with the date the prices apply from ("01 Temmuz 2026
  tarihi itibariyle"), then one line per meal: "Kahvaltı : 65,00₺",
  "Öğle Yemeği : 75,00₺", "Akşam Yemeği : 75,00₺". Every line must be one
  of these, and the sentence the one every update since 2024 used.
- Staff and guests: a legal preamble with the date ("15.10.2026 tarihinden
  itibaren"), then one table: a heading row, then a row per salary band or
  group with its label and one price. The labels are kept as written. No
  amount may stand outside the table, and a label may not hold one.

The date is the one the text gives, else the announcement's date. A page of
any other shape keeps its link and the reason, and no number: the 2024 staff
updates give three prices in a sentence with no band named, and the one of
2025-02 has a price inside a label. Nothing is guessed.

Every update read stays in prices.json, so the file is the price history.
One with prices is never fetched again. One without is fetched again only
while it is the newest for its audience, and that newest one failing is a
failure of the source: the app then shows its link, never older numbers as
the current ones, and job/health.py opens an issue after three runs.

The file's earlier list holds student prices from before the oldest update
the site lists: job/prices_earlier.json, picked by hand from news, reports,
a guide and a blog, each with its link and source kind. Only those dated
before the first update read for their meal are copied, so a point picked by
hand never stands beside or over an announcement's number. A point keeps the
amount as its source writes it (as_written); the number in lira of today is
worked out here, so an old-lira amount ("1.500.000 TL", before 2005) cannot
be copied in a million times too large. A point whose source gives no date of
the change, only a date the price applied on (by) or a school year, is
marked approximate.

The site's home page is a second source. Its box "Yemekhane Bilgilendirme ve
Tarifeler" lists the prices the cafeteria charges now, and on 2026-12-08 it
gave student prices (70, 85, 85 ₺) that no announcement carries. Its shape,
seen that day: one section, a heading per audience ("Öğrenci Kahvaltı ve
Yemek Ücreti", "Personel ve Misafir Yemek Ücretleri"), each followed by one
table whose heading row reads "ÜCRET" and whose rows hold a label and one
price. Anything else, or an amount outside the tables, gives no numbers and
fails the source "price_table". The page gives no date, so site keeps, per
audience, every table it has read, newest first, each with first_seen, the
Istanbul date of the run that first read it as it stands. A table is never
overwritten: a changed one is added in front of it. A date a university page
states for a table, picked by hand in job/prices_stated.json, is attached as
stated when the audience and the amounts match.
"""

import datetime
import html.parser
import json
import re
import time
from pathlib import Path

from job import announcements

EARLIER = json.loads(Path(__file__).with_name("prices_earlier.json").read_text(encoding="utf-8"))["points"]
STATED = json.loads(Path(__file__).with_name("prices_stated.json").read_text(encoding="utf-8"))["tables"]
HOME = f"{announcements.SITE}/tr"
TARIFF = "v12-pricing-contact-section"  # the class of the home page's price box
BOXES = {"student": re.compile(r"öğrenci kahvaltı ve yemek ücret\w*"), "staff": re.compile(r"personel ve misafir yemek ücret\w*")}

MEALS = {"kahvaltı": "breakfast", "öğle yemeği": "lunch", "akşam yemeği": "dinner"}
# A date the text says the prices apply from: "01 Temmuz 2026 tarihi
# itibariyle" (students), "15.10.2026 tarihinden itibaren" (staff).
FROM = re.compile(r"(\d{1,2} \w+ \d{4}|\d{2}\.\d{2}\.\d{4}) tarih\w* itibar\w*")
# The site writes Şubat as "Subat" once (6711, 2025-01-30).
SPELLINGS = {"subat": "şubat"}
PRICE = r"(\d+),(\d{2})"  # "65,00": lira, kuruş
MEAL_LINE = re.compile(rf"({'|'.join(MEALS)}) : {PRICE} ?₺")
# The students' sentence, lower case, with or without the date.
INTRO = re.compile(rf"öğrenci kahvaltı ve yemek fiyatları (?:{FROM.pattern} geçerli olmak üzere )?aşağıdaki şekilde güncellen\w*\.")
PRICE_CELL = re.compile(rf"₺ ?{PRICE}|{PRICE} ?₺")
# An amount in TRY anywhere: "65,00", "45 TL", "₺65". Salary bands
# ("79,800 ₺") have three digits after the comma and are not one.
AMOUNT = re.compile(r"\d,\d{2}(?!\d)|\d ?TL\b|₺ ?\d")


class Text(announcements.Page):
    """announcements.Page that also keeps each table's rows as lists of cells;
    a table's text is left out of the lines."""

    def __init__(self):
        super().__init__()
        self.tables = []
        self._open = 0  # tables open around the current position
        self._row = self._cell = None

    def handle_starttag(self, tag, attrs):
        if self._body:
            if tag == "table":
                self.tables.append([])
                self._open += 1
            elif tag == "tr" and self._open:
                self._row = []
            elif tag in ("td", "th") and self._row is not None:
                self._cell = []
            elif self._cell is not None and tag in announcements.BLOCKS:
                self._cell.append(" ")
        super().handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if self._body:
            if tag in ("td", "th") and self._cell is not None:
                self._row.append(" ".join("".join(self._cell).split()))
                self._cell = None
            elif tag == "tr" and self._row is not None:
                self.tables[-1].append(self._row)
                self._row = None
            elif tag == "table" and self._open:
                self._open -= 1
            elif self._cell is not None and tag in announcements.BLOCKS:
                self._cell.append(" ")
        super().handle_endtag(tag)

    def handle_data(self, data):
        if self._body and self._open:
            if self._cell is not None:
                self._cell.append(data)
            return  # text between a table's cells is layout
        super().handle_data(data)


def amount(lira, kurus):
    """'65', '00' -> 65; '65', '50' -> 65.5."""
    return int(lira) if kurus == "00" else round(int(lira) + int(kurus) / 100, 2)


def stated_date(lines, announced):
    """The date the lines say the prices apply from, else the announcement's date."""
    found = set()
    for line in lines:
        for text in FROM.findall(line):
            if "." in text:
                d, m, y = text.split(".")
                found.add(datetime.date(int(y), int(m), int(d)).isoformat())
            else:
                day, month, year = announcements.lower(text).split()
                found.add(announcements.parse_date(f"{day} {SPELLINGS.get(month, month)} {year}"))
    if len(found) > 1:
        raise ValueError(f"the text gives {len(found)} dates: {', '.join(sorted(found))}")
    return found.pop() if found else announced


def student_prices(lines, tables):
    if tables:
        raise ValueError("a table where the student shape has meal lines")
    prices = {}
    for line in lines:
        m = MEAL_LINE.fullmatch(announcements.lower(line))
        if m:
            meal = MEALS[m[1]]
            if meal in prices:
                raise ValueError(f"{m[1]} twice")
            prices[meal] = amount(m[2], m[3])
        elif not INTRO.fullmatch(announcements.lower(line)):
            raise ValueError(f"a line of no known shape: {line[:80]!r}")
    if len(prices) != len(MEALS):
        raise ValueError(f"prices for {', '.join(prices) or 'no meal'}, not for all three meals")
    return [{"meal": meal, "amount": prices[meal]} for meal in MEALS.values()]


def staff_prices(lines, tables):
    if len(tables) != 1:
        raise ValueError(f"{len(tables)} tables, not one")
    for line in lines:
        if AMOUNT.search(line):
            raise ValueError(f"an amount outside the table: {line[:80]!r}")
    rows = [[c for c in row if c] for row in tables[0]]
    rows = [row for row in rows if row]
    if not rows or len(rows[0]) != 1 or AMOUNT.search(rows[0][0]):
        raise ValueError("the table has no heading row")
    prices = []
    for row in rows[1:]:
        m = PRICE_CELL.fullmatch(row[-1])
        if len(row) != 2 or not m:
            raise ValueError(f"a table row of no known shape: {' | '.join(row)[:80]!r}")
        if AMOUNT.search(row[0]):
            raise ValueError(f"an amount in a row's label: {row[0][:80]!r}")
        prices.append({"group": row[0], "amount": amount(m[1] or m[3], m[2] or m[4])})
    if not prices:
        raise ValueError("the table has no prices")
    return prices


SHAPES = {"student": student_prices, "staff": staff_prices}


def read(page, a, audience):
    """{"from", "prices"} from an update's page; ValueError when it is not of its audience's shape."""
    t = Text()
    t.feed(page)
    t.close()
    if not t.canonical or not re.search(rf"/{a['id']}/?$", t.canonical):
        raise ValueError(f"{a['url']} is not announcement {a['id']} (canonical {t.canonical!r})")
    t._break()
    return {"from": stated_date(t.lines, a["date"]), "prices": SHAPES[audience](t.lines, t.tables)}


def updates(items):
    """[(audience, announcement)] for every price update listed, in the list's order."""
    out = []
    for a in items:
        title = announcements.lower(a["title"])
        if announcements.PRICE_UPDATE.search(title):
            out += [(audience, a) for audience, word in announcements.AUDIENCES.items() if word in title]
    return out


# "1.500.000 TL", "2,25 YTL", "4.10 TL", "3,75 lira", "15,00 ₺": groups of
# three digits are thousands, one or two digits after the mark are kuruş.
WRITTEN = re.compile(r"(\d{1,3}(?:\.\d{3})+|\d+)(?:[.,](\d{1,2}))? ?(TL|YTL|lira|₺)")
NEW_LIRA = "2005-01-01"  # one new lira (YTL, later TL again) for 1,000,000 old
# Dates whose source gives no date of the change itself.
APPROXIMATE = ("by", "school_year")


def written_lira(text, on):
    """The amount in lira of today that a source wrote as text on the ISO date on.

    Before 2005 "TL" and "lira" are the old lira; YTL is always the new one."""
    m = WRITTEN.fullmatch(text)
    if not m:
        raise ValueError(f"an amount of no known shape: {text!r}")
    value = int(m[1].replace(".", "")) + int((m[2] or "0").ljust(2, "0")) / 100
    if on < NEW_LIRA and m[3] != "YTL":
        value /= 1_000_000
    return int(value) if value == int(value) else round(value, 2)


def earlier(points, updates):
    """The points dated before the first student update read for their meal, oldest first,
    each with its amount in lira of today and, when its date is not one of the change, approximate."""
    first = {}
    for u in updates:
        if u["audience"] == "student" and "prices" in u:
            for p in u["prices"]:
                first[p["meal"]] = min(first.get(p["meal"], u["from"]), u["from"])
    kept = [p for p in points if p["meal"] not in first or p["from"] < first[p["meal"]]]
    out = []
    for p in sorted(kept, key=lambda p: (p["from"], p["meal"])):
        amount = written_lira(p["as_written"], p["from"])
        if p["date_basis"] in APPROXIMATE:
            p = p | {"approximate": True}
        out.append({"meal": p["meal"], "amount": amount} | {k: v for k, v in p.items() if k != "meal"})
    return out


def document(get, listed, previous, sleep=time.sleep, clock=time.monotonic, curated=EARLIER):
    """(prices.json document, [errors]) from announcements.json, the last prices.json and the points picked by hand."""
    # By id and audience: one title could name both audiences.
    known = {(u["id"], u["audience"]): u for u in (previous or {}).get("updates", [])}
    newest = announcements.price_announcements(listed["announcements"])
    out, errors, started = dict(known), [], None
    for audience, a in updates(listed["announcements"]):
        had = known.get((a["id"], audience))
        if had and ("prices" in had or newest.get(audience) != a["id"]):
            continue
        if started is not None:
            sleep(max(0.0, announcements.PAGE_INTERVAL - (clock() - started)))
        started = clock()
        entry = {k: a[k] for k in ("id", "url", "title", "date")} | {"audience": audience}
        try:
            page = get(a["url"]).decode("utf-8", "replace")
        except Exception as e:  # reported with the source; tried again on the next run
            errors.append(e)
            continue
        try:
            entry |= read(page, a, audience)
        except ValueError as e:
            entry["problem"] = str(e)
        out[a["id"], audience] = entry
    for audience, update_id in sorted(newest.items()):
        if problem := out.get((update_id, audience), {}).get("problem"):
            errors.append(ValueError(f"price announcement {update_id} ({audience}) gives no prices: {problem}"))
    items = sorted(out.values(), key=lambda u: (u["date"], int(u["id"]), u["audience"]), reverse=True)
    doc = {"source": announcements.SITEMAP, "updates": items, "earlier": earlier(curated, items)}
    if previous and "site" in previous:  # site() adds to it; the announcements never change it
        doc["site"] = previous["site"]
    return doc, errors


class Tariff(html.parser.HTMLParser):
    """The home page's price box: each heading with the tables after it, as rows of cells,
    and the text in the box outside a heading or table."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.boxes = 0  # sections of the box's class on the page
        self.headings = []  # [heading text, [table, ...]]; a table before any heading has heading None
        self.loose = []
        self.nested = False
        self._depth = 0  # sections open inside the box; 0 is outside
        self._heading = self._row = self._cell = None
        self._tables = 0

    def handle_starttag(self, tag, attrs):
        if tag == "section":
            if self._depth:
                self._depth += 1
            elif TARIFF in (dict(attrs).get("class") or "").split():
                self.boxes += 1
                self._depth = 1
            return
        if not self._depth:
            return
        if tag == "h3":
            self._heading = []
        elif tag == "table":
            self.nested |= self._tables > 0
            self._tables += 1
            if not self.headings:
                self.headings.append([None, []])
            self.headings[-1][1].append([])
        elif tag == "tr" and self._tables:
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = []

    def handle_endtag(self, tag):
        if tag == "section" and self._depth:
            self._depth -= 1
        elif not self._depth:
            return
        elif tag == "h3" and self._heading is not None:
            self.headings.append([" ".join("".join(self._heading).split()), []])
            self._heading = None
        elif tag in ("td", "th") and self._cell is not None:
            self._row.append(" ".join("".join(self._cell).split()))
            self._cell = None
        elif tag == "tr" and self._row is not None:
            self.headings[-1][1][-1].append(self._row)
            self._row = None
        elif tag == "table" and self._tables:
            self._tables -= 1

    def handle_data(self, data):
        if not self._depth:
            return
        if self._heading is not None:
            self._heading.append(data)
        elif self._cell is not None:
            self._cell.append(data)
        elif not self._tables:  # text between a table's cells is layout
            self.loose.append(data)


def tariff_rows(rows):
    """[(label, amount)] from a table of the box; ValueError when it is not of the known shape."""
    if not rows or [announcements.lower(c) for c in rows[0]] != ["", "ücret"]:
        raise ValueError(f"a table whose heading row is not ' | ÜCRET': {' | '.join(rows[0]) if rows else 'no rows'!r}")
    out = []
    for row in rows[1:]:
        m = PRICE_CELL.fullmatch(row[-1]) if len(row) == 2 else None
        if not m or not row[0]:
            raise ValueError(f"a table row of no known shape: {' | '.join(row)[:80]!r}")
        if AMOUNT.search(row[0]):
            raise ValueError(f"an amount in a row's label: {row[0][:80]!r}")
        out.append((row[0], amount(m[1] or m[3], m[2] or m[4])))
    if not out:
        raise ValueError("a table with no prices")
    return out


def tariff_student(rows):
    prices = {}
    for label, price in rows:
        meal = MEALS.get(announcements.lower(label))
        if meal is None:
            raise ValueError(f"a student row of no known meal: {label[:80]!r}")
        if meal in prices:
            raise ValueError(f"{label} twice")
        prices[meal] = price
    if len(prices) != len(MEALS):
        raise ValueError(f"student prices for {', '.join(prices)}, not for all three meals")
    return [{"meal": meal, "amount": prices[meal]} for meal in MEALS.values()]


def tariff_staff(rows):
    return [{"group": label, "amount": price} for label, price in rows]


def tariff(page):
    """{"student": [...], "staff": [...]} from the home page's price box, in the
    shapes of an update's prices; ValueError when the box is not of the known shape."""
    t = Tariff()
    t.feed(page)
    t.close()
    if t.boxes != 1:
        raise ValueError(f"{t.boxes} price boxes on {HOME}, not one")
    if t.nested:
        raise ValueError("a table inside a table")
    for text in t.loose:
        if AMOUNT.search(text):
            raise ValueError(f"an amount outside the tables: {' '.join(text.split())[:80]!r}")
    found = {}
    for heading, tables in t.headings:
        if heading and AMOUNT.search(heading):
            raise ValueError(f"an amount in a heading: {heading[:80]!r}")
        audience = next((a for a, p in BOXES.items() if heading and p.fullmatch(announcements.lower(heading))), None)
        if audience is None:
            if not tables:
                continue  # a heading with no table, such as a contact card, holds no price
            raise ValueError(f"a table under a heading of no known audience: {heading!r}")
        if audience in found:
            raise ValueError(f"two {audience} tables")
        if len(tables) != 1:
            raise ValueError(f"{len(tables)} tables under {heading!r}, not one")
        rows = tariff_rows(tables[0])
        found[audience] = tariff_student(rows) if audience == "student" else tariff_staff(rows)
    if missing := [a for a in BOXES if a not in found]:
        raise ValueError(f"no {' or '.join(missing)} table in the price box")
    return found


def with_stated(tables, audience, stated):
    """The tables, each with the date a university page states for its amounts, where one does."""
    out = []
    for table in tables:
        table = {k: v for k, v in table.items() if k != "stated"}
        amounts = [p["amount"] for p in table["prices"]]
        for s in stated:
            if s["audience"] == audience and s["amounts"] == amounts:
                table["stated"] = {k: s[k] for k in ("from", "url", "quote")}
        out.append(table)
    return out


def site(get, previous, today, stated=STATED):
    """(prices.json site, [errors]) from the home page and the last site.

    A table that differs from the newest one kept for its audience is added in
    front of it with first_seen today; nothing kept is changed or dropped. A
    page that fails to load or to parse is reported and leaves site as it was
    (None before the first read).
    """
    tables = {a: list((previous or {}).get(a, [])) for a in BOXES}
    errors = []
    try:
        found = tariff(get(HOME).decode("utf-8", "replace"))
    except Exception as e:  # reported with the source; tried again on the next run
        errors.append(e)
    else:
        for audience, prices in found.items():
            if not tables[audience] or tables[audience][0]["prices"] != prices:
                tables[audience].insert(0, {"first_seen": today.isoformat(), "prices": prices})
    if not all(tables.values()):
        return previous, errors
    return {"url": HOME, **{a: with_stated(tables[a], a, stated) for a in BOXES}}, errors
