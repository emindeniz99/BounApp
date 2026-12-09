"""Evidence for the dish group audit of 2026-12-09.

Reads every day file on the data branch and job/dish_groups.json, and writes
two lists for a person to judge:

- across groups: pairs of groups whose names could be one dish (the same
  root words in another order or with -li/-lı, a typo, one word more), each
  with how often both were served and whether they were ever served on the
  same day or in the same meal;
- within groups: every pair of names a group joins, with the same evidence,
  so a group that joins two dishes shows up (served in one meal, different
  categories, different ingredient lists or kcal).

The decisions are in decisions.json (apply.py writes them into the groups
file) and in the note beside this folder; this script only gathers the
evidence, and detail.py prints one name's servings. Run from the repository
root:

    PYTHONPATH=. python docs/research/2026-12-09-dish-group-audit/audit.py \
        --data <data-branch checkout> --out <dir>
"""

import argparse
import itertools
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

from job import dish_match
from job.names import GROUPS, KEYS, spelling_key

# Words that name how the cafeteria presents a dish rather than which dish it
# is; a pair that differs only by one of them is a candidate, not a merge.
FILLER = {"fırında", "fırın", "usulü", "usul", "garnitürlü", "garnitür", "garnitürü", "ev", "special", "özel",
          "sos", "soslu", "porsiyon", "bol", "nefis", "lezzetli", "çeşit", "çeşitleri"}
# Words that, beside a one-word name ("Nohut", "Barbunya"), still make a
# candidate: meat or none, olive oil, vegan, and the presentation words.
QUALIFIERS = FILLER | {"et", "-et", "kıyma", "-kıyma", "zeytinyağ", "vegan", "taze", "sade", "karışık", "sıcak",
                       "soğuk", "kruton", "kuru"}
WITH = re.compile(r"(li|lı|lu|lü)$")
WITHOUT = re.compile(r"(siz|sız|suz|süz)$")


def root(word):
    """A word reduced to what it names: possessive off, then -li/-lı taken off
    ("tavuklu" and "tavuk" are one root), -siz kept apart as "-root"."""
    w = dish_match.stem(word)
    if len(w) >= 4 and WITHOUT.search(w):
        return "-" + w[:-3]
    if len(w) >= 4 and WITH.search(w):
        return w[:-2]
    return w


def roots(key):
    return tuple(sorted(root(w) for w in dish_match.words(key)))


def load_days(data):
    return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(data.glob("days/*/*-*-*.json"))}


