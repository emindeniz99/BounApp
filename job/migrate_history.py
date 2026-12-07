"""Migrate the 2019-2026 boun.app archive from the Firestore backup to v2 files.

One-time script for boun.app v2 (design doc, section 5, "History migration").
It reads four collections of the Firestore backup of 2026-12-06 and writes

    days/<YYYY>/<YYYY-MM-DD>.json   (schema: job/schema/day.schema.json)
    cinema/<YYYY-MM>.json           (schema: job/schema/cinema.schema.json)

for every date up to and including 2026-10-25. From 2026-10-26 the daily job
reads the university's own sites, so later dates are left alone here.

Sources and how they map:

- yenibounappapiv1/<date> (from 2020-03): structured lists with old dish links,
  kcal and ingredients. Wins over YemekOcak on a date where it has a dish.
- YemekOcak/<date> (from 2019-01): comma-separated names per field.
- kalorivegorselyenibounappapiv1/<_path_slug>: the 2020 dish catalog. Fills
  kcal and ingredients only where a day lacks them.
- cati/liste/<doc>/sinebu: SineBU screenings in four slots (bir, iki, uc, dort).
  The Çatı restaurant menus in the same collection are not migrated.

Only menu and film facts are carried: no banner text (ozlu-*), no image or
page URL, no scraper metadata. The privacy audit of 2026-12-07 reviewed the
inputs; its drops are built in below.

Run with the standard library only:

    python3 job/migrate_history.py BACKUP_DIR OUT_DIR [--stats STATS.json]

The output is byte-identical on every run. The script stops with an error if
OUT_DIR holds a day or cinema file this run did not write.
"""

import argparse
import datetime
import decimal
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

CUTOFF = "2026-10-25"  # last date this migration owns; the live job starts the next day
FIRST = "2019-01-01"  # first date of the archive (YemekOcak)

# v1 meal key -> v2 meal; field -> (variant, category). Order is the v2 order.
V1_MEALS = {"ogle": "lunch", "aksam": "dinner"}
V1_FIELDS = {
    "corba": ("standard", "soup"),
    "anayemek": ("standard", "main"),
    "yardimciyemek": ("standard", "side"),
    "secmeli": ("standard", "extra"),
    "vejeteryan": ("vegetarian", "main"),
}
# YemekOcak field prefix -> meal; suffix -> (variant, category). ozlu-* (banner text) is never read.
YO_MEALS = {"ogle": "lunch", "aks": "dinner"}
YO_FIELDS = {
    "corba": ("standard", "soup"),
    "yemek": ("standard", "main"),
    "pilav": ("standard", "side"),
    "salata": ("standard", "extra"),
    "alt": ("vegetarian", "main"),
}
MEAL_ORDER = ["breakfast", "lunch", "dinner"]
VARIANT_ORDER = ["standard", "vegan", "vegetarian", "package"]
EMPTY = {"", "-", "undefined"}  # values that mean "no dish" ("undefined" is a JavaScript leftover)
NOT_DISHES = {"hayırlı bayramlar"}  # the holiday greeting shown instead of a menu (Ramazan Bayramı 2019)
STATUS_NOTE = "(güncelleniyor)"  # "(being updated)": two catalog pages that hold a status, not a dish

LEGACY_LINK = re.compile(r"/([a-z0-9-]+)/([a-z0-9-]+)")
SLUG = str.maketrans({"ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u"})

KCAL = re.compile(r"\s*(\d+(?:[.,]\d+)?)\s*(kcal|ckal)")
NUMBER = re.compile(r"\s*\d+(?:[.,]\d+)?\s*")
PORTION = re.compile(r"\(\s*(\d+(?:[.,]\d+)?)\s*(?:gr)?\s*\)")
# Above anything but near-pure fat. Of all stated portions in the archive only Lokma Tatlısı
# (957 kcal for 125 g, 7.7 kcal/g) exceeds it; the next highest is 4.2 kcal/g.
MAX_KCAL_PER_GRAM = 6

INGREDIENT_HEADER = re.compile(r"İçindeki\s+Malzemeleri?\s*:?\s*\(\s*Çiğ\s*\)\s*")  # "raw ingredients:" heading
UNIT_WORDS = {"gr", "adet", "demet"}  # an entry with only these words and numbers names no ingredient

