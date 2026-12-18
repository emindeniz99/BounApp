"""Write the audit's sure decisions into job/dish_groups.json and make
app/public/photos/photos.json follow them.

decisions.json beside this file holds the decisions (see its "about"). The
photos: every entry takes its group's Turkish and English name again, and an
entry decisions.json "photos" "drop" names is removed, with its file and its
thumbnail unless another entry still uses them. A merge that leaves a group
more photos than its groups had before is printed, so the person applying
picks which to drop.

Run from the repository root:

    PYTHONPATH=. python docs/research/2026-12-09-dish-group-audit/apply.py [--check]

--check prints what would change and writes nothing.
"""

import argparse
import json
from collections import defaultdict
from pathlib import Path

from job.names import spelling_key

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
GROUPS_FILE = ROOT / "job" / "dish_groups.json"
PHOTOS_FILE = ROOT / "app" / "public" / "photos" / "photos.json"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, doc):
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def join_why(*parts):
    out = []
    for p in parts:
        if p and p not in out:
            out.append(p)
    return " ".join(out)


def same_pair(entry, pair):
    return {spelling_key(n) for n in entry["names"]} == {spelling_key(n) for n in pair}


def apply_groups(doc, dec):
    groups = doc["groups"]
    by_tr = {g["tr"]: g for g in groups}
    gone = set()
    for m in dec["merges"]:
        keep = by_tr[m["keep"]]
        joined = [by_tr[t] for t in m["join"]]
        for g in joined:
            keep["names"] += g["names"]
            gone.add(id(g))
        keep["why"] = join_why(keep.get("why"), m["why"], *(g.get("why") for g in joined))
        for pair in m.get("drop_apart", []):
            hit = [a for a in doc["apart"] if same_pair(a, pair)]
            assert len(hit) == 1, pair
            doc["apart"].remove(hit[0])
    doc["groups"] = [g for g in groups if id(g) not in gone]
    for mv in dec.get("moves", []):
        src, dst = by_tr[mv["from"]], by_tr[mv["to"]]
        key = spelling_key(mv["name"])
        (name,) = [n for n in src["names"] if spelling_key(n) == key]
        src["names"].remove(name)
        dst["names"].append(name)
        dst["why"] = join_why(dst.get("why"), mv["why"])
        if len(src["names"]) == 1:
            src.pop("why", None)  # it explained the merge the move undid
    doc["apart"] += dec.get("add_apart", [])
    old, new = dec["about_replace"]
    assert doc["about"].count(old) == 1
    doc["about"] = doc["about"].replace(old, new)

    # The file's own rules, checked here so a bad decision stops before it is written.
    group_of = {}
    for g in doc["groups"]:
        for n in g["names"]:
            k = spelling_key(n)
            assert k not in group_of, f"{n} is in two groups"
            group_of[k] = g["tr"]
    for a in doc["apart"]:
        x, y = (group_of[spelling_key(n)] for n in a["names"])
        assert x != y, f"apart pair {a['names']} is now one group: {x}"
    return group_of


def apply_photos(photos, groups_before, group_of, by_tr, drop):
    """Rename every photo to its group, drop the chosen entries, and return
    the files no entry uses any more and the groups left with more photos
    than before."""
    def counts(of):
        c = defaultdict(int)
        for key in photos["photos"]:
            c[of(key)] += 1
        return c

    before = counts(lambda key: groups_before[spelling_key(key)])
    for key in drop:
        del photos["photos"][key]
    for key, p in photos["photos"].items():
        g = by_tr[group_of[spelling_key(key)]]
        p["name"], p["name_en"] = g["tr"], g["en"]
    used = {p["file"] for p in photos["photos"].values()}
    after = counts(lambda key: group_of[spelling_key(key)])
    more = {tr: n for tr, n in after.items() if n > 1 and n > before.get(tr, 0)}
    return used, more


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args(argv)
    dec = read(HERE / "decisions.json")
    doc = read(GROUPS_FILE)
    groups_before = {spelling_key(n): g["tr"] for g in doc["groups"] for n in g["names"]}
    n_before = len(doc["groups"])
    group_of = apply_groups(doc, dec)
    by_tr = {g["tr"]: g for g in doc["groups"]}

    photos = read(PHOTOS_FILE)
    files_before = {p["file"] for p in photos["photos"].values()}
    drop = dec.get("photos", {}).get("drop", [])
    used, more = apply_photos(photos, groups_before, group_of, by_tr, drop)
    unused = sorted(files_before - used)

    print(f"groups {n_before} -> {len(doc['groups'])}, merges {len(dec['merges'])}, moves {len(dec.get('moves', []))}")
    print(f"photo entries dropped {len(drop)}, files no longer used {unused}")
    for tr, n in sorted(more.items()):
        print(f"  {tr}: {n} photos after the merges")
    if args.check:
        return 0
    write(GROUPS_FILE, doc)
    write(PHOTOS_FILE, photos)
    for f in unused:
        for path in (PHOTOS_FILE.parent / f, PHOTOS_FILE.parent / "thumb" / f):
            path.unlink(missing_ok=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
