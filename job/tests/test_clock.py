"""Files made at deploy time follow from the data alone, never from the clock.

GitHub Actions may not run for days: the site must stay right for as long as
the published data covers, like the app, which picks today on the phone from
dated data. So each generator the deploy runs (job/feeds.py, job/bundle.py,
job/openapi.py) must write the same bytes whether it runs on the last day of
the data or weeks later. A file that names "today" or filters by the build's
date fails here.
"""

import datetime
import shutil
import sys
import types

import pytest

from job import bundle, feeds, openapi
from job.files import Store
from job.tests.test_feeds import ACADEMIC, ANNOUNCEMENTS, CATALOG, EVENTS, FILMS, cinema_month, menu_day

ISTANBUL = feeds.ISTANBUL
LAST_DAY = datetime.datetime(2026, 12, 31, 12, 0, tzinfo=ISTANBUL)


def frozen(moment):
    """A stand-in for the datetime module whose now() and today() say moment."""

    class FrozenDatetime(datetime.datetime):
        @classmethod
        def now(cls, tz=None):
            return moment.astimezone(tz) if tz else moment.astimezone(ISTANBUL).replace(tzinfo=None)

        @classmethod
        def today(cls):
            return cls.now()

    class FrozenDate(datetime.date):
        @classmethod
        def today(cls):
            return moment.astimezone(ISTANBUL).date()

    return types.SimpleNamespace(**{**vars(datetime), "datetime": FrozenDatetime, "date": FrozenDate})


def published(root):
    store = Store(root)
    for d in [menu_day(f"2026-11-{n:02d}") for n in range(2, 31)] + [menu_day(f"2026-12-{n:02d}") for n in range(1, 32)]:
        store.write(f"days/2026/{d['date']}.json", d, "day.schema.json")
    store.write("dishes.json", CATALOG, "dishes.schema.json")
    store.write("events.json", EVENTS, "events.schema.json")
    store.write("announcements.json", ANNOUNCEMENTS, "announcements.schema.json")
    store.write("cinema/2026-12.json", cinema_month("2026-12", ("2026-12-02", "19:00", "KEFARET / ATONEMENT")), "cinema.schema.json")
    store.write("films.json", {"films": FILMS}, "films.schema.json")
    store.write("academic.json", ACADEMIC, "academic.schema.json")


def deploy(monkeypatch, root, moment):
    """Run every deploy-time generator over a copy of the data with the clock at moment; {path: bytes}."""
    clock = frozen(moment)
    for module in list(sys.modules.values()):
        if module and module.__name__.startswith("job.") and getattr(module, "datetime", None) is datetime:
            monkeypatch.setattr(module, "datetime", clock)
    try:
        feeds.main(root)
        bundle.main(root)
        openapi.main(root)
    finally:
        monkeypatch.undo()
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in sorted(root.rglob("*")) if p.is_file()}


@pytest.mark.parametrize("later", [5, 40], ids=["5 days later", "40 days later"])
def test_a_deploy_days_after_the_data_writes_the_same_files(monkeypatch, tmp_path, later):
    published(tmp_path / "data")
    shutil.copytree(tmp_path / "data", tmp_path / "on_time")
    shutil.copytree(tmp_path / "data", tmp_path / "late")
    on_time = deploy(monkeypatch, tmp_path / "on_time", LAST_DAY)
    late = deploy(monkeypatch, tmp_path / "late", LAST_DAY + datetime.timedelta(days=later))
    assert {"menu.rss", "events.rss", "announcements.rss", "films.rss", "sinebu.ics", "events.ics", "all.json", "screenings.json", "dishes/2026/2026-12-08.json", "openapi.json", "csv/2026.csv",
            "academic-all.ics", "academic/index.json", "academic/2026-2027.json"} <= set(on_time)
    assert "today.txt" not in on_time
    assert [name for name in on_time if on_time[name] != late.get(name)] == []


def test_the_frozen_clock_would_catch_a_file_that_reads_it(monkeypatch):
    # Without this, a stand-in that froze nothing would let every file pass.
    monkeypatch.setattr(feeds, "datetime", frozen(LAST_DAY + datetime.timedelta(days=40)))
    assert feeds.datetime.datetime.now(datetime.UTC).date() == datetime.date(2027, 2, 9)
    assert feeds.datetime.date.today() == datetime.date(2027, 2, 9)
