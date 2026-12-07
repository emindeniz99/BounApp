"""Join a name the dish groups do not list to a group, or not: a scored decision.

job/dish_groups.json is a judgment of which names are one dish, made once
over every name served so far. The cafeteria keeps inventing spellings
("Krotonlu" for "Krutonlu", "Zy. Mantar Yemeği" for "Zy. Mantar"), so the
catalog build (job/dishes.py) asks match() about each name it meets that the
groups do not list. Code decides, deterministically, from all the evidence
the name comes with:

1. The name. Both names are read as stems: SPELLINGS folded, "yemeği" and
   "yemek" dropped (they only say it is a dish), the possessive taken off
   every word ("Tatlısı" is "Tatlı", "Kebabı" is "Kebap"). Then, best first:
   the same stems once spaces are ignored ("İmambayıldı", "Tahin Pekmez",
   "Lahana"/"Lahanası"); the same stems in another order ("Cheesecake
   Frambuazlı"); a typo: Damerau-Levenshtein distance 1 for names of
   TYPO1_MIN letters or more, 2 for TYPO2_MIN or more, with the same number
   of words.
2. Guards. A word in GUARDS that one name has and the other lacks makes
   them different dishes whatever else agrees: "Etli"/"Etsiz",
   "Kıymalı"/"Kıymasız", "Süzme", "Terbiyeli", "Zeytinyağlı" (the cold
   olive-oil dish beside the hot one). No score overrides a guard.
3. The dish's own data, against what the group has been served as:
   category must be one the group was served under (else it cannot join
   automatically); ingredient lists, when both have one, compared by
   Jaccard over normalised names (quantities, units and pantry staples
   removed) support or veto; kcal, when both state it, close or far
   supports or vetoes a little.

score = name score + data adjustments. join at JOIN or above with no veto;
review (listed for the next judgment pass, best candidate shown) at REVIEW
or above; otherwise the name is a dish of its own. Every threshold is in
THRESHOLDS; job/tests/test_dish_match.py tests each at its edge.

python -m job.dish_match --data <dir> runs the backtest: every name first
served in BACKTEST_FROM or later is held out, the groups are cut to the
names served before it, group data to the days before it, and each held-out
name is matched; the judgment in dish_groups.json is the answer key.
"""

import argparse
import functools
import json
import re
import sys
from collections import Counter
from pathlib import Path

from job.names import GROUPS, KEYS, lower, spelling_key

THRESHOLDS = {
    # Name evidence, by how the names agree.
    "same_stems": 0.95,  # equal once spaces and possessives are ignored
    "reordered": 0.9,  # the same stems in another order
    "typo1": 0.85,  # one edit apart: joins on the name alone
    "typo2": 0.7,  # two edits apart: joins only with the data behind it
    # "Barbunya" beside "Barbunya Yemeği": the menu uses the pair for two
    # recipes as often as for one, so the name alone stays in review; ingredients
    # and kcal that both agree lift it to JOIN.
    "dish_word": 0.7,
    "TYPO1_MIN": 5,  # letters (spaces ignored) a name needs for one edit
    "TYPO2_MIN": 14,  # and for two
    # Data evidence.
    "ingredients_agree": 0.5,  # Jaccard at or above: supports
    "ingredients_agree_bonus": 0.1,
    "ingredients_differ": 0.2,  # Jaccard below: vetoes
    "kcal_close": 0.8,  # smaller/larger at or above: supports
    "kcal_close_bonus": 0.05,
    "kcal_far": 0.5,  # smaller/larger below: vetoes
    # Decision.
    "JOIN": 0.85,
    "REVIEW": 0.6,
}

# Words that make two names different dishes when one has the word and the
# other does not, whatever else agrees.
GUARDS = {"etli", "etsiz", "kıymalı", "kıymasız", "tavuklu", "sebzeli", "süzme", "terbiyeli", "zeytinyağlı"}
# "With" and "without": a word that differs from the other name's word only
# in this ending is a qualifier, not a typo. Over every pair of names the
# dish groups keep apart, this is the rule that fired: "Etli"/"Etsiz",
# "Kıymalı"/"Kıymasız" (two edits) and "Arpa Şehriye"/"Arpa Şehriyeli".
QUALIFIER = re.compile(r"(li|lı|lu|lü|siz|sız|suz|süz)$")
# A typo never replaces a short word: "Gül Böreği" and "Kol Böreği" are two edits apart.
SHORT = 4
DISH_WORDS = {"yemeği", "yemek"}
# Abbreviations spelling_key does not unfold, at the start of a name:
# "Z.Kereviz", "Zt. Barbunya" (spelling_key unfolds "Zy." everywhere).
ABBREVIATIONS = {"z": "zeytinyağlı", "zt": "zeytinyağlı"}
# Words for one thing on this menu (dish_groups.json joins "Piliç Sote" and
# "Tavuk Sote"), and letters the menu writes either way ("Çeşminigâr").
SYNONYMS = {"piliç": "tavuk"}
LETTERS = str.maketrans("âîû", "aiu")
VOWELS = "aeıioöuü"
# A word's last consonant softens before the possessive: kebap -> kebabı.
HARD = {"b": "p", "c": "ç", "d": "t", "ğ": "k"}


