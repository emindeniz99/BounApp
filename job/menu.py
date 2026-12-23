"""Cafeteria menus: day files from the university's feeds, with kcal and ingredients.

Since October 2026 the menu site (https://yemekhane.bogazici.edu.tr/tr/calendar)
loads each month from json_calendar, one feed per type:

- type "": lunch and dinner, items labelled Öğle, Öğle Vegan, Akşam, Akşam Vegan
- type "1": breakfast, labelled Kahvaltı
- type "2": the take-away package, labelled Öğle and Akşam

Each item is one dish on one day. Within a day and meal the feed keeps the
site's order, which carries the course (see categories). The regular menu is
published about a month ahead, breakfast and package about a week ahead.

kcal and ingredients are only on each dish's own page, /tr/calendar/<seo>/<id>.
A page is fetched once per dish: a dish counts as known once any day file or
dishes.json has its kcal or its ingredients (an empty list records a page
that lists none).

Freezing: a day before today that has a file keeps it and only gains kcal or
ingredients it lacked. Today and later follow the source: a day the source
takes back loses its file, as a day with no menu has none. Files migrated from
Firestore (origin archive:*) are never touched.
"""

import datetime
import html
import json
import re
import time
import urllib.parse
from collections import defaultdict

SITE = "https://yemekhane.bogazici.edu.tr"
CALENDAR_URL = f"{SITE}/tr/json_calendar"
DISH_PAGES = f"{SITE}/tr/calendar"
FIRST_DAY = datetime.date(2026, 10, 26)  # the feed's first day; earlier days come from the archive
# A dish page lists "İçindeki Malzemeler ( Çiğ )" (raw ingredients) as if it were one, and a
# few breakfast items list only their portion ("20 g"); neither is an ingredient. The history
# migration drops the same two (migrate_history.py).
INGREDIENT_HEADER = re.compile(r"İçindeki\s+Malzemeleri?\s*:?\s*\(\s*Çiğ\s*\)\s*")
UNIT_WORDS = {"g", "gr", "adet", "demet"}  # an entry of only these words and numbers names no ingredient
REGULAR, BREAKFAST, PACKAGE = "", "1", "2"
# (feed type, the item's "ogun") -> (meal, variant) in the day file
SLOTS = {
    (REGULAR, "Öğle"): ("lunch", "standard"),
    (REGULAR, "Öğle Vegan"): ("lunch", "vegan"),
    (REGULAR, "Akşam"): ("dinner", "standard"),
    (REGULAR, "Akşam Vegan"): ("dinner", "vegan"),
    (BREAKFAST, "Kahvaltı"): ("breakfast", "standard"),
    (PACKAGE, "Öğle"): ("lunch", "package"),
    (PACKAGE, "Akşam"): ("dinner", "package"),
}
# A standard lunch or dinner has seven dishes in this order, measured over
# Nov-Dec 2026 (119 of 120 meals): soup, main, two sides, three extras (drink,
# dessert, salad, fruit or yogurt). Other lists find sides by name. The
# importer's pattern, plus "böreğ" for the inflected "Su Böreği".
STANDARD_7 = ["soup", "main", "side", "side", "extra", "extra", "extra"]
SIDE = re.compile(r"pilav|makarna|spagetti|erişte|şehriye|kuskus|bulgur|börek|böreğ|zy\.")
# A dish page is about 55 kB and takes about a second. Oct 26 to Dec 31, 2026
# has 488 distinct dishes, so the first runs work through them 150 at a time;
# after that a run finds a few new ones.
MAX_PAGES = 150
PAGE_INTERVAL = 1.0  # seconds between the starts of two page requests
# An answer that lacks this many of the days ahead, and more than half of them,
# is a broken answer, not that many days without service (as in academic.py).
VANISHED = 5


def norm(name):
    return " ".join(name.replace("İ", "i").replace("I", "ı").lower().split())


