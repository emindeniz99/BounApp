"""Meal prices: prices.json, the numbers in the cafeteria's price announcements.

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
the site lists: job/prices_earlier.json, picked by hand from news and
university reports, each with its link and source kind. Only those dated
before the first update read for their meal are copied, so a point picked by
hand never stands beside or over an announcement's number.
"""

import datetime
import json
import re
import time
from pathlib import Path

from job import announcements

EARLIER = json.loads(Path(__file__).with_name("prices_earlier.json").read_text(encoding="utf-8"))["points"]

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


def earlier(points, updates):
    """The points dated before the first student update read for their meal, oldest first."""
    first = {}
    for u in updates:
        if u["audience"] == "student" and "prices" in u:
            for p in u["prices"]:
                first[p["meal"]] = min(first.get(p["meal"], u["from"]), u["from"])
    kept = [p for p in points if p["meal"] not in first or p["from"] < first[p["meal"]]]
    return sorted(kept, key=lambda p: (p["from"], p["meal"]))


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
    return {"source": announcements.SITEMAP, "updates": items, "earlier": earlier(curated, items)}, errors