SLOTS = ["bir", "iki", "uc", "dort"]
# Labels in a film slot that mean "no screening". Compared in upper case: Turkish lowercasing
# turns SPRING into "sprıng".
EVENT_LABELS = {"BAYRAM", "SPRING BREAK", "SPRING BREAK / BAYRAM", "PANEL"}
# Slots reviewed by hand in the privacy audit of 2026-12-07 (finding F12): None drops the slot
# (a person's name alone, no film); a string replaces the value (the film without a name suffix).
CINEMA_REVIEWED = {
    ("2019-12-07", "bir"): None,
    ("2019-12-02", "uc"): "KRALİÇE LEAR (84')",
}
RUNTIME = re.compile(r"\(\s*(\d{1,3})\s*'?\s*\)")  # "(93')", and "(104)" without the apostrophe
TIME = re.compile(r"\d{2}:\d{2}")
MONTHS = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"]
MONTH_ID = re.compile(r"\s*(\d{1,2})\s+(\w+)\s*(\d{4})?\s*")
NEIGHBOUR_DAYS = 14  # how far a dated doc may be to count as a neighbour when inferring a year


def clean(text):
    """Trim and collapse whitespace; nothing else."""
    return " ".join(text.split())


def norm(name):
    """Turkish-aware lowercase with whitespace collapsed (as app.py's norm)."""
    return clean(name.replace("İ", "i").replace("I", "ı").lower())


def slug(name):
    folded = unicodedata.normalize("NFKD", norm(name).translate(SLUG))
    return re.sub(r"[^a-z0-9]+", "-", folded).strip("-")


def legacy_id(link):
    """'/ana-yemekler/acem-kofte' -> 'legacy:ana-yemekler/acem-kofte'; any other link -> None."""
    m = LEGACY_LINK.fullmatch(link or "")
    return f"legacy:{m[1]}/{m[2]}" if m else None


def is_date(doc_id):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", doc_id):
        return False
    try:
        datetime.date.fromisoformat(doc_id)
    except ValueError:
        return False
    return True


def parse_kcal(text):
    """(kcal or None, kind). Only the kinds starting with 'kcal' carry a value."""
    if not isinstance(text, str) or not text.strip():
        return None, "empty"
    m = KCAL.match(text)
    if not m:
        return None, "number without unit" if NUMBER.fullmatch(text) else "other text"
    rest = text[m.end() :]
    if re.search(r"\d\s*(kcal|ckal)", rest):
        return None, "two values"
    value = decimal.Decimal(m[1].replace(",", "."))
    grams = decimal.Decimal(p[1].replace(",", ".")) if (p := PORTION.search(rest)) else 0
    if 0 < grams * MAX_KCAL_PER_GRAM < value:
        return None, f"over {MAX_KCAL_PER_GRAM} kcal per gram of the stated portion"
    kcal = int(value.to_integral_value(rounding=decimal.ROUND_HALF_UP))
    if not 0 <= kcal <= 3000:
        return None, "out of range"
    if m[2] == "ckal":
        return kcal, "kcal (typo ckal)"
    return kcal, "kcal" if value == kcal else "kcal (decimal, rounded)"


def ingredient_list(items, dropped):
    """Ingredients as listed, trimmed, without the heading line and entries that name no ingredient."""
    out = []
    for item in items:
        text = item.strip() if isinstance(item, str) else ""
        if m := INGREDIENT_HEADER.match(text):
            dropped["ingredient heading"] += 1
            text = text[m.end() :].strip()  # one heading also carries an ingredient: keep that part
            if not text:
                continue
        if all(w in UNIT_WORDS for w in re.findall(r"[^\W\d_]+", text.lower())):
            dropped["ingredient entry naming no ingredient"] += 1
            continue
        out.append(text)
    return out


# ---------------------------------------------------------------- menus


def v1_dishes(doc, skipped):
    """[(meal, variant, category, name, link, kcal text, ingredients)] of one v1 document."""
    out = []
    for key, value in doc.items():
        if key == "gun":  # weekday name, derived from the date
            continue
        meal = V1_MEALS[key]  # an unknown meal key raises: the backup has no breakfast
        for field, (variant, category) in V1_FIELDS.items():
            for x in value[field]:
                name = clean(x["isim"])
                if norm(name) in EMPTY:
                    skipped[f"yenibounappapiv1: dish named {name!r}"] += 1
                    continue
                more = x["more"]
                out.append((meal, variant, category, name, x["link"], more["kalori"], more["icindekiler"]))
    return out


