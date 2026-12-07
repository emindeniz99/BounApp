"""dishes.json: the catalog of every dish, rebuilt from all day files on each run.

One entry per dish, under its current id. The cafeteria's new site
(2026-10) numbered every dish afresh, so a dish served since 2019 has an
archive key ("legacy:...") as well as its new number, and the new site
lists some dishes under two numbers. It also spells one dish several ways
("Zy.Taze Fasulye" and "Zy. Taze Fasulye", "İç Pilav" and "İç Pilavı").
Ids that name the same dish, by dish_key, are joined under one current id
(see current_ids); "aliases" maps each other id to it. The history (first
and last served, times served, category) covers them all; kcal,
ingredients and url come from the current id alone, so the job still
fetches a new number's own page instead of reusing an old list.

English names come from names_en.json, {dish_key: English name}, written
by hand for every dish in the catalog. A dish takes the entry for its
current name; a dish the file does not name keeps the English name the old
catalog gave it, if any, and a new dish has none until the file names it
(the app then shows the Turkish name).

Allergen hints come from the ingredient names by keyword. They say what the
list mentions ("içerebilir, listeye göre"), never that a dish is free of
anything: a dish without an ingredient list has no hints at all.
"""

import json
import re
from collections import Counter
from pathlib import Path

ORDER = [
    "gluten",
    "crustaceans",
    "eggs",
    "fish",
    "peanuts",
    "soy",
    "milk",
    "nuts",
    "celery",
    "mustard",
    "sesame",
    "sulphites",
    "lupin",
    "molluscs",
]
# Checked against the 146 ingredient names on the first 150 dish pages
# (2026-12-07). Each keyword matches at the start of a word, so suffixes
# count ("Unu", "Sütü", "Yumurtalı") and words that merely contain it do not
# ("Turunç" is not "un"). Turkish softens a final consonant before a vowel,
# so a few keywords also appear in that form ("ekmeği", "yoğurdu", "balığı").
KEYWORDS = {
    "gluten": [
        "un",
        "bulgur",
        "makarna",
        "ekmek",
        "ekmeğ",
        "irmik",
        "buğday",
        "şehriye",
        "erişte",
        "yufka",
        "galeta",
        "kadayıf",
        "bisküvi",
        "pide",
    ],
    "milk": ["süt", "yoğurt", "yoğurd", "peynir", "tereyağ", "krema", "kaşar", "labne", "ayran"],
    "eggs": ["yumurta", "mayonez"],
    "nuts": ["ceviz", "fındık", "fındığ", "badem", "antep fıstı"],
    "peanuts": ["yer fıstı"],
    "sesame": ["susam", "tahin"],
    "fish": ["balık", "balığ"],
    "soy": ["soya"],
    "celery": ["kereviz"],
    "mustard": ["hardal"],
}
# Phrases removed before matching: a keyword inside them is not that allergen.
NOT_ALLERGENS = ["mısır unu", "pirinç unu", "hindistan cevizi"]
PATTERNS = {key: re.compile(r"(?<!\w)(?:" + "|".join(map(re.escape, words)) + ")") for key, words in KEYWORDS.items()}


def lower(text):
    return text.replace("İ", "i").replace("I", "ı").lower()


def allergens(ingredients):
    text = " ; ".join(lower(x) for x in ingredients)
    for phrase in NOT_ALLERGENS:
        text = text.replace(phrase, " ")
    return [key for key in ORDER if key in PATTERNS and PATTERNS[key].search(text)]


def name_key(name):
    """Turkish lower case, single spaces: the app's nameKey (app/src/lib/favorites.ts).
    The app stores a favorite under it and push.favorite_tag hashes it, so it
    never changes; dish_key is the looser form that says which names are one dish."""
    return " ".join(lower(name).split())


