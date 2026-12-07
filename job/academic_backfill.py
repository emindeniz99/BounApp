"""Bring back the academic dates that earlier runs dropped from academic.json.

python -m job.academic_backfill <data dir>

Until the job began to keep past dates, each run wrote only the entries that
end today or later, so a date left academic.json the day after it ended. The
data branch's history still has every version. This reads them oldest first,
each as what the source listed on the Istanbul day it was committed (the
workflow commits right after its run), and merges them and the current file
with academic.merge: an entry that had left comes back with its last
wording, first_seen moves back to the first version that held an entry, and
an entry of the current file keeps its current wording.

<data dir> must be a checkout of the data branch with its full history (not
the workflow's --depth=1 fetch). Only academic.json and academic.ics are
written, and running it again changes nothing.
"""

import datetime
import json
import subprocess
import sys

from job import academic
from job.files import Store

TURKEY = datetime.timezone(datetime.timedelta(hours=3))  # as job/run.py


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


def backfill(root):
    """Merge every committed academic.json into the current one; returns (before, after) as event lists."""
    store = Store(root)
    current = store.read("academic.json")
    found = versions(root)
    if current is None or not found:
        raise SystemExit(f"{root} has no committed academic.json")
    events = []
    for day, doc in found:
        events = academic.merge(events, academic.seen(doc["events"], day))
    # The file as it is now wins; a file not yet committed counts as seen on the last commit's day.
    events = academic.merge(events, academic.seen(current["events"], found[-1][0]))
    doc = {**current, "events": events}
    store.write("academic.json", doc, "academic.schema.json")
    store.write_bytes("academic.ics", academic.ics(events).encode("utf-8"))
    return current["events"], events


def main(root):
    before, after = backfill(root)
    had = {academic.uid(e) for e in before}
    back = [e for e in after if academic.uid(e) not in had]
    print(f"academic.json: {len(before)} entries before, {len(after)} after, {len(back)} brought back")
    for e in back:
        print(f"  {e['start']}..{e['end']} last seen {e['last_seen']}: {e['title']}")


if __name__ == "__main__":
    main(sys.argv[1])
