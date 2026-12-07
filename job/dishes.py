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

The name to show and the English name come from the dish groups
(job/dish_groups.json, read by job/names.py): "display_name" is the group's
Turkish name ("Zeytinyağlı Taze Fasulye" for "Zy.Taze Fasulye"), "name_en"
its English one. "name" stays the menu's own spelling, because the app keys
favorites and push tags by it. A name the groups do not list goes through
job/dish_match.py: it joins a group when the name and its data clearly
agree, else it is a dish of its own, its name tidied by the style rules in
code (names.tidy) and its English name kept from the old catalog, if any.
Every such name is listed in "new_names" for the next judgment pass (the
data-health job opens an issue for them), and "keys" publishes the group of
every spelling whose group key differs from its own spelling key, so the
app and the push job join the same names as the catalog.

Allergen hints come from the ingredient names by keyword. They say what the
list mentions ("içerebilir, listeye göre"), never that a dish is free of
anything: a dish without an ingredient list has no hints at all.
"""

import re
from collections import Counter

from job import dish_match
from job.names import GROUPS, dish_key, group_keys, lower, name_key, spelling_key, tidy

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


def allergens(ingredients):
    text = " ; ".join(lower(x) for x in ingredients)
    for phrase in NOT_ALLERGENS:
        text = text.replace(phrase, " ")
    return [key for key in ORDER if key in PATTERNS and PATTERNS[key].search(text)]


def current_ids(days, keys=None):
    """{id: the id its dish is listed under}.

    Ids with one name_key are one dish, under the id served last (a university
    number before an archive key on the same day). Names with one dish_key
    (keys: {spelling_key: group key}, the groups file's by default) are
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
        k = dish_key(key, keys)
        if k not in merged or rank > merged[k][0]:
            merged[k] = (rank, i)
    return {i: merged[dish_key(key, keys)][1] for i, (*_, key) in last.items()}


def resolve(days, groups):
    """({spelling_key: group key}, {spelling_key: match decision}): the groups file's
    keys, plus the names dish_match joins to a group. Each name the file does
    not list is matched against the groups alone, with the data of every day
    served, so the decision does not depend on the order names arrived in."""
    keys = group_keys(groups)
    profiles, _ = dish_match.profiles_of(days)
    members = {}
    for k, g in keys.items():
        members.setdefault(g, []).append(k)
    candidates = {g: (ks, dish_match.merged(profiles[k] for k in ks if k in profiles)) for g, ks in members.items()}
    decisions = {}
    for k in sorted(set(profiles) - set(keys)):
        decisions[k] = dish_match.match(k, profiles[k], candidates)
    joined = {k: d["group"] for k, d in decisions.items() if d["decision"] == "join"}
    return {**keys, **joined}, decisions


def build(days, old, groups=GROUPS):
    """The dishes.json document from {date: day}. groups: {group key: group},
    dish_groups.json's by default; display_name and name_en come from the
    group of the current name, name_en else from the old catalog."""
    keys, decisions = resolve(days, groups)
    current = current_ids(days, keys)
    seen, spelled = {}, {}
    for date in sorted(days):
        for i, dish in days[date]["dishes"].items():
            c = current[i]
            spelled[spelling_key(dish["name"])] = (dish["name"], c)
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
        group = groups.get(dish_key(e["name"], keys))
        kept = [old_dishes[m]["name_en"] for m in [i] + members[i] if "name_en" in old_dishes.get(m, {})]
        name_en = (group or {}).get("en") or (kept[0] if kept else None)
        name = e.pop("name")
        e = {"name": name, "display_name": group["tr"] if group else tidy(name), **e}
        if name_en:
            e["name_en"] = name_en
        catalog[i] = e
    aliases = {i: c for i, c in sorted(current.items()) if i != c}
    published = {k: g for k, g in sorted(keys.items()) if k != g}
    return {"dishes": catalog, "aliases": aliases, "keys": published, "new_names": new_names(decisions, spelled, groups)}


def new_names(decisions, spelled, groups):
    """The names the groups file does not list, for the next judgment pass:
    each as last served, the catalog id it is listed under, dish_match's
    decision and the best candidate group it saw (for "own", none or one
    below REVIEW)."""
    out = []
    for k, d in sorted(decisions.items()):
        name, i = spelled[k]
        entry = {"name": name, "id": i, "decision": d["decision"], "score": d["score"], "why": d["why"]}
        if d["group"]:
            entry["candidate"] = {"key": d["group"], "display_name": groups[d["group"]]["tr"]}
        out.append(entry)
    return out
