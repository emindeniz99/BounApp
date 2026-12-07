"""Bring back academic dates academic.json never had or lost.

python -m job.academic_backfill <data dir>
python -m job.academic_backfill --from-source <data dir>

Both write only academic.json and academic.ics, merge by the entry's id as
the job does, and change nothing when run again.

Without --from-source, it reads the data branch's history. Until the job
began to keep past dates, each run wrote only the entries that end that day
or later, so a date left academic.json the day after it ended. Each version
from those runs is replayed, oldest first, as what the source listed on the
Istanbul day it was committed (the workflow commits right after its run):
an entry that had left comes back with its last wording, first_seen moves
back to the first version that held it, and one that left before its end
gets gone_since. The current file keeps its wording. <data dir> must hold
the branch's full history (not the workflow's --depth=1 fetch).

With --from-source, it asks the calendar for its past ranges, the job's
WINDOW at a time, one request a second, going back from yesterday until two
ranges in a row are empty (in 2026-12 the calendar answered back to
2014-05-20). Office work is left out as in the job. An entry not in the file
yet is added with first_seen today and origin "import"; an entry already
there takes the source's wording, as in a daily run.
"""

import argparse
import collections
import datetime
import json
import subprocess
import time

from job import academic, net
from job.files import Store

TURKEY = datetime.timezone(datetime.timedelta(hours=3))  # as job/run.py
DAY = datetime.timedelta(days=1)


def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, check=True).stdout


def versions(root):
    """[(Istanbul day of the commit, academic.json then)] for each commit that wrote the file, oldest first."""
    if git(root, "rev-parse", "--is-shallow-repository").strip() != "false":
        raise SystemExit(f"{root} is a shallow clone; run git -C {root} fetch --unshallow first")
    out = []
    for line in git(root, "log", "--reverse", "--diff-filter=AM", "--format=%H %ct", "--", "academic.json").splitlines():
        sha, stamp = line.split()
        day = datetime.datetime.fromtimestamp(int(stamp), TURKEY).date()
        out.append((day, json.loads(git(root, "show", f"{sha}:academic.json"))))
    return out


def from_history(root, events):
    """events (the current file's) with the entries of the history's versions folded in."""
    found = versions(root)
    if not found:
        raise SystemExit(f"{root} has no committed academic.json")
    replayed = []
    for day, doc in found:
        if any("first_seen" in e for e in doc["events"]):
            continue  # written by the job that keeps past dates: every entry is in the current file
        replayed = academic.mark_gone(academic.merge(replayed, doc["events"], day), doc["events"], day)
    # A current file from before first_seen was recorded counts as seen on the last commit's day.
    current = {academic.uid(e): {"first_seen": found[-1][0].isoformat(), **e} for e in events}
    for e in replayed:
        key = academic.uid(e)
        current[key] = {**current[key], "first_seen": min(current[key]["first_seen"], e["first_seen"])} if key in current else e
    return sorted(current.values(), key=lambda e: (e["start"], e["end"], e["title"], e.get("url", "")))


def past_items(get, today, sleep):
    """Every item the calendar lists before today, the job's WINDOW at a time, newest range first."""
    items, empty, last = [], 0, today - DAY
    while empty < 2:
        first = last - academic.WINDOW
        answer = academic.fetch(get, first, last)
        print(f"{first}..{last}: {len(answer)} items", flush=True)
        items += answer
        empty = 0 if answer else empty + 1
        last = first - DAY
        sleep(1)
    return items


def from_source(events, get, today, sleep):
    return academic.merge(events, academic.for_students(past_items(get, today, sleep)), today, origin="import")


def academic_year(e):
    """2025 for a date starting from 2025-09-01 to 2026-08-31: the year runs from September."""
    year, month = int(e["start"][:4]), int(e["start"][5:7])
    return year if month >= 9 else year - 1


def backfill(root, source=False, get=net.get, today=None, sleep=time.sleep):
    """Write academic.json and academic.ics with the entries brought back; returns (before, after) as event lists."""
    store = Store(root)
    current = store.read("academic.json")
    if current is None:
        raise SystemExit(f"{root} has no academic.json")
    if source:
        if any("first_seen" not in e for e in current["events"]):
            raise SystemExit(f"{root}/academic.json has entries without first_seen; run the job or the history backfill first")
        today = today or datetime.datetime.now(TURKEY).date()
        events = from_source(current["events"], get, today, sleep)
    else:
        events = from_history(root, current["events"])
    store.write("academic.json", {**current, "events": events}, "academic.schema.json")
    store.write_bytes("academic.ics", academic.ics(events).encode("utf-8"))
    return current["events"], events


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--from-source", action="store_true", help="ask the calendar for its past ranges instead of reading git history")
    ap.add_argument("data", help="the data directory (a checkout of the data branch)")
    args = ap.parse_args(argv)
    before, after = backfill(args.data, args.from_source)
    had = {academic.uid(e) for e in before}
    back = [e for e in after if academic.uid(e) not in had]
    print(f"academic.json: {len(before)} entries before, {len(after)} after, {len(back)} brought back")
    for year, n in sorted(collections.Counter(map(academic_year, back)).items()):
        print(f"  {year}-{year + 1}: {n}")
    if back:
        print(f"  earliest: {min(e['start'] for e in back)}")


if __name__ == "__main__":
    main()