def stem(word):
    """The word without a possessive ending: "tatlısı" -> "tatlı",
    "kebabı" -> "kebap", "lahanası" -> "lahana". Not "-li": "etli" stays."""
    if len(word) > 4 and word[-2:] in ("sı", "si", "su", "sü") and word[-3] in VOWELS:
        return word[:-2]
    if len(word) > 4 and word[-1] in "ıiuü" and word[-2] not in VOWELS and word[-2] != "l":
        return word[:-2] + HARD.get(word[-2], word[-2])
    return word


@functools.cache
def words(key):
    """The words that name the dish: no "yemeği", no stray "(" or "/"."""
    out = []
    for w in key.translate(LETTERS).split():
        w = re.sub(r"[^\w]", "", w)
        if not out and w in ABBREVIATIONS:
            w = ABBREVIATIONS[w]
        if w and w not in DISH_WORDS:
            out.append(SYNONYMS.get(w, w))
    return tuple(out)


@functools.cache
def stems(key):
    return tuple(stem(w) for w in words(key))


def distance(a, b, limit):
    """Damerau-Levenshtein (optimal string alignment) distance, or limit + 1 once above it."""
    if abs(len(a) - len(b)) > limit:
        return limit + 1
    prev2, prev = None, list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, cb in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb))
            if prev2 is not None and i > 1 and j > 1 and ca == b[j - 2] and a[i - 2] == cb:
                cur[j] = min(cur[j], prev2[j - 2] + 1)
        if min(cur) > limit:
            return limit + 1
        prev2, prev = prev, cur
    return prev[-1]


def guarded(a, b):
    """The guard word one name has and the other lacks, if any."""
    diff = (set(words(a)) ^ set(words(b))) & GUARDS
    return min(diff) if diff else None


def name_score(new, known, t=THRESHOLDS):
    """(score, how) for two spelling keys, before data; (0, reason) when the name says no."""
    score, how = name_only_score(new, known, t)
    if score and bool(DISH_WORDS & set(new.split())) != bool(DISH_WORDS & set(known.split())):
        return min(score, t["dish_word"]), how + ", one says yemeği"
    return score, how


def name_only_score(new, known, t):
    if (g := guarded(new, known)) is not None:
        return 0.0, f"guard {g}"
    a, b = stems(new), stems(known)
    if min(abs(len("".join(a)) - len("".join(b))), abs(len("".join(words(new))) - len("".join(words(known))))) > 2:
        return 0.0, "no match"  # no rule below joins names more than two letters apart
    if "".join(words(new)) == "".join(words(known)) or "".join(a) == "".join(b):
        return t["same_stems"], "same stems"
    if sorted(a) == sorted(b):
        return t["reordered"], "reordered"
    if len(a) != len(b):
        return 0.0, "word count"
    d = 0
    for x, y, wx, wy in zip(a, b, words(new), words(known)):
        if x == y:
            continue
        if QUALIFIER.sub("", x) == QUALIFIER.sub("", y):
            return 0.0, f"qualifier {x}/{y}"
        if min(len(x), len(y)) < SHORT:
            return 0.0, f"short word {x}/{y}"
        # The words as written too: stemming "Nektari" makes it "nektar", two from "nektarin".
        d += min(distance(x, y, 2), distance(wx, wy, 2))
    size = min(len("".join(a)), len("".join(b)))
    if d == 1 and size >= t["TYPO1_MIN"]:
        return t["typo1"], "typo 1"
    if d == 2 and size >= t["TYPO2_MIN"]:
        return t["typo2"], "typo 2"
    return 0.0, "no match"