def yo_dishes(doc, skipped):
    """The same list for one YemekOcak document; YemekOcak has names only."""
    out = []
    for prefix, meal in YO_MEALS.items():
        for suffix, (variant, category) in YO_FIELDS.items():
            value = doc.get(prefix + suffix)
            if not isinstance(value, str):
                skipped["YemekOcak: field value is not text"] += 1
                continue
            for part in value.split(","):
                name = clean(part)
                if norm(name) in EMPTY:
                    skipped[
                        "YemekOcak: 'undefined' as a dish" if norm(name) == "undefined" else "YemekOcak: '-' or empty"
                    ] += 1
                elif norm(name) in NOT_DISHES:
                    skipped["YemekOcak: holiday greeting in a dish field"] += 1
                else:
                    out.append((meal, variant, category, name, None, "", []))
    return out


def usable_catalog(catalog, skipped):
    """Catalog docs that describe a dish: drops 'undefined' and '(Güncelleniyor)' pages."""
    out = {}
    for key, entry in catalog.items():
        name = norm(entry["data"]["isim"])
        if name in EMPTY:
            skipped["catalog: doc named 'undefined'"] += 1
        elif STATUS_NOTE in name:
            skipped["catalog: doc named with '(Güncelleniyor)'"] += 1
        else:
            out[key] = entry["data"]  # only isim, kalori and icindekiler are ever read; never gorseller
    return out


class Ids:
    """Dish ids: the old link where there is one, else a legacy id found by name, else name:<slug>."""

    def __init__(self, v1_days, catalog):
        counts = defaultdict(Counter)  # normalized name -> legacy id -> times served in v1
        for dishes in v1_days:
            for _, _, _, name, link, _, _ in dishes:
                if lid := legacy_id(link):
                    counts[norm(name)][lid] += 1
        for key, data in catalog.items():
            if lid := legacy_id(key.replace("_", "/")):
                counts[norm(data["isim"])][lid] += 0
        # Several old links can carry one name (pirinc-pilavi, pirinc-pilavi-0): take the most
        # served, then the first in sort order, so a name maps to one id everywhere.
        self.by_name = {n: min(c, key=lambda lid, c=c: (-c[lid], lid)) for n, c in counts.items()}
        self.sources = Counter()

    def __call__(self, name, link):
        if lid := legacy_id(link):
            self.sources["old link"] += 1
            return lid
        kind = f"{link.split('/')[1]} link" if link else "no link"
        if lid := self.by_name.get(norm(name)):
            self.sources[f"{kind}, legacy id found by name"] += 1
            return lid
        self.sources[f"{kind}, name slug"] += 1
        return "name:" + slug(name)


class Catalog:
    """The 2020 dish catalog, looked up by old link, else by normalized name."""

    def __init__(self, catalog):
        self.by_link = {key.replace("_", "/"): data for key, data in catalog.items()}
        self.by_name = defaultdict(list)
        for link in sorted(self.by_link):
            self.by_name[norm(self.by_link[link]["isim"])].append(link)

    def find(self, link, name, dish_id):
        if link in self.by_link:
            return self.by_link[link], "link"
        links = self.by_name.get(norm(name), [])
        if len(links) > 1:
            # One name, several catalog pages: only the page the dish id points to is safe.
            links = [x for x in links if legacy_id(x) == dish_id] or links
        if len(links) == 1:
            return self.by_link[links[0]], "name"
        return None, "ambiguous name" if links else "not in catalog"


def build_day(date, origin, dishes, ids, catalog, stats):
    """One day file, or None when no meal has a dish."""
    meals = defaultdict(lambda: defaultdict(list))
    found = {}  # dish id -> its first category, name and link, and the day's own kcal and ingredients
    for meal, variant, category, name, link, kcal_text, ingredients in dishes:
        did = ids(name, link)
        meals[meal][variant].append(did)
        kcal = None
        if origin == "archive:yenibounappapiv1":
            kcal, kind = parse_kcal(kcal_text)
            stats["kcal_kinds"][kind] += 1
        own = {"kcal": kcal, "ingredients": ingredient_list(ingredients, stats["ingredients_dropped"])}
        if did not in found:
            found[did] = {"category": category, "name": name, "link": link, **own}
            continue
        first = found[did]
        if first["category"] != category:
            stats["category_conflicts"].append(f"{date} {did}: {first['category']} kept, {category} dropped")
        for key in ("kcal", "ingredients"):
            if not first[key] and own[key]:
                first[key] = own[key]
    if not meals:
        return None
    out = {}
    for did, d in found.items():
        dish = {"name": d["name"], "category": d["category"]}
        if d["kcal"] is None or not d["ingredients"]:
            entry, how = catalog.find(d["link"], d["name"], did)
            stats["catalog_lookups"][how] += 1
            if entry and d["kcal"] is None and (kcal := parse_kcal(entry["kalori"])[0]) is not None:
                d["kcal"] = kcal
                stats["catalog_fills"][f"kcal by {how}"] += 1
            if entry and not d["ingredients"] and (items := ingredient_list(entry["icindekiler"], Counter())):
                d["ingredients"] = items
                stats["catalog_fills"][f"ingredients by {how}"] += 1
        if d["kcal"] is not None:
            dish["kcal"] = d["kcal"]
        if d["ingredients"]:
            dish["ingredients"] = d["ingredients"]
        out[did] = dish
    return {
        "date": date,
        "origin": origin,
        "meals": {m: {v: meals[m][v] for v in VARIANT_ORDER if v in meals[m]} for m in MEAL_ORDER if m in meals},
        "dishes": out,
    }