# Words the menu spells more than one way for the same dish: "Zy.Barbunya",
# "Zy. Barbunya" and "Zeytinyağlı Barbunya"; "Antep Çorbası" beside "Antep
# Çorba"; "İç Pilav" beside "İç Pilavı". The app's SPELLINGS, word for word.
SPELLINGS = {
    "zy": "zeytinyağlı",
    "fasülye": "fasulye",
    "çorbası": "çorba",
    "pilavı": "pilav",
    "salatası": "salata",
    "köftesi": "köfte",
}


def dish_key(name):
    """One dish, whatever spelling the menu gives it: the app's dishKey. name_key,
    then apostrophes dropped, "." and "+" read as spaces and SPELLINGS unified.
    job/tests/fixtures/dish_keys.json holds the vectors both test suites check."""
    plain = re.sub(r"[.+]", " ", re.sub(r"['’]", "", name))
    return " ".join(SPELLINGS.get(w, w) for w in name_key(plain).split(" "))


def current_ids(days):
    """{id: the id its dish is listed under}.

    Ids with one name_key are one dish, under the id served last (a university
    number before an archive key on the same day). Names with one dish_key are
    one dish too, under the id of the name served most, so most rows keep the
    id they had; a university number comes before an archive key, because the
    entry's kcal, ingredients and url come from that id's own page and an
    archive key has none.
    """
    last, served = {}, {}
    for date in sorted(days):
        for i, dish in days[date]["dishes"].items():
            last[i] = (date, i.isdigit(), i, name_key(dish["name"]))
    best = {}
    for i, (date, number, _, key) in last.items():
        if key not in best or (date, number, i) > last[best[key]][:3]:
            best[key] = i
    for date, day in days.items():
        for i in day["dishes"]:
            served.setdefault(last[i][3], set()).add(date)
    merged = {}
    for key, i in best.items():
        date, number, _, _ = last[i]
        rank = (number, len(served[key]), date, i)
        k = dish_key(key)
        if k not in merged or rank > merged[k][0]:
            merged[k] = (rank, i)
    return {i: merged[dish_key(key)][1] for i, (*_, key) in last.items()}


NAMES_EN = json.loads(Path(__file__).with_name("names_en.json").read_text(encoding="utf-8"))


def build(days, old, names_en=NAMES_EN):
    """The dishes.json document from {date: day}; name_en from names_en by
    the current name's dish_key, else from the old catalog."""
    current = current_ids(days)
    seen = {}
    for date in sorted(days):
        for i, dish in days[date]["dishes"].items():
            c = current[i]
            e = seen.setdefault(c, {"first_served": date, "times_served": 0, "categories": Counter(), "last_as": {}})
            if e.get("last_served") != date:  # two of its ids on one day are one serving
                e["times_served"] += 1
            e["last_served"] = date
            e["categories"][dish["category"]] += 1
            e["last_as"][dish["category"]] = date
            if i != c and "name" in e:
                continue
            e["name"] = dish["name"]
            if i != c:
                continue
            for key in ("kcal", "url"):
                if key in dish:
                    e[key] = dish[key]
            if dish.get("ingredients") or ("ingredients" in dish and "ingredients" not in e):
                e["ingredients"] = dish["ingredients"]
    old_dishes = (old or {}).get("dishes", {})
    members = {}
    for i, c in current.items():
        members.setdefault(c, []).append(i)
    catalog = {}
    for i, e in seen.items():
        cats, last_as = e.pop("categories"), e.pop("last_as")
        # The most common category; a tie goes to the one served most recently.
        e["category"] = max(cats, key=lambda c: (cats[c], last_as[c]))
        if e.get("ingredients"):
            e["allergens"] = allergens(e["ingredients"])
        kept = [old_dishes[m]["name_en"] for m in [i] + members[i] if "name_en" in old_dishes.get(m, {})]
        name_en = names_en.get(dish_key(e["name"])) or (kept[0] if kept else None)
        if name_en:
            e["name_en"] = name_en
        catalog[i] = e
    aliases = {i: c for i, c in sorted(current.items()) if i != c}
    return {"dishes": catalog, "aliases": aliases}
