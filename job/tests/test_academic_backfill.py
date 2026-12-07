"""The backfill brings back the dates academic.json lost or never had.

Before the job kept past dates, a date left academic.json the day after it
ended; the data branch's history still has it. The calendar itself still
answers for years before the job started, and the owner wants those years
collected while it does.
"""

import datetime
import json
import os
import subprocess
import urllib.parse

import pytest

from job import academic, academic_backfill
from job.files import dump

URL = "https://akademiktakvim.bogazici.edu.tr/tr/events/akademik/x/"


def ev(id, title, start, end=None):
    return {"title": title, "start": start, "end": end or start, "url": URL + id}


def doc(*events):
    return {"source": academic.CALENDAR, "events": list(events)}


def commit(root, data, when):
    """Commit academic.json (and a menu file that must not change) at when, Istanbul time."""
    (root / "academic.json").write_text(dump(data), encoding="utf-8")
    env = {**os.environ, "GIT_AUTHOR_DATE": when, "GIT_COMMITTER_DATE": when}
    subprocess.run(["git", "-C", root, "add", "-A"], check=True)
    subprocess.run(["git", "-C", root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", when], check=True, env=env)


@pytest.fixture
def data(tmp_path):
    """A data branch with three runs before past dates were kept: add-drop
    and registration ended and left the file; the last day of classes was
    reworded on the way."""
    subprocess.run(["git", "init", "-q", tmp_path], check=True)
    (tmp_path / "days").mkdir()
    (tmp_path / "days" / "menu.json").write_text("{}\n", encoding="utf-8")
    add_drop = ev("12990", "Ders ekleme/bırakma", "2026-11-23", "2026-11-27")
    registration = ev("12995", "Kayıt", "2026-12-01", "2026-12-05")
    last_day = ev("13101", "Derslerin son günü", "2026-12-11")
    meeting = ev("13050", "Danışman görüşme günü", "2026-12-15")  # removed by the university on 2026-11-28
    commit(tmp_path, doc(add_drop, registration, last_day, meeting), "2026-11-25T05:40:00+03:00")
    commit(tmp_path, doc(registration, {**last_day, "title": "Derslerin son gunu"}), "2026-11-28T05:40:00+03:00")
    commit(tmp_path, doc(last_day), "2026-12-06T23:50:00+03:00")
    return tmp_path


def test_dropped_dates_come_back_with_the_days_the_history_shows(data, capsys):
    academic_backfill.main([str(data)])
    events = json.loads((data / "academic.json").read_text(encoding="utf-8"))["events"]
    assert [(e["title"], e["first_seen"], e.get("gone_since")) for e in events] == [
        # Add-drop and registration ended, so they left the file; nothing says they were removed.
        ("Ders ekleme/bırakma", "2026-11-25", None),
        ("Kayıt", "2026-11-25", None),
        # The current wording wins; first_seen is the first version that held it.
        ("Derslerin son günü", "2026-11-25", None),
        # Missing from 2026-11-28 though it had not ended: the university removed it.
        ("Danışman görüşme günü", "2026-11-25", "2026-11-28"),
    ]
    feed = (data / "academic.ics").read_text(encoding="utf-8")
    assert all(f"UID:akademik-{id}@boun.app" in feed for id in ("12990", "12995", "13101", "13050"))
    assert "1 entries before, 4 after, 3 brought back" in capsys.readouterr().out


def test_a_second_run_changes_nothing_and_no_other_file_is_written(data):
    academic_backfill.main([str(data)])
    first = {p: p.read_bytes() for p in data.rglob("*") if p.is_file() and ".git" not in p.parts}
    academic_backfill.main([str(data)])
    assert {p: p.read_bytes() for p in first} == first
    changed = subprocess.run(["git", "-C", data, "status", "--porcelain"], capture_output=True, text=True, check=True).stdout
    assert sorted(line[3:] for line in changed.splitlines()) == ["academic.ics", "academic.json"]


def test_a_shallow_checkout_is_refused_rather_than_missing_the_history(data, tmp_path_factory):
    shallow = tmp_path_factory.mktemp("shallow")
    subprocess.run(["git", "clone", "-q", "--depth=1", f"file://{data}", shallow], check=True)
    with pytest.raises(SystemExit, match="shallow clone"):
        academic_backfill.main([str(shallow)])


def item(id, title, start, end=None):
    """An item as the calendar's JSON gives it."""
    return {"id": id, "adi": title, "start_date": f"{start} 03:00:00", "end_date": f"{end or start} 23:59:00", "link": URL + id}


class Calendar:
    """The calendar's JSON endpoint over a few items; records each range asked for."""

    def __init__(self, items):
        self.items, self.asked = items, []

    def __call__(self, url):
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
        self.asked.append((q["date"], q["last_date"]))
        overlap = [x for x in self.items if x["start_date"][:10] <= q["last_date"] and x["end_date"][:10] >= q["date"]]
        return json.dumps(overlap).encode()


# A date every 150 days from 2014-09-22, as the calendar never goes half a year without one.
EVERY = [item(str(1000 + i), f"Tarih {i}", (datetime.date(2014, 9, 22) + datetime.timedelta(days=150 * i)).isoformat()) for i in range(30)]
SOURCE = [
    *EVERY,
    item("999", "Mazeret Komisyonu Toplantısı", "2015-01-12"),  # office work, left out as in the job
    item("13101", "Derslerin son günü", "2026-12-11"),  # the job has it
]
TODAY = datetime.date(2026, 12, 20)


@pytest.fixture
def data_now(tmp_path):
    first = {**ev("13101", "Derslerin son gunu", "2026-12-11"), "first_seen": "2026-12-07"}
    (tmp_path / "academic.json").write_text(dump(doc(first)), encoding="utf-8")
    return tmp_path


def test_the_import_reaches_back_until_the_calendar_answers_nothing(data_now):
    calendar, waits = Calendar(SOURCE), []
    academic_backfill.backfill(data_now, source=True, get=calendar, today=TODAY, sleep=waits.append)
    events = json.loads((data_now / "academic.json").read_text(encoding="utf-8"))["events"]
    imported = [e for e in events if e.get("origin") == "import"]
    assert [e["title"] for e in imported] == [f"Tarih {i}" for i in range(30)]
    assert {e["first_seen"] for e in imported} == {"2026-12-20"}
    # The job's entry takes the source's wording, as in a daily run, and stays the job's.
    assert [(e["title"], e["first_seen"]) for e in events if "origin" not in e] == [("Derslerin son günü", "2026-12-07")]
    # Back from yesterday, one window a request with a pause after each, until two empty ranges in a row.
    assert calendar.asked[0] == ("2026-06-22", "2026-12-19")
    assert calendar.asked[-3][0] <= "2014-09-22" <= calendar.asked[-3][1]
    assert all(not json.loads(calendar(f"{academic.JSON_URL}?date={a}&last_date={b}")) for a, b in calendar.asked[-2:])
    assert len(waits) == len(calendar.asked) - 2


def test_a_second_import_changes_nothing(data_now):
    academic_backfill.backfill(data_now, source=True, get=Calendar(SOURCE), today=TODAY, sleep=lambda s: None)
    first = (data_now / "academic.json").read_bytes(), (data_now / "academic.ics").read_bytes()
    academic_backfill.backfill(data_now, source=True, get=Calendar(SOURCE), today=TODAY + datetime.timedelta(days=3), sleep=lambda s: None)
    assert ((data_now / "academic.json").read_bytes(), (data_now / "academic.ics").read_bytes()) == first


def test_imported_dates_are_counted_by_academic_year_from_september():
    assert academic_backfill.academic_year({"start": "2014-09-22"}) == 2014
    assert academic_backfill.academic_year({"start": "2015-08-31"}) == 2014


def test_the_import_waits_for_a_file_that_has_first_seen(data):
    # The import keeps a known entry's first_seen; a file from before it was recorded has none to keep.
    with pytest.raises(SystemExit, match="without first_seen"):
        academic_backfill.backfill(data, source=True, get=Calendar(SOURCE), today=TODAY, sleep=lambda s: None)
    academic_backfill.main([str(data)])  # the history backfill gives every entry one
    academic_backfill.backfill(data, source=True, get=Calendar(SOURCE), today=TODAY, sleep=lambda s: None)