def name(item):
    return " ".join(item["adi"].split())


def dish_id(item):
    m = re.search(r"/(\d+)/?$", urllib.parse.urlparse(item["link"]).path)
    if not m:
        raise ValueError(f"no dish id in link {item['link']!r}")
    return m[1]


def dish_url(link):
    # Built on the site's own host: a link is followed for its path only.
    return SITE + urllib.parse.urlparse(link).path


def next_month(year, month):
    return (year + month // 12, month % 12 + 1)


def fetch_month(get, year, month, kind):
    first = datetime.date(year, month, 1)
    last = datetime.date(*next_month(year, month), 1) - datetime.timedelta(days=1)
    query = urllib.parse.urlencode({"type": kind, "date": first, "last_date": last})
    items = json.loads(get(f"{CALENDAR_URL}?{query}"))
    if not isinstance(items, list):
        raise ValueError(f"{CALENDAR_URL} type={kind!r} returned {type(items).__name__}, expected a list")
    return items


def months_to_fetch(today, existing):
    """This month, next month, and each earlier month from FIRST_DAY with a day that has no file."""
    this = (today.year, today.month)
    months = {this, next_month(*this)}
    day = FIRST_DAY
    while day < today.replace(day=1):
        if day.isoformat() not in existing:
            months.add((day.year, day.month))
        day += datetime.timedelta(days=1)
    return sorted(months)


def fetch(get, months):
    """({month: {type: items}}, errors). A month is kept only when all three feeds answered,
    so a failed breakfast feed cannot strip breakfast from a day that has it."""
    feeds, errors = {}, []
    for year, month in months:
        try:
            feeds[(year, month)] = {kind: fetch_month(get, year, month, kind) for kind in (REGULAR, BREAKFAST, PACKAGE)}
        except Exception as e:  # recorded; the other months still count
            errors.append(f"{year}-{month:02d}: {type(e).__name__}: {e}")
    return feeds, errors


def drop_emptied(feeds, days, today):
    """Take out of feeds each month with an empty feed whose meals the files still have
    from today on, and return the errors: build_days would write those days without them,
    and a day without lunch and dinner sends no Telegram post or push either."""
    errors = []
    for (year, month), by_kind in list(feeds.items()):
        ahead = [day["meals"] for d, day in days.items() if d >= today.isoformat() and d[:7] == f"{year}-{month:02d}"]
        for kind, items in by_kind.items():
            slots = [slot for (k, _), slot in SLOTS.items() if k == kind]
            if not items and any(variant in meals.get(meal, {}) for meals in ahead for meal, variant in slots):
                errors.append(f"{year}-{month:02d}: json_calendar type={kind!r} is empty, but had days ahead; kept them")
                feeds.pop((year, month), None)
    return errors


def withdrawn(feeds, dates, today):
    """(those of dates, from today on, that no feed of their month lists any more, errors).
    Only the months in feeds count: one that was not read says nothing about its days."""
    listed = {x["start_date"][:10] for by_kind in feeds.values() for items in by_kind.values() for x in items}
    ahead = [d for d in sorted(dates) if d >= today.isoformat() and (int(d[:4]), int(d[5:7])) in feeds]
    gone = [d for d in ahead if d not in listed]
    if len(gone) >= VANISHED and len(gone) * 2 > len(ahead):
        return [], [f"{len(gone)} of {len(ahead)} coming days are not in json_calendar; kept them all"]
    return gone, []


def group(feeds):
    """({date: {(meal, variant): [item]}}, errors) in the feeds' order."""
    days, unknown = defaultdict(lambda: defaultdict(list)), set()
    for by_kind in feeds.values():
        for kind, items in by_kind.items():
            for item in items:
                slot = SLOTS.get((kind, item["ogun"]))
                if slot is None:
                    unknown.add((kind, item["ogun"]))  # a new meal label must not disappear quietly
                    continue
                days[item["start_date"][:10]][slot].append(item)
    errors = [f"unknown meal {label!r} in json_calendar type={kind!r}" for kind, label in sorted(unknown)]
    return days, errors


def rest(n):
    return "soup" if "çorba" in n else "side" if SIDE.search(n) else "extra"


def categories(slots):
    """{dish id: category} for one day. The first list that names a dish decides,
    standard lists first, as the importer's rule was checked against the old site."""
    cats = {}
    for meal in ("lunch", "dinner"):
        standard = slots.get((meal, "standard"), [])
        by_position = STANDARD_7 if len(standard) == 7 else ["soup", "main"] + [None] * len(standard)
        by_name = {}
        for item, cat in zip(standard, by_position, strict=False):
            n = norm(item["adi"])
            # A second soup (Bulgur Çorba, fourth on 2026-11-26) is still a soup.
            by_name[n] = cats.setdefault(dish_id(item), "soup" if "çorba" in n else cat or rest(n))
        # The vegan list repeats standard dishes (sometimes under another id)
        # and swaps in its own main, and some days its own soup.
        main = False
        for item in slots.get((meal, "vegan"), []):
            n = norm(item["adi"])
            if n in by_name:
                cat = by_name[n]
            elif "çorba" in n or main:
                cat = rest(n)
            else:
                cat, main = "main", True
            cats.setdefault(dish_id(item), cat)
    for meal in ("lunch", "dinner"):
        main = False  # package: main first, then a side and the choices
        for item in slots.get((meal, "package"), []):
            n = norm(item["adi"])
            if "çorba" in n or main:
                cat = rest(n)
            else:
                cat, main = "main", True
            cats.setdefault(dish_id(item), cat)
    for item in slots.get(("breakfast", "standard"), []):
        cats.setdefault(dish_id(item), rest(norm(item["adi"])))
    return cats


def build_day(date, slots):
    cats = categories(slots)
    meals, dishes = {}, {}
    for (meal, variant), items in sorted(slots.items()):
        meals.setdefault(meal, {})[variant] = [dish_id(x) for x in items]
        for x in items:
            dishes.setdefault(dish_id(x), {"name": name(x), "category": cats[dish_id(x)], "url": dish_url(x["link"])})
    return {"date": date, "origin": "yemekhane", "meals": meals, "dishes": dishes}


def build_days(feeds):
    """({date: day without kcal and ingredients}, errors)."""
    grouped, errors = group(feeds)
    days = {}
    for date, slots in sorted(grouped.items()):
        try:
            days[date] = build_day(date, slots)
        except Exception as e:  # a dish without a link or a name costs its own day, not every month
            errors.append(f"{date}: {type(e).__name__}: {e}")
    return days, errors


def regular_days(feeds, today):
    """Days of this and next month in the lunch and dinner feed."""
    months = {(today.year, today.month), next_month(today.year, today.month)}
    return {x["start_date"][:10] for m in months & feeds.keys() for x in feeds[m][REGULAR]}


def known_facts(days, catalog):
    """{dish id: {"kcal", "ingredients"}}: the latest kcal stated and the latest
    ingredient list (a non-empty one over an empty one), dishes.json first,
    then the day files by date."""
    facts = defaultdict(dict)
    sources = [(catalog or {}).get("dishes", {})] + [days[d]["dishes"] for d in sorted(days)]
    for dishes in sources:
        for i, dish in dishes.items():
            if "kcal" in dish:
                facts[i]["kcal"] = dish["kcal"]
            if dish.get("ingredients") or ("ingredients" in dish and "ingredients" not in facts[i]):
                facts[i]["ingredients"] = dish["ingredients"]
    return {i: f for i, f in facts.items() if f}


def missing_dishes(days, facts, today):
    """{dish id: page url} for dishes of yemekhane days with nothing known:
    today and later first, then the latest past days."""
    t = today.isoformat()
    order = sorted(d for d in days if d >= t) + sorted((d for d in days if d < t), reverse=True)
    todo = {}
    for date in order:
        if days[date].get("origin") != "yemekhane":
            continue
        for i, dish in days[date]["dishes"].items():
            if i not in facts and "url" in dish:
                todo.setdefault(i, dish_url(dish["url"]))
    return todo


def dish_details(page, dish_id):
    """{"kcal": int when stated, "ingredients": [str]} from a dish page.

    None when the page is not that dish's: for an id it does not know, the
    site answers 200 with its monthly calendar.
    """
    canonical = re.search(r'<link rel="canonical" href="[^"]*/(\d+)"', page)
    if not canonical or canonical[1] != dish_id:
        return None
    if not re.search(r'<h2 class="title">', page):
        raise ValueError(f"dish page {dish_id} has no title; the layout changed")
    kcal = re.search(r'>\s*Kalori\s*<.*?<div class="title">\s*(\d+)\s*kcal', page, re.S)
    text = re.search(r'<div class="inner-page__content-description">(.*?)</div>', page, re.S)
    text = html.unescape(re.sub(r"<[^>]+>", " ", text[1])) if text else ""
    found = {"ingredients": ingredient_list(text)}
    if kcal:
        found["kcal"] = int(kcal[1])
    return found


def ingredient_list(text):
    """The ingredients of a page's description, split on ";", without the heading and portions."""
    out = []
    for item in text.split(";"):
        item = " ".join(item.split())
        if m := INGREDIENT_HEADER.match(item):
            item = item[m.end() :].strip()  # keep an ingredient written after the heading
        if not all(w in UNIT_WORDS for w in re.findall(r"[^\W\d_]+", item.lower())):
            out.append(item)
    return out


def fetch_pages(get, todo, sleep=time.sleep, clock=time.monotonic):
    """Fetch up to MAX_PAGES dish pages, one every PAGE_INTERVAL seconds.

    Returns (facts, fetched, unknown, error). The first failure ends the loop,
    since the next pages would fail the same way; the days are still written.
    """
    facts, fetched, unknown, started = {}, 0, 0, None
    for i, url in list(todo.items())[:MAX_PAGES]:
        if started is not None:
            sleep(max(0.0, PAGE_INTERVAL - (clock() - started)))
        started = clock()
        try:
            found = dish_details(get(url).decode("utf-8", "replace"), i)
        except Exception as e:  # network or layout; reported after the days are written
            return facts, fetched, unknown, e
        fetched += 1
        if found is None:
            unknown += 1  # not recorded, so a page the site adds later is still found
        else:
            facts[i] = found
    if fetched >= 5 and unknown == fetched:
        return facts, fetched, unknown, ValueError(f"none of {fetched} dish pages was a dish page; the site changed")
    return facts, fetched, unknown, None


def with_facts(day, facts):
    """The day with known kcal and ingredients added where a dish lacks them; existing values stay."""
    dishes = {}
    for i, dish in day["dishes"].items():
        dishes[i] = {**{k: v for k, v in facts.get(i, {}).items() if k not in dish}, **dish}
    return {**day, "dishes": dishes}


def write_days(store, existing, fresh, facts, today):
    """Write the day files. Returns ({date: day} as on disk afterwards, errors)."""
    t = today.isoformat()
    days, errors = dict(existing), []
    for date in sorted(existing.keys() | fresh.keys()):
        old = existing.get(date)
        if old is not None and old.get("origin") != "yemekhane":
            continue  # migrated from Firestore: never touched
        frozen = date not in fresh or (old is not None and date < t)
        day = with_facts(old if frozen else fresh[date], facts)  # a frozen day only gains what it lacked
        try:
            store.write(f"days/{date[:4]}/{date}.json", day, "day.schema.json")
        except ValueError as e:
            errors.append(str(e))
            continue
        days[date] = day
    return days, errors