def compare(date, v1, yo, overlap):
    """Record where the two collections name different dishes for the same meal and field."""

    def by_slot(dishes):
        slots = defaultdict(Counter)
        for meal, variant, category, name, *_ in dishes:
            slots[(meal, variant, category)][norm(name)] += 1
        return slots

    a, b = by_slot(v1), by_slot(yo)
    counts, diffs = overlap["counts"], []
    for slot in sorted(set(a) | set(b), key=lambda s: (MEAL_ORDER.index(s[0]), s[1], s[2])):
        only_v1, only_yo = a[slot] - b[slot], b[slot] - a[slot]
        if only_v1 or only_yo:
            diffs.append(
                {"slot": "/".join(slot), "v1": sorted(only_v1.elements()), "YemekOcak": sorted(only_yo.elements())}
            )
            counts["names only in v1"] += only_v1.total()
            counts["names only in YemekOcak"] += only_yo.total()
    counts["days compared"] += 1
    if diffs:
        counts["days with differences"] += 1
        counts["slots with differences"] += len(diffs)
        overlap["differences"].append({"date": date, "diffs": diffs})


def build_days(yo, v1, catalog_docs, stats):
    skipped = stats["skipped"]
    yo_days, v1_days = {}, {}
    for name, docs, days in (("YemekOcak", yo, yo_days), ("yenibounappapiv1", v1, v1_days)):
        for doc_id, doc in docs.items():
            if not is_date(doc_id):  # never guess the date of a malformed id
                skipped[f"{name}: doc id is not a calendar date"] += 1
                stats["non_date_ids"][name].append(doc_id)
            elif doc_id > CUTOFF:
                skipped[f"{name}: date after {CUTOFF} (the live job's)"] += 1
            else:
                days[doc_id] = doc["data"]
    v1_parsed = {date: v1_dishes(doc, skipped) for date, doc in v1_days.items()}
    yo_parsed = {date: yo_dishes(doc, skipped) for date, doc in yo_days.items()}
    catalog_docs = usable_catalog(catalog_docs, skipped)
    ids = Ids(v1_parsed.values(), catalog_docs)
    catalog = Catalog(catalog_docs)
    overlap = stats["overlap"]
    out = {}
    for date in sorted(set(yo_days) | set(v1_days)):
        a, b = v1_parsed.get(date, []), yo_parsed.get(date, [])
        if a and b:
            compare(date, a, b, overlap)
        elif date in v1_days and b:
            overlap["v1 doc without a dish, YemekOcak used"].append(date)  # v1 "has" a date only with dishes
        origin, dishes = ("archive:yenibounappapiv1", a) if a else ("archive:YemekOcak", b)
        if day := build_day(date, origin, dishes, ids, catalog, stats):
            out[date] = day
        else:
            skipped["date with no dish in either collection (no file)"] += 1
    stats["id_sources"] = ids.sources
    return out


# ---------------------------------------------------------------- cinema


