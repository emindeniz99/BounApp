"""dishes.json: the catalog of every dish, rebuilt from all day files on each run.

Allergen hints come from the ingredient names by keyword. They say what the
list mentions ("içerebilir, listeye göre"), never that a dish is free of
anything: a dish without an ingredient list has no hints at all.
"""

import re
from collections import Counter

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


def build(days, old):
    """The dishes.json document from {date: day}; name_en is kept from the old catalog."""
    seen = {}
    for date in sorted(days):
        for i, dish in days[date]["dishes"].items():
            e = seen.setdefault(i, {"first_served": date, "times_served": 0, "categories": Counter(), "last_as": {}})
            e["times_served"] += 1
            e["last_served"] = date
            e["name"] = dish["name"]
            e["categories"][dish["category"]] += 1
            e["last_as"][dish["category"]] = date
            for key in ("kcal", "url"):
                if key in dish:
                    e[key] = dish[key]
            if dish.get("ingredients") or ("ingredients" in dish and "ingredients" not in e):
                e["ingredients"] = dish["ingredients"]
    old_dishes = (old or {}).get("dishes", {})
    catalog = {}
    for i, e in seen.items():
        cats, last_as = e.pop("categories"), e.pop("last_as")
        # The most common category; a tie goes to the one served most recently.
        e["category"] = max(cats, key=lambda c: (cats[c], last_as[c]))
        if e.get("ingredients"):
            e["allergens"] = allergens(e["ingredients"])
        if "name_en" in old_dishes.get(i, {}):
            e["name_en"] = old_dishes[i]["name_en"]
        catalog[i] = e
    return {"dishes": catalog}