# Ingredient names that say nothing about which dish it is.
STAPLES = {"tuz", "su", "sıvıyağ", "sıvı yağ", "ayçiçek yağı", "ayçiçek yağ", "zeytinyağı", "zeytinyağ",
           "karabiber", "pulbiber", "pul biber", "şeker", "toz şeker", "kırmızı toz biber", "toz biber"}
SAME_INGREDIENT = {"kuru soğan": "soğan", "domates salçası": "salça", "domates salça": "salça",
                   "biber salçası": "salça", "dana kuşbaşı": "dana eti", "dana kıyma": "dana eti",
                   "kıyma": "dana eti", "kuşbaşı et": "dana eti", "çarliston biber": "çarliston",
                   "maydandoz": "maydanoz", "dere otu": "dereotu", "limon suyu": "limon"}


def ingredient(text):
    """'Dana Eti 130 gr' -> 'dana eti'; '' for a staple."""
    words = re.sub(r"\(.*?\)|[\d/.,]+|\b(?:gr|g|kg|ml|lt|demet|adet)\b", " ", lower(text)).split()
    name = " ".join(words).replace("i̇", "i")
    name = SAME_INGREDIENT.get(name, name)
    return "" if name in STAPLES else name


def ingredient_set(items):
    return {x for x in map(ingredient, items or []) if x}


def jaccard(a, b):
    return len(a & b) / len(a | b) if a and b else None