def slot_entries(doc_id, data, skipped):
    """[(slot index, time or None, raw title)] of one sinebu doc; '-', labels and junk are counted and dropped."""
    out = []
    for i, slot in enumerate(SLOTS):
        value = data.get(slot)
        if isinstance(value, dict) and "__type" in value:
            skipped[f"slot holds a {value['__type']}"] += 1
            continue
        pairs = value.items() if isinstance(value, dict) else [(None, value)]
        for time, title in pairs:
            if (doc_id, slot) in CINEMA_REVIEWED:
                if CINEMA_REVIEWED[doc_id, slot] is None:
                    skipped["reviewed: a person's name, not a film"] += 1
                    continue
                title = CINEMA_REVIEWED[doc_id, slot]
                skipped["reviewed: name suffix removed from the title (film kept)"] += 1
            if not isinstance(title, str):
                skipped["slot holds no text"] += 1
            elif clean(title) in ("", "-"):
                skipped["slot is '-'"] += 1
            elif clean(title).upper() in EVENT_LABELS:
                skipped[f"event label {clean(title)!r}, not a film"] += 1
            else:
                if time and not TIME.fullmatch(time):
                    skipped["time not HH:MM (film kept without it)"] += 1
                    time = None
                out.append((i, time, title))
    return out


def screening(date, time, raw):
    """'THE INNOCENT / MASUM (98\\')' -> title without the runtime, and minutes."""
    title, minutes = clean(raw), None
    if runtime := list(RUNTIME.finditer(title)):
        m = runtime[-1]
        title = clean(title[: m.start()] + " " + title[m.end() :])
        minutes = int(m[1]) if 1 <= int(m[1]) <= 600 else None
    out = {"date": date}
    if time:
        out["time"] = time
    out["title"] = title
    if minutes:
        out["minutes"] = minutes
    return out


def timestamp_date(data):
    for slot in SLOTS:
        value = data.get(slot)
        if isinstance(value, dict) and value.get("__type") == "timestamp":
            return datetime.datetime.fromisoformat(value["value"]).astimezone(datetime.UTC).date().isoformat()
    return None


def year_scores(day, month, titles, dated):
    """Per candidate year: how many dated docs within NEIGHBOUR_DAYS share a film with this doc."""
    scores = {}
    for year in sorted({d.year for d in dated}):
        try:
            date = datetime.date(year, month, day)
        except ValueError:
            continue
        span = datetime.timedelta(days=NEIGHBOUR_DAYS)
        scores[year] = sum(1 for d, t in dated.items() if abs(d - date) <= span and t & titles)
    return scores


def build_cinema(cati, stats):
    cinema = stats["cinema"]
    docs = cati["liste"]["subcollections"]
    dated_titles = {}
    for doc_id, sub in docs.items():
        if is_date(doc_id) and sub.get("sinebu"):
            entries = slot_entries(doc_id, sub["sinebu"]["data"], Counter())
            dated_titles[datetime.date.fromisoformat(doc_id)] = {screening("", None, r)["title"] for *_, r in entries}
    by_date = {}
    for doc_id in sorted(docs, key=lambda k: (not is_date(k), k)):  # dated docs first: they win on a clash
        sub = docs[doc_id]
        if not sub.get("sinebu"):
            cinema["docs skipped"]["no sinebu doc (Çatı restaurant menu only)"] += 1
            continue
        data = sub["sinebu"]["data"]
        skipped = Counter()
        entries = slot_entries(doc_id, data, skipped)
        record = {"id": doc_id}
        if is_date(doc_id):
            date = doc_id
        elif (m := MONTH_ID.fullmatch(norm(doc_id))) and m[2] in MONTHS:
            day, month = int(m[1]), MONTHS.index(m[2]) + 1
            if m[3]:
                year = int(m[3])
            else:
                # Certain only when the films of exactly one year's neighbouring docs overlap this doc's.
                scores = year_scores(day, month, {screening("", None, r)["title"] for *_, r in entries}, dated_titles)
                hits = [y for y, n in scores.items() if n]
                year = hits[0] if len(hits) == 1 else None
                record["neighbours sharing a film, per year"] = scores
            date = datetime.date(year, month, day).isoformat() if year else None
            record["how"] = "day and Turkish month name; year from neighbouring dated docs"
        else:
            date = timestamp_date(data)
            record["how"] = "timestamp in a slot" if date else "no date in the id, no timestamp"
        record["date"] = date
        if not date:
            cinema["docs skipped"]["no date found"] += 1
        elif date in by_date:
            cinema["docs skipped"]["another doc already holds that date"] += 1
        elif date > CUTOFF:
            cinema["docs skipped"][f"date after {CUTOFF}"] += 1
        else:
            cinema["docs used"] += 1
            cinema["slots skipped"].update(skipped)
            by_date[date] = entries
            record["used"] = True
        if not is_date(doc_id):
            cinema["messy ids"].append(record)
    months = defaultdict(list)
    for date, entries in by_date.items():
        for i, time, raw in entries:
            months[date[:7]].append((date, time or "", i, screening(date, time, raw)))
    return {
        month: {
            "month": month,
            "origin": "archive:cati",
            "screenings": [s for *_, s in sorted(rows, key=lambda r: r[:3])],
        }
        for month, rows in sorted(months.items())
    }


