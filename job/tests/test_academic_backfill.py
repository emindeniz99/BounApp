"""The backfill brings back the dates earlier runs dropped, from the data branch's history.

Before the job kept past dates, a date left academic.json the day after it
ended; the git history of the data branch is the only place it survives.
"""

import json
import os
import subprocess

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
    commit(tmp_path, doc(add_drop, registration, last_day), "2026-11-25T05:40:00+03:00")
    commit(tmp_path, doc(registration, {**last_day, "title": "Derslerin son gunu"}), "2026-11-28T05:40:00+03:00")
    commit(tmp_path, doc(last_day), "2026-12-06T23:50:00+03:00")
    return tmp_path


def test_dropped_dates_come_back_with_the_days_the_history_shows(data, capsys):
    academic_backfill.main(data)
    events = json.loads((data / "academic.json").read_text(encoding="utf-8"))["events"]
    assert [(e["title"], e["first_seen"], e["last_seen"]) for e in events] == [
        ("Ders ekleme/bırakma", "2026-11-25", "2026-11-25"),
        ("Kayıt", "2026-11-25", "2026-11-28"),
        # The current wording wins; first_seen is the first version that held it.
        ("Derslerin son günü", "2026-11-25", "2026-12-06"),
    ]
    feed = (data / "academic.ics").read_text(encoding="utf-8")
    assert all(f"UID:akademik-{id}@boun.app" in feed for id in ("12990", "12995", "13101"))
    assert "1 entries before, 3 after, 2 brought back" in capsys.readouterr().out


def test_a_second_run_changes_nothing_and_no_other_file_is_written(data):
    academic_backfill.main(data)
    first = {p: p.read_bytes() for p in data.rglob("*") if p.is_file() and ".git" not in p.parts}
    academic_backfill.main(data)
    assert {p: p.read_bytes() for p in first} == first
    changed = subprocess.run(["git", "-C", data, "status", "--porcelain"], capture_output=True, text=True, check=True).stdout
    assert sorted(line[3:] for line in changed.splitlines()) == ["academic.ics", "academic.json"]


def test_a_shallow_checkout_is_refused_rather_than_missing_the_history(data, tmp_path_factory):
    shallow = tmp_path_factory.mktemp("shallow")
    subprocess.run(["git", "clone", "-q", "--depth=1", f"file://{data}", shallow], check=True)
    with pytest.raises(SystemExit, match="shallow clone"):
        academic_backfill.main(shallow)
