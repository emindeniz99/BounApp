"""The evidence table of the note: for each merge in decisions.json, every
group it joins with its servings, years, kcal and menus, whether any two of
them were ever served on the same day, and the reason the groups file keeps.

    PYTHONPATH=. python docs/research/2026-12-09-dish-group-audit/table.py --data <data-branch checkout>

Run it before apply.py: it reads the groups as they were.
"""

import argparse
import importlib.util
import itertools
import json
from collections import defaultdict
from pathlib import Path

from job.names import GROUPS, KEYS, spelling_key

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("audit", HERE / "audit.py")
audit = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(audit)

MENU = {"standard": "std", "vegetarian": "veg", "vegan": "vegan", "package": "takeaway"}


def cell(tr, s):
    years = s["first"][:4] if s["first"][:4] == s["last"][:4] else f"{s['first'][:4]}-{s['last'][:4]}"
    menus = defaultdict(int)
    for slot, n in s["slots"].items():
        menus[MENU.get(slot.split("/")[1], slot)] += n
    where = ", ".join(f"{m} {n}" for m, n in sorted(menus.items(), key=lambda x: -x[1]))
    kcal = f", {s['kcal']} kcal" if s["kcal"] else ""
    return f"{tr} ({s['served']}, {years}{kcal}; {where})"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, type=Path)
    args = ap.parse_args(argv)
    dec = json.loads((HERE / "decisions.json").read_text(encoding="utf-8"))
    by_tr = defaultdict(audit.Stat)
    for date, day in audit.load_days(args.data).items():
        for meal, menus in day.get("meals", {}).items():
            for menu, ids in menus.items():
                for i in ids:
                    dish = day["dishes"][i]
                    g = KEYS.get(spelling_key(dish["name"]))
                    if g:
                        by_tr[GROUPS[g]["tr"]].add(date, meal, menu, dish)
    print("| keep | joins | same day | why |")
    print("|---|---|---|---|")
    for m in dec["merges"]:
        trs = [m["keep"], *m["join"]]
        same = max(audit.together(by_tr[a], by_tr[b])["same_day"] for a, b in itertools.combinations(trs, 2))
        joins = "; ".join(cell(t, by_tr[t].summary()) for t in m["join"])
        print(f"| {cell(m['keep'], by_tr[m['keep']].summary())} | {joins} | {same} | {m['why']} |")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