# ---------------------------------------------------------------- gaps, stats, output


def gaps(dates):
    """Runs of weekdays with no day file (a weekend inside a run doesn't break it), and the
    weekend days with no file outside those runs."""
    first, last = datetime.date.fromisoformat(FIRST), datetime.date.fromisoformat(CUTOFF)
    every_day = [first + datetime.timedelta(days=n) for n in range((last - first).days + 1)]
    runs, run = [], None
    for d in every_day:
        if d.weekday() >= 5:
            continue
        if d.isoformat() not in dates:
            run = run or {"from": d.isoformat(), "weekdays": 0}
            run["to"], run["weekdays"] = d.isoformat(), run["weekdays"] + 1
        elif run:
            runs.append(run)
            run = None
    if run:
        runs.append(run)
    weekends = defaultdict(list)
    for d in every_day:
        day = d.isoformat()
        if d.weekday() >= 5 and day not in dates and not any(r["from"] < day < r["to"] for r in runs):
            weekends[day[:4]].append(day)
    return {"weekday_runs": runs, "weekend_days_outside_runs": weekends}


def summarize(days, months, stats):
    per_year = defaultdict(Counter)
    coverage = defaultdict(Counter)
    for date, day in days.items():
        year = date[:4]
        per_year[year][day["origin"]] += 1
        for dish in day["dishes"].values():
            coverage[year]["dish entries"] += 1
            coverage[year]["with kcal"] += "kcal" in dish
            coverage[year]["with ingredients"] += "ingredients" in dish
        stats["dish_occurrences"] += sum(len(v) for meal in day["meals"].values() for v in meal.values())
    distinct = {did for day in days.values() for did in day["dishes"]}
    stats["distinct_ids"] = Counter(did.split(":")[0] for did in distinct)
    stats["days_per_year"] = per_year
    stats["dish_coverage_per_year"] = coverage
    stats["day_files"] = len(days)
    stats["gaps"] = gaps(set(days))
    stats["cinema"]["month files"] = len(months)
    stats["cinema"]["screenings per year"] = Counter(s["date"][:4] for m in months.values() for s in m["screenings"])


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"


def write(out_dir, days, months):
    files = {out_dir / "days" / d[:4] / f"{d}.json": day for d, day in days.items()}
    files |= {out_dir / "cinema" / f"{m}.json": month for m, month in months.items()}
    for path, obj in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(dump(obj).encode("utf-8"))
    stale = sorted({*out_dir.glob("days/*/*.json"), *out_dir.glob("cinema/*.json")} - set(files))
    if stale:
        raise SystemExit(f"{len(stale)} files in {out_dir} were not written by this run, e.g. {stale[0]}")


def new_stats():
    return {
        "skipped": Counter(),
        "non_date_ids": defaultdict(list),
        "kcal_kinds": Counter(),
        "ingredients_dropped": Counter(),
        "catalog_lookups": Counter(),
        "catalog_fills": Counter(),
        "category_conflicts": [],
        "overlap": {"counts": Counter(), "differences": [], "v1 doc without a dish, YemekOcak used": []},
        "dish_occurrences": 0,
        "cinema": {"docs used": 0, "docs skipped": Counter(), "slots skipped": Counter(), "messy ids": []},
    }


def migrate(backup_dir, out_dir):
    """Read the backup, write the v2 files, return the figures for the report."""

    def load(name):
        return json.loads((backup_dir / f"{name}.json").read_text(encoding="utf-8"))

    stats = new_stats()
    days = build_days(load("YemekOcak"), load("yenibounappapiv1"), load("kalorivegorselyenibounappapiv1"), stats)
    months = build_cinema(load("cati"), stats)
    write(out_dir, days, months)
    summarize(days, months, stats)
    return stats


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("backup_dir", type=Path, help="folder of the dated backup, e.g. .../2026-12-06")
    ap.add_argument("out_dir", type=Path, help="where days/ and cinema/ are written")
    ap.add_argument("--stats", type=Path, help="also write the report figures here as JSON")
    args = ap.parse_args(argv)
    stats = migrate(args.backup_dir, args.out_dir)
    if args.stats:
        args.stats.write_text(json.dumps(stats, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{stats['day_files']} day files, {stats['cinema']['month files']} cinema files", file=sys.stderr)


if __name__ == "__main__":
    main()
