"""all.json: every menu and screening in one compact file, for search and
statistics; screenings.json, its screenings alone; and
dishes/<year>/<date>.json, the part of dishes.json one day needs.

python -m job.bundle <dir>, where <dir> holds the published data (days/,
cinema/, dishes.json). It writes them all under <dir>. The site deploy runs it, so
they exist only in the published site: they repeat the data branch's files,
and committing them there would store each run's copy in git again.

A day's menu shows its dishes by their display names, which only the catalog
has. dishes.json is 67 kB compressed and a day's part of it under 3 kB, so the
app shows a day without waiting for every dish since 2019. In the same way
SineBU's archive needs 10 kB of all.json's 137.

Day files keep the id each dish had that day; all.json gives every dish its
current id (dishes.json "aliases"), so counting one id counts all its days,
and carries dishes.json "keys", so the app can join spellings of a dish with
either file.
Standard library only: the deploy job installs nothing.
"""

import json
import sys
from pathlib import Path

from job.names import dish_key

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


def day_dishes(day, catalog):
    """dishes.json for the dishes of one day, in its shape: their entries, the
    aliases of the ids the day uses, and every spelling of their dish groups,
    so that a favorite saved under another spelling still matches."""
    aliases, keys = catalog.get("aliases", {}), catalog.get("keys", {})
    current = {aliases.get(i, i) for i in day["dishes"]}
    groups = {dish_key(d["name"], keys) for d in day["dishes"].values()}
    return {
        "dishes": {i: d for i, d in catalog["dishes"].items() if i in current},
        "aliases": {i: aliases[i] for i in day["dishes"] if i in aliases},
        "keys": {spelling: group for spelling, group in keys.items() if group in groups},
    }


def compact(doc):
    return json.dumps(doc, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def main(root):
    root = Path(root)
    days = {p.stem: read(p) for p in sorted(root.glob("days/*/*-*-*.json"))}
    months = [read(p) for p in sorted(root.glob("cinema/*.json"))]
    catalog = read(root / "dishes.json")
    doc = build(days, catalog, months)
    text = compact(doc)
    (root / "all.json").write_text(text + "\n", encoding="utf-8")
    (root / "screenings.json").write_text(compact({"screenings": doc["screenings"]}) + "\n", encoding="utf-8")
    for date, day in days.items():
        path = root / "dishes" / date[:4] / f"{date}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(compact(day_dishes(day, catalog)) + "\n", encoding="utf-8")
    print(f"all.json: {len(doc['days'])} days, {len(doc['dishes'])} dishes, "
          f"{len(doc['screenings'])} screenings, {len(text) // 1024} KB; screenings.json; dishes/: {len(days)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