class Profile:
    """What a group, or a new name, has been served as."""

    def __init__(self):
        self.categories = Counter()
        self.ingredients = set()
        self.kcal = []

    def add(self, dish):
        self.categories[dish["category"]] += 1
        self.ingredients |= ingredient_set(dish.get("ingredients"))
        if isinstance(dish.get("kcal"), int):
            self.kcal.append(dish["kcal"])

    @property
    def kcal_typical(self):
        return sorted(self.kcal)[len(self.kcal) // 2] if self.kcal else None


def data_score(new, group, t=THRESHOLDS, use=("category", "ingredients", "kcal")):
    """(adjustment, veto reason or None, notes) for a new name's profile against a group's."""
    adjust, veto, notes = 0.0, None, []
    if "category" in use and new.categories and group.categories and not set(new.categories) & set(group.categories):
        veto = "category"
    if "ingredients" in use and (j := jaccard(new.ingredients, group.ingredients)) is not None:
        notes.append(f"ingredients {j:.2f}")
        if j >= t["ingredients_agree"]:
            adjust += t["ingredients_agree_bonus"]
        elif j < t["ingredients_differ"]:
            veto = veto or "ingredients"
    if "kcal" in use and new.kcal_typical and group.kcal_typical:
        r = min(new.kcal_typical, group.kcal_typical) / max(new.kcal_typical, group.kcal_typical)
        notes.append(f"kcal {new.kcal_typical}/{group.kcal_typical}")
        if r >= t["kcal_close"]:
            adjust += t["kcal_close_bonus"]
        elif r < t["kcal_far"]:
            veto = veto or "kcal"
    return adjust, veto, notes


def match(key, profile, groups, t=THRESHOLDS, use=("category", "ingredients", "kcal")):
    """The decision for a spelling key the groups do not list.

    groups: {group key: (member spelling keys, Profile)}. Returns
    {"decision": "join" | "review" | "own", "group": key or None,
    "score": float, "why": str}; "group" is the best candidate, also for
    review."""
    best = None
    for gkey, (members, gprofile) in groups.items():
        score, how = max(name_score(key, m, t) for m in members)
        if score <= 0:
            continue
        adjust, veto, notes = data_score(profile, gprofile, t, use)
        total = round(score + adjust, 4)
        rank = (veto is None, total, gkey)
        if best is None or rank > best[0]:
            best = (rank, gkey, total, veto, ", ".join([how, *notes]))
    if best is None:
        return {"decision": "own", "group": None, "score": 0.0, "why": "no candidate"}
    _, gkey, total, veto, why = best
    if veto:
        why += f"; {veto} disagrees"
    if veto is None and total >= t["JOIN"]:
        decision = "join"
    elif total >= t["REVIEW"]:
        decision = "review"
    else:
        decision = "own"
    return {"decision": decision, "group": gkey, "score": total, "why": why}


# The backtest.
BACKTEST_FROM = "2026-01-01"
SIGNALS = {
    "name only": (),
    "name + category": ("category",),
    "name + category + ingredients": ("category", "ingredients"),
    "name + category + ingredients + kcal": ("category", "ingredients", "kcal"),
}


def merged(profiles):
    out = Profile()
    for p in profiles:
        out.categories += p.categories
        out.ingredients |= p.ingredients
        out.kcal += p.kcal
    return out


def profiles_of(days, before=None):
    """{spelling key: Profile} over the days (before a date, if given), and {key: first date}."""
    profiles, first = {}, {}
    for date in sorted(days):
        if before and date >= before:
            break
        for dish in days[date]["dishes"].values():
            k = spelling_key(dish["name"])
            first.setdefault(k, date)
            profiles.setdefault(k, Profile()).add(dish)
    return profiles, first


def score(cases):
    """Precision and recall of the joins against the judgment ("expected")."""
    joins = [c for c in cases if c["decision"] == "join"]
    right = [c for c in joins if c["group"] == c["expected"]]
    should = [c for c in cases if c["expected"]]
    review = [c for c in cases if c["decision"] == "review"]
    return {
        "held_out": len(cases),
        "should_join": len(should),
        "joined": len(joins),
        "joined_right": len(right),
        "precision": len(right) / len(joins) if joins else 1.0,
        "recall": len(right) / len(should) if should else 1.0,
        "review": len(review),
        "review_right_candidate": sum(c["group"] == c["expected"] for c in review if c["expected"]),
        "review_new_dish": sum(not c["expected"] for c in review),
        "cases": cases,
    }


def backtest(days, start=BACKTEST_FROM, keys=KEYS, use=SIGNALS["name + category + ingredients + kcal"], t=THRESHOLDS):
    """Every name first served from start is new: the groups are cut to the
    names served before it, their data to the days before it."""
    profiles, first = profiles_of(days)
    before, _ = profiles_of(days, start)
    members = {}
    for k in sorted(before):
        members.setdefault(keys.get(k, k), []).append(k)
    groups = {g: (ks, merged(before[k] for k in ks)) for g, ks in members.items()}
    cases = []
    for k in sorted(set(first) - set(before)):
        truth = keys.get(k, k)
        got = match(k, profiles[k], groups, t, use)
        cases.append({"name": k, "expected": truth if truth in groups else None, **got})
    return score(cases)


def leave_one_out(days, keys=KEYS, use=SIGNALS["name + category + ingredients + kcal"], t=THRESHOLDS):
    """Each name in turn is new: it is taken out of its group (a group of one
    disappears) and matched against all the others, with all their data."""
    profiles, _ = profiles_of(days)
    members = {}
    for k in sorted(profiles):
        members.setdefault(keys.get(k, k), []).append(k)
    groups = {g: (ks, merged(profiles[k] for k in ks)) for g, ks in members.items()}
    cases = []
    for k in sorted(profiles):
        g = keys.get(k, k)
        rest = [m for m in members[g] if m != k]
        others = {x: v for x, v in groups.items() if x != g}
        if rest:
            others[g] = (rest, merged(profiles[m] for m in rest))
        got = match(k, profiles[k], others, t, use)
        cases.append({"name": k, "expected": g if rest else None, **got})
    return score(cases)


def report(label, r):
    return (f"{label}: {r['held_out']} names, {r['should_join']} belong to a group; joined {r['joined']} "
            f"({r['joined_right']} right): precision {r['precision']:.3f}, recall {r['recall']:.3f}; review {r['review']} "
            f"({r['review_right_candidate']} with the right candidate, {r['review_new_dish']} new dishes)")


def disagreements(r):
    for c in r["cases"]:
        if (c["decision"] == "join" and c["group"] != c["expected"]) or (c["expected"] and c["decision"] != "join"):
            yield f"  {c['name']!r}: {c['decision']} {c['group']!r} ({c['score']}, {c['why']}); judgment: {c['expected']!r}"


def main(argv=None):
    ap = argparse.ArgumentParser(description="Backtest the dish matcher against the judgment in dish_groups.json.")
    ap.add_argument("--data", required=True, type=Path, help="a checkout of the data branch")
    ap.add_argument("--from", dest="start", default=BACKTEST_FROM)
    args = ap.parse_args(argv)
    days = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(args.data.glob("days/*/*-*-*.json"))}
    for title, run in ((f"Held out: every name first served from {args.start}", lambda use: backtest(days, args.start, use=use)),
                       ("Leave one out: every name, matched against all the others", lambda use: leave_one_out(days, use=use))):
        print(title)
        for label, use in SIGNALS.items():
            r = run(use)
            print("  " + report(label, r))
        print("  Every disagreement with the judgment (all signals):")
        print("\n".join(disagreements(r)) or "  none")
    return 0


if __name__ == "__main__":
    sys.exit(main())
