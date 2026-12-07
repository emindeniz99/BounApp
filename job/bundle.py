"""all.json: every menu and screening in one compact file, for search and statistics.

python -m job.bundle <dir>, where <dir> holds the published data (days/,
cinema/, dishes.json). It writes <dir>/all.json. The site deploy runs it, so
the file exists only in the published site: it repeats the data branch's
files, and committing it there would store each run's copy in git again.

Day files keep the id each dish had that day; all.json gives every dish its
current id (dishes.json "aliases"), so counting one id counts all its days,
and carries dishes.json "keys", so the app can join spellings of a dish with
either file.
Standard library only: the deploy job installs nothing.
"""

import json
import sys
from pathlib import Path

# What a search or a statistic needs of a dish; ingredients and links stay in dishes.json.
DISH_FIELDS = ("name", "display_name", "name_en", "category", "kcal", "first_served", "last_served", "times_served")


def build(days, catalog, months):
    """The all.json document from {date: day}, dishes.json and the cinema month files."""
    current = catalog.get("aliases", {})
    return {
        "dishes": {i: {k: d[k] for k in DISH_FIELDS if k in d} for i, d in catalog["dishes"].items()},
        "keys": catalog.get("keys", {}),
        "days": {
            date: {
                meal: {variant: [current.get(i, i) for i in ids] for variant, ids in variants.items()}
                for meal, variants in day["meals"].items()
            }
            for date, day in sorted(days.items())
        },
        "screenings": sorted(
            (s for month in months for s in month["screenings"]),
            key=lambda s: (s["date"], s.get("time", ""), s["title"]),
        ),
    }


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def main(root):
    root = Path(root)
    days = {p.stem: read(p) for p in sorted(root.glob("days/*/*-*-*.json"))}
    months = [read(p) for p in sorted(root.glob("cinema/*.json"))]
    doc = build(days, read(root / "dishes.json"), months)
    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    (root / "all.json").write_text(text + "\n", encoding="utf-8")
    print(f"all.json: {len(doc['days'])} days, {len(doc['dishes'])} dishes, "
          f"{len(doc['screenings'])} screenings, {len(text) // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
