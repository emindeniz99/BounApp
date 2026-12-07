"""Add SineBU months from a program file the Wayback Machine saved.

python -m job.wayback_import <data dir> <xlsx file> <wayback url>

SineBU's own site keeps no past programs, and boun.app's Firestore has no
screenings from 2023-07 to 2026-10. The Wayback Machine saved one program
file from that gap (July 2024). This reads it with the job's own parser and
writes a month file for each month it covers, with origin archive:wayback
and the Wayback URL as source. A month that already has a file is left as
it is: an import only fills gaps.
"""

import datetime
import sys
from collections import defaultdict
from pathlib import Path

from job import cinema
from job.files import Store


def month_docs(data, url, captured):
    """{"YYYY-MM": cinema document} for the months the file lists."""
    months = defaultdict(list)
    for d, shows in sorted(cinema.parse(data, captured).items()):
        months[d.strftime("%Y-%m")].extend(cinema.screenings(d, shows))
    return {
        month: {"month": month, "origin": "archive:wayback", "source": url, "screenings": rows}
        for month, rows in months.items()
        if rows
    }


def main(root, xlsx, url):
    store = Store(root)
    # The capture time in the URL (/web/20240719040251id_/...) stands in for
    # "today" when a date in the sheet has no year.
    stamp = url.split("/web/")[1][:8]
    captured = datetime.date(int(stamp[:4]), int(stamp[4:6]), int(stamp[6:]))
    for month, doc in month_docs(Path(xlsx).read_bytes(), url, captured).items():
        rel = f"cinema/{month}.json"
        if store.read(rel) is not None:
            print(f"{rel}: exists, left as it is")
            continue
        store.write(rel, doc, "cinema.schema.json")
        print(f"{rel}: {len(doc['screenings'])} screenings")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:4]))
