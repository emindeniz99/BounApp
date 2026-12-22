"""The day's Telegram post and web push, made ready for the notify Worker.

python -m job.notify <dir> <out>, where <dir> holds the published data
(days/, dishes.json). It writes <out>/YYYY-MM-DD.json for every day whose
lunch or dinner has a menu. The site deploy runs it over /api/v2 and serves
the files at https://boun.app/notify/YYYY-MM-DD.json, outside the /api/v2
contract: they exist for the Worker, not for readers of the API.

The Cloudflare Worker in notify/ sends them at 11:15 and 16:45 Istanbul
time. GitHub starts scheduled runs when it can, hours late on 2026-12-08,
and a Cloudflare cron fires on time. The words stay here, made by the same
functions as a manual telegram.yml or push.yml run, so the Worker only sends
and has no copy of the formatting:

    {"date": "2026-12-09",
     "slots": {"lunch,dinner": {"telegram": "<telegram.message()>",
                                "onesignal": {<push.menu_payloads() body>}},
               "dinner": {...}}}

"lunch,dinner" is the 11:15 slot and "dinner" the 16:45 one. A slot whose
meals have no menu is left out, and a day with neither has no file, so the
Worker sends nothing, as the old poster did. index.json tells it such a day
from files the deploy failed to make: {"first", "last", "no_menu"}, the first
and last date with a file and the dates between them without a menu. The OneSignal body carries
push.py's idempotency key, made from the date and meals, so a manual push.yml
run on the same day does not send again. A file is written for every day the
data has, the coming weeks included: a late data run does not matter, as the
cafeteria publishes the month ahead.

Standard library only: the deploy job installs nothing.
"""

import datetime
import json
import sys
from pathlib import Path

from job import push, telegram

SLOTS = ("lunch,dinner", "dinner")


def document(day, date, catalog=None):
    """The file for one day, or None when no slot has a menu."""
    slots = {}
    for slot in SLOTS:
        meals = slot.split(",")
        text = telegram.message(day, meals, catalog)
        if not text:
            continue
        slots[slot] = {"telegram": text}
        if bodies := push.menu_payloads(day, meals, date, push.SEGMENT, catalog):
            slots[slot]["onesignal"] = bodies[0]
    return {"date": date, "slots": slots} if slots else None


def main(root, out):
    root, out = Path(root), Path(out)
    catalog = telegram.catalog_of(root)
    out.mkdir(parents=True, exist_ok=True)
    written = []
    for path in sorted(root.glob("days/*/*-*-*.json")):
        doc = document(json.loads(path.read_text(encoding="utf-8")), path.stem, catalog)
        if doc:
            text = json.dumps(doc, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
            (out / f"{path.stem}.json").write_text(text, encoding="utf-8")
            written.append(path.stem)
    if written:  # last, so a run that stops halfway leaves no index
        first, last = map(datetime.date.fromisoformat, (written[0], written[-1]))
        between = [(first + datetime.timedelta(days=n)).isoformat() for n in range((last - first).days)]
        index = {"first": written[0], "last": written[-1], "no_menu": sorted(set(between) - set(written))}
        (out / "index.json").write_text(json.dumps(index, indent=1) + "\n", encoding="utf-8")
    print(f"notify: {len(written)} days")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
