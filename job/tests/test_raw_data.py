"""The raw data is the record, and display names never reach it.

The day files (days/YYYY/*.json) and cinema files (cinema/*.json) hold years
of what the university served and showed, written as it wrote them: a menu
name stays "Zy.Barbunya" there. The dish groups' display names
("Zeytinyağlı Barbunya", job/dish_groups.json) are a presentation layer for
the app, the posts, the push messages, the feeds and the CSV files. These
tests run the data job and every step that reads its files (the deploy's
all.json, feeds and CSV, the Telegram and push dry runs) over the fake site
and check that the raw files come out byte for byte as they did before
display names reached any output, and that changing every display name
changes none of them.
"""

import hashlib
import json

import pytest

from job import bundle, feeds, menu, names, push, run, telegram
from job.files import dump
from job.tests.fakes import FIXTURES, NOW, Site

# sha256 of every day and cinema file a run over the fake site leaves behind,
# recorded on master a99bdaa, before any output used display names. A change
# here changes published history: it needs the owner's decision, not a
# refreshed digest.
DIGESTS = json.loads((FIXTURES / "raw_files_digests.json").read_text(encoding="utf-8"))

# Written by other tools, in other layouts: not even the formatting may change.
ARCHIVE_DAY = (
    b'{"date":"2026-10-25","origin":"archive:YemekOcak","meals":{"lunch":{"standard":["name:zy-barbunya"]}},'
    b'"dishes":{"name:zy-barbunya":{"name":"Zy.Barbunya","category":"main"}}}'
)
ARCHIVE_CINEMA = (
    b'{"month": "2019-03", "screenings": [{"date": "2019-03-05", "title": "GE\xc3\x87M\xc4\xb0\xc5\x9e"}]}'
)
PAST_DAY = {
    "date": "2026-11-20",
    "origin": "yemekhane",
    "meals": {"lunch": {"standard": ["420", "401"]}},
    "dishes": {
        "420": {"name": "Mücver", "category": "main", "kcal": 230},
        "401": {"name": "Zy. Taze Fasulye", "category": "side", "kcal": 999},
    },
}


@pytest.fixture(autouse=True)
def quiet(monkeypatch):
    monkeypatch.setattr(menu, "MAX_PAGES", 1000)
    for key in ("TMDB_TOKEN", "TELEGRAM_BOT_TOKEN", "ONESIGNAL_REST_API_KEY"):
        monkeypatch.delenv(key, raising=False)


def raw(data):
    return {str(p.relative_to(data)): p.read_bytes()
            for pattern in ("days/*/*.json", "cinema/*.json") for p in sorted(data.glob(pattern))}


def everything(data):
    """Seed the raw files, run the data job, then every step that reads its files."""
    (data / "days/2026").mkdir(parents=True)
    (data / "cinema").mkdir()
    (data / "days/2026/2026-10-25.json").write_bytes(ARCHIVE_DAY)
    (data / "days/2026/2026-11-20.json").write_text(dump(PAST_DAY), encoding="utf-8")
    (data / "cinema/2019-03.json").write_bytes(ARCHIVE_CINEMA)
    seeded = raw(data)
    status = run.run(data, get=Site(), now=NOW, sleep=lambda s: None)
    assert all(s["ok"] for s in status["sources"].values()), status
    assert bundle.main(data) == 0
    assert feeds.main(data) == 0
    for date in ("2026-12-07", "2026-12-08"):
        telegram.main(["--data", str(data), "--date", date])  # no token: prints, posts nothing
        assert push.main(["--data", str(data), "--date", date]) == 0
        assert push.main(["--data", str(data), "--date", date, "--favorites"]) == 0
    return seeded


def test_day_and_cinema_files_are_byte_for_byte_what_they_were_before_display_names(tmp_path):
    seeded = everything(tmp_path)
    after = raw(tmp_path)
    for rel, data in seeded.items():
        assert after[rel] == data, f"{rel} was rewritten"
    assert {rel: hashlib.sha256(data).hexdigest() for rel, data in after.items()} == DIGESTS


def test_changing_every_display_name_changes_no_raw_file(tmp_path, monkeypatch):
    everything(tmp_path / "a")
    for group in names.GROUPS.values():
        monkeypatch.setitem(group, "tr", "Başka " + group["tr"])
        monkeypatch.setitem(group, "en", "Other " + group["en"])
    everything(tmp_path / "b")
    assert raw(tmp_path / "b") == raw(tmp_path / "a")
    # The new names did reach what people read, so the test above compared something.
    assert "Başka Zeytinyağlı Taze Fasulye" in (tmp_path / "b/csv/2026.csv").read_text(encoding="utf-8-sig")
    assert "Başka " in (tmp_path / "b/menu.rss").read_text(encoding="utf-8")
