"""Every serving of the names asked for, for reading a candidate by hand.

    PYTHONPATH=. python docs/research/2026-12-09-dish-group-audit/detail.py \
        --data <data-branch checkout> "Kuru Fasulye" "Etsiz Kuru Fasulye" ...

For each name (matched by spelling key): its group, every distinct
ingredient list and kcal, its ids, and each serving as date, meal/menu and
the rest of that menu, so a reader sees which slot it filled and what it
was served beside.
"""

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

from job.names import GROUPS, KEYS, spelling_key


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, type=Path)
    ap.add_argument("--max", type=int, default=12, help="servings to list per name (first and last)")
    ap.add_argument("names", nargs="+")
    args = ap.parse_args(argv)
    # A name may be a group's display name ("Patlıcan Musakkası"): then every name of the group.
    by_tr = {g["tr"].casefold(): [spelling_key(n) for n in g["names"]] for g in GROUPS.values()}
    wanted = []
    for n in args.names:
        for k in by_tr.get(n.casefold(), [spelling_key(n)]):
            if k not in wanted:
                wanted.append(k)
    rows = defaultdict(list)
    lists, kcals, ids = defaultdict(Counter), defaultdict(Counter), defaultdict(Counter)
    for p in sorted(args.data.glob("days/*/*-*-*.json")):
        day = json.loads(p.read_text(encoding="utf-8"))
        for meal, menus in day.get("meals", {}).items():
            for menu, dish_ids in menus.items():
                names = [day["dishes"][i]["name"] for i in dish_ids]
                for i in dish_ids:
                    dish = day["dishes"][i]
                    k = spelling_key(dish["name"])
                    if k not in wanted:
                        continue
                    others = [n for n in names if spelling_key(n) != k]
                    rows[k].append(f"{day['date']} {meal}/{menu} {dish['category']}: {', '.join(others)}")
                    lists[k][tuple(dish.get("ingredients") or ())] += 1
                    kcals[k][dish.get("kcal")] += 1
                    ids[k][i] += 1
    for k in wanted:
        g = KEYS.get(k, k)
        label = GROUPS[g]["tr"] if g in GROUPS else "(no group)"
        print(f"=== {k}  -> group {label!r} ({g})  servings {len(rows[k])}")
        print(f"  ids: {dict(ids[k].most_common(6))}")
        print(f"  kcal: {dict(kcals[k].most_common())}")
        for lst, n in lists[k].most_common(4):
            print(f"  list x{n}: {'; '.join(lst) if lst else '(none)'}")
        r = rows[k]
        show = r if len(r) <= args.max else r[: args.max // 2] + ["..."] + r[-args.max // 2:]
        for line in show:
            print("   " + line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