class Stat:
    def __init__(self):
        self.meals = set()  # (date, meal)
        self.menus = set()  # (date, meal, menu)
        self.days = set()
        self.slots = Counter()  # "lunch/standard"
        self.categories = Counter()
        self.kcal = []
        self.ingredients = set()
        self.spellings = Counter()

    def add(self, date, meal, menu, dish):
        self.meals.add((date, meal))
        self.menus.add((date, meal, menu))
        self.days.add(date)
        self.slots[f"{meal}/{menu}"] += 1
        self.categories[dish["category"]] += 1
        if isinstance(dish.get("kcal"), int):
            self.kcal.append(dish["kcal"])
        self.ingredients |= dish_match.ingredient_set(dish.get("ingredients"))
        self.spellings[dish["name"]] += 1

    def summary(self):
        days = sorted(self.days)
        kcal = sorted(self.kcal)[len(self.kcal) // 2] if self.kcal else None
        return {
            "served": len(self.meals),
            "first": days[0] if days else None,
            "last": days[-1] if days else None,
            "categories": dict(self.categories.most_common()),
            "slots": dict(self.slots.most_common()),
            "kcal": kcal,
            "ingredients": sorted(self.ingredients),
            "spellings": dict(self.spellings.most_common()),
        }


def together(a, b):
    """How two stats meet: meals with both (any menu), same menu, same day,
    and the months each was served in."""
    months_a = {d[:7] for d in a.days}
    months_b = {d[:7] for d in b.days}
    return {
        "same_menu": len(a.menus & b.menus),
        "same_meal": len(a.meals & b.meals),
        "same_day": len(a.days & b.days),
        "shared_months": len(months_a & months_b),
        "ingredients_jaccard": dish_match.jaccard(a.ingredients, b.ingredients),
    }


ASCII = str.maketrans("ıışğüöçâîû", "iisguocaiu")


def name_relation(ka, kb):
    """Why two spelling keys could be one dish, or None. Best first."""
    ra, rb = roots(ka), roots(kb)
    if ra == rb:
        return "same roots"
    if tuple(sorted(r.translate(ASCII) for r in ra)) == tuple(sorted(r.translate(ASCII) for r in rb)):
        return "same without Turkish letters"
    fa = tuple(r for r in ra if r not in FILLER)
    fb = tuple(r for r in rb if r not in FILLER)
    if fa == fb and fa:
        return "differ by filler " + " ".join(sorted((set(ra) ^ set(rb))))
    sa, sb = Counter(ra), Counter(rb)
    if len(ra) == len(rb) and sum((sa - sb).values()) == 1:
        x, y = next(iter(sa - sb)), next(iter(sb - sa))
        if min(len(x), len(y)) >= 4 and dish_match.distance(x.translate(ASCII), y.translate(ASCII), 2) <= 2:
            return f"typo {x}/{y}"
    score, how = dish_match.name_score(ka, kb)
    if score > 0:
        return f"matcher {how} {score}"
    ja, jb = "".join(fa).translate(ASCII), "".join(fb).translate(ASCII)
    if len(ja) >= 8 and dish_match.distance(ja, jb, 2) <= 2:
        return "close letters"
    extra = (sa - sb) + (sb - sa)
    if sum(extra.values()) == 1 and (min(len(ra), len(rb)) >= 2 or next(iter(extra)) in QUALIFIERS):
        return "one word more: " + next(iter(extra))
    return None


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    args = ap.parse_args(argv)
    days = load_days(args.data)
    published = json.loads((args.data / "dishes.json").read_text(encoding="utf-8")).get("keys", {})
    keys = {**KEYS, **{k: g for k, g in published.items() if k not in KEYS}}

    by_key = defaultdict(Stat)
    for date, day in days.items():
        for meal, menus in day.get("meals", {}).items():
            for menu, ids in menus.items():
                for i in ids:
                    dish = day["dishes"][i]
                    by_key[spelling_key(dish["name"])].add(date, meal, menu, dish)
    by_group = defaultdict(Stat)
    members = defaultdict(list)
    for k, s in by_key.items():
        g = keys.get(k, k)
        members[g].append(k)
        t = by_group[g]
        t.meals |= s.meals
        t.menus |= s.menus
        t.days |= s.days
        t.slots += s.slots
        t.categories += s.categories
        t.kcal += s.kcal
        t.ingredients |= s.ingredients
        t.spellings += s.spellings

    def label(g):
        return GROUPS[g]["tr"] if g in GROUPS else f"(unlisted) {g}"

    args.out.mkdir(parents=True, exist_ok=True)
    unlisted = sorted(set(by_key) - set(KEYS))
    in_file_not_served = sorted(set(KEYS) - set(by_key))

    # Across groups.
    cross = []
    for ga, gb in itertools.combinations(sorted(members), 2):
        best = None
        for ka in members[ga]:
            for kb in members[gb]:
                rel = name_relation(ka, kb)
                if rel and (best is None or len(rel) < len(best[2])):
                    best = (ka, kb, rel)
        if best:
            cross.append({"a": label(ga), "b": label(gb), "key_a": ga, "key_b": gb, "names": best[:2], "relation": best[2],
                          "stat_a": by_group[ga].summary(), "stat_b": by_group[gb].summary(),
                          **together(by_group[ga], by_group[gb])})

    # Within groups.
    within = []
    for g, ks in sorted(members.items()):
        if len(ks) < 2:
            continue
        for ka, kb in itertools.combinations(sorted(ks), 2):
            sa, sb = by_key[ka], by_key[kb]
            within.append({"group": label(g), "key": g, "a": ka, "b": kb, "relation": name_relation(ka, kb),
                           "stat_a": sa.summary(), "stat_b": sb.summary(), **together(sa, sb)})

    doc = {
        "names_served": sum(len(s.spellings) for s in by_key.values()),
        "spelling_keys_served": len(by_key),
        "groups_served": len(members),
        "groups_in_file": len(GROUPS),
        "unlisted_keys": unlisted,
        "listed_but_never_served": in_file_not_served,
        "cross": cross,
        "within": within,
    }
    (args.out / "evidence.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"names served {doc['names_served']}, spelling keys {doc['spelling_keys_served']}, groups served "
          f"{doc['groups_served']}, groups in file {doc['groups_in_file']}, unlisted {len(unlisted)}, "
          f"cross candidates {len(cross)}, within pairs {len(within)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
