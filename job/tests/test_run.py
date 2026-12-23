"""Whole runs against the fake site (fakes.py), today being 2026-12-07.

What the job promises the data branch: history never changes, archive files
are never touched, a broken source costs only its own files, a run with
nothing new changes nothing, and a quiet failure is impossible.
"""

import collections
import datetime
import json
import urllib.error

import pytest

from job import academic, announcements, events, films, iett, menu, net, run
from job.files import dump
from job.tests import fakes
from job.tests.fakes import NOW, Site, announcement_sitemap, fixture


@pytest.fixture(autouse=True)
def all_pages_in_one_run(monkeypatch):
    monkeypatch.setattr(menu, "MAX_PAGES", 1000)


@pytest.fixture(autouse=True)
def no_tmdb_token(monkeypatch):
    monkeypatch.delenv("TMDB_TOKEN", raising=False)  # a developer's token must not reach the fake site


def go(data, site=None):
    return run.run(data, get=site or Site(), now=NOW, sleep=lambda s: None)


def files(data):
    return {str(p.relative_to(data)): p.read_bytes() for p in sorted(data.rglob("*")) if p.is_file()}


def read(data, rel):
    return json.loads((data / rel).read_text(encoding="utf-8"))


def put(data, rel, doc):
    (data / rel).parent.mkdir(parents=True, exist_ok=True)
    (data / rel).write_text(dump(doc), encoding="utf-8")


def test_first_run_writes_every_file_from_the_feeds_first_day(tmp_path):
    status = go(tmp_path)
    assert all(s["ok"] for s in status["sources"].values()), status
    written = files(tmp_path)
    assert "days/2026/2026-10-26.json" in written
    assert "days/2026/2026-10-25.json" not in written  # the archive's last day
    assert {"cinema/2026-11.json", "cinema/2026-12.json", "academic.json", "academic.ics"} <= written.keys()
    assert {"dishes.json", "status.json", "announcements.json", "events.json"} <= written.keys()
    assert read(tmp_path, "days/2026/2026-12-08.json")["dishes"]["420"]["kcal"] == 230


def test_a_run_with_nothing_new_changes_no_byte_and_fetches_no_dish_page(tmp_path):
    go(tmp_path)
    first = files(tmp_path)
    site = Site()
    go(tmp_path, site)
    second = files(tmp_path)
    assert site.dish_pages() == []
    assert [u for u in site.calls if "/tr/announcements/" in u] == []  # known announcements are not read again
    # Only the status moves: the first run read 318 dish pages, this one none.
    assert {rel for rel in first if first[rel] != second[rel]} == {"status.json"}
    go(tmp_path)
    assert files(tmp_path) == second  # status.json included: nothing to commit


def test_two_runs_from_scratch_write_identical_bytes(tmp_path):
    go(tmp_path / "a")
    go(tmp_path / "b")
    assert files(tmp_path / "a") == files(tmp_path / "b")


def test_past_day_is_frozen_and_only_gains_missing_kcal_and_ingredients(tmp_path):
    # The university changed 11-20's menu after the day; the file keeps what was served.
    past = {
        "date": "2026-11-20",
        "origin": "yemekhane",
        "meals": {"lunch": {"standard": ["420", "401"]}},
        "dishes": {
            "420": {"name": "Mücver", "category": "main"},
            "401": {"name": "Kol Böreği", "category": "side", "kcal": 999},
        },
    }
    put(tmp_path, "days/2026/2026-11-20.json", past)
    go(tmp_path)
    after = read(tmp_path, "days/2026/2026-11-20.json")
    assert after["meals"] == past["meals"]
    assert after["dishes"]["420"]["kcal"] == 230  # gained from the dish page
    assert "Yoğurt" in after["dishes"]["420"]["ingredients"]
    assert after["dishes"]["401"]["kcal"] == 999  # an existing value never changes


@pytest.mark.parametrize("kind", ["", "2"])  # the saved feeds have no breakfast from today on
def test_a_feed_that_turns_empty_does_not_take_its_meals_off_the_days_ahead(tmp_path, kind):
    # The menu feed answering [] while breakfast still answered left the days
    # ahead with breakfast alone and the run green: no lunch in the app, no
    # Telegram post, no push.
    go(tmp_path)
    before = {rel: b for rel, b in files(tmp_path).items() if rel.startswith("days/")}
    status = go(tmp_path, Site(feeds={**fakes.FEEDS, ("2026-12", kind): []}))
    assert {rel: b for rel, b in files(tmp_path).items() if rel.startswith("days/")} == before
    assert "is empty, but had days ahead" in status["sources"]["menu"]["error"]


def test_a_feed_that_was_never_there_is_not_an_error(tmp_path):
    # Breakfast and packages come about a week ahead, the menu a month: most
    # of a month's days have no breakfast yet, and that is no failure.
    lunch_only = {**fakes.FEEDS, ("2026-12", "1"): [], ("2026-12", "2"): []}
    go(tmp_path, Site(feeds=lunch_only))
    assert go(tmp_path, Site(feeds=lunch_only))["sources"]["menu"]["ok"]


def without(*dates):
    """The saved feeds with every meal of these days taken out."""
    return {key: [x for x in items if x["start_date"][:10] not in dates] for key, items in fakes.FEEDS.items()}


def test_a_day_the_university_takes_back_leaves_the_app_and_a_past_one_stays(tmp_path):
    # A day still to come kept its file for good once the feed dropped it: the
    # app showed its menu and the Worker would have posted and pushed it, for a
    # closed cafeteria or a menu first entered under the wrong date.
    go(tmp_path)
    past = files(tmp_path)["days/2026/2026-12-06.json"]
    status = go(tmp_path, Site(feeds=without("2026-12-06", "2026-12-08")))
    assert status["sources"]["menu"]["ok"]
    after = files(tmp_path)
    assert "days/2026/2026-12-08.json" not in after
    assert max(d["last_served"] for d in read(tmp_path, "dishes.json")["dishes"].values()) == "2026-12-07"
    assert after["days/2026/2026-12-06.json"] == past
    # Back in the feed, it is back.
    go(tmp_path)
    assert "days/2026/2026-12-08.json" in files(tmp_path)


def test_today_and_later_follow_the_source(tmp_path):
    stale = {
        "date": "2026-12-08",
        "origin": "yemekhane",
        "meals": {"lunch": {"standard": ["25"]}},
        "dishes": {"25": {"name": "Mahluta Çorba", "category": "soup"}},
    }
    put(tmp_path, "days/2026/2026-12-08.json", stale)
    go(tmp_path)
    assert set(read(tmp_path, "days/2026/2026-12-08.json")["meals"]["lunch"]) == {"standard", "vegan", "package"}


def test_archive_files_are_never_touched(tmp_path):
    # Dish 420's kcal is known by the end of the run; an archive day still does not get it.
    archive = {
        "date": "2026-10-26",
        "origin": "archive:yenibounappapiv1",
        "meals": {"lunch": {"standard": ["420"], "vegetarian": ["name:mucver"]}},
        "dishes": {
            "420": {"name": "Mücver", "category": "main"},
            "name:mucver": {"name": "Mücver", "category": "main"},
        },
    }
    put(tmp_path, "days/2026/2026-10-26.json", archive)
    # Written by another tool, in another layout: not even the formatting may change.
    (tmp_path / "days/2026/2026-10-25.json").write_bytes(
        b'{"date":"2026-10-25","origin":"archive:YemekOcak","meals":{"lunch":{"standard":["name:mercimek-corba"]}},'
        b'"dishes":{"name:mercimek-corba":{"name":"Mercimek \xc3\x87orba","category":"soup"}}}'
    )
    before = files(tmp_path)
    go(tmp_path)
    after = files(tmp_path)
    assert after["days/2026/2026-10-26.json"] == before["days/2026/2026-10-26.json"]
    assert after["days/2026/2026-10-25.json"] == before["days/2026/2026-10-25.json"]
    # The archive still counts in the catalog, under the dish's current number.
    catalog = read(tmp_path, "dishes.json")
    assert catalog["aliases"]["name:mucver"] == "420"
    assert catalog["dishes"]["420"]["first_served"] == "2026-10-26"


def test_zero_menu_days_fails_the_run(tmp_path, monkeypatch, capsys):
    # The old scraper reported success with zero days for five weeks.
    monkeypatch.setattr(net, "get", Site(feeds={}))
    monkeypatch.setattr(run.time, "sleep", lambda s: None)
    assert run.main(["--data", str(tmp_path)]) == 1
    status = read(tmp_path, "status.json")
    assert status["sources"]["menu"]["ok"] is False
    assert "no menu days for 2026-12" in status["sources"]["menu"]["error"]


def test_one_failing_source_costs_only_its_own_files(tmp_path):
    site = Site(broken=["https://akademiktakvim.bogazici.edu.tr/"])
    status = go(tmp_path, site)
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"academic"}
    assert "connection refused" in status["sources"]["academic"]["error"]
    written = files(tmp_path)
    assert "academic.json" not in written
    assert {"days/2026/2026-12-08.json", "cinema/2026-12.json", "dishes.json", "status.json"} <= written.keys()


def test_academic_dates_the_source_dropped_stay_in_the_json_and_the_feed(tmp_path):
    # academic.json as the job wrote it before keeping past dates, after a run on
    # 2026-12-06 (10:31 Istanbul): its entries have no first_seen.
    over = {"title": "Ders ekleme/bırakma dönemi", "start": "2026-11-23", "end": "2026-11-27", "url": "https://x/a/12999"}
    put(tmp_path, "academic.json", {"source": "https://akademiktakvim.bogazici.edu.tr/", "events": [over]})
    put(tmp_path, "status.json", {"run_at": "2026-12-06T07:31:00+00:00", "sources": {}})
    status = go(tmp_path)
    assert status["sources"]["academic"]["items"] == 70  # the 69 the source lists today, and the one it dropped
    kept = read(tmp_path, "academic.json")["events"][0]
    assert kept == {**over, "first_seen": "2026-12-06"}  # it ended, so nothing says it was removed
    assert "UID:akademik-12999@boun.app" in (tmp_path / "academic.ics").read_text(encoding="utf-8")


def test_announcements_are_a_source_of_their_own(tmp_path):
    status = go(tmp_path)
    assert status["sources"]["announcements"] == {"ok": True, "url": announcements.SITEMAP, "items": 3}
    doc = read(tmp_path, "announcements.json")
    assert [(a["id"], a["first_seen"]) for a in doc["announcements"]] == [
        ("8981", "2026-12-07"),
        ("6973", "2026-12-07"),
        ("6742", "2026-12-07"),
    ]
    # A broken cafeteria site fails this source only, and the file stays as it was.
    before = files(tmp_path)["announcements.json"]
    status = go(tmp_path, Site(broken=[announcements.SITEMAP]))
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"announcements"}
    assert files(tmp_path)["announcements.json"] == before


def test_prices_are_a_source_of_their_own_and_a_bad_page_fails_only_them(tmp_path):
    status = go(tmp_path)
    assert status["sources"]["prices"] == {"ok": True, "url": announcements.SITEMAP, "items": 2}
    assert [(u["id"], u["from"]) for u in read(tmp_path, "prices.json")["updates"]] == [
        ("6973", "2026-10-15"),
        ("6742", "2026-07-01"),
    ]
    # A newest update the parser cannot read is a failure of this source
    # alone, so the data-health issue names it; the other files are written.
    (tmp_path / "prices.json").unlink()
    site = Site()

    def changed_page(url, form=None, headers=None):
        page = site(url, form, headers)
        return page.replace("Akşam Yemeği".encode(), "Gece Yemeği".encode()) if url.endswith("/6742") else page

    status = go(tmp_path, changed_page)
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"prices"}
    assert status["sources"]["prices"]["error"].startswith("ValueError: price announcement 6742 (student) gives no prices")
    student = read(tmp_path, "prices.json")["updates"][1]
    assert student["id"] == "6742" and "prices" not in student


def test_ramadan_hours_are_a_source_of_their_own_and_a_bad_page_fails_only_them(tmp_path):
    # In December the site lists no Ramadan announcement among the fake's three: an empty file, no failure.
    status = go(tmp_path)
    assert status["sources"]["ramadan"] == {"ok": True, "url": announcements.SITEMAP, "items": 0}
    assert read(tmp_path, "ramadan.json")["announcements"] == []

    def with_ramadan(change=lambda page: page):
        site = Site()

        def get(url, form=None, headers=None):
            if url == announcements.SITEMAP:
                return announcement_sitemap(("8981", "6973", "6742", "6734"))
            if url.endswith("/6734"):
                return change(fixture("announcement_6734.html"))
            return site(url, form, headers)

        return get

    status = go(tmp_path / "read", with_ramadan())
    assert status["sources"]["ramadan"] == {"ok": True, "url": announcements.SITEMAP, "items": 1}
    assert read(tmp_path / "read", "ramadan.json")["announcements"][0]["hours"]["sahur"] == {"start": "04:30", "end": "06:30"}
    # The newest one unreadable fails this source alone, so the data-health issue names it.
    status = go(tmp_path / "unread", with_ramadan(lambda page: page.replace(b"Sahur Servisi: 04:30", b"Sahur: 04:30")))
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"ramadan"}
    assert status["sources"]["ramadan"]["error"].startswith("ValueError: Ramadan announcement 6734 gives no hours")
    assert "hours" not in read(tmp_path / "unread", "ramadan.json")["announcements"][0]


def test_a_run_requests_each_page_once(tmp_path):
    # announcements.py reads a new announcement's page; prices.py then read a
    # price update's page again and ramadan.py an hours announcement's. The
    # cafeteria's server saw each new one twice per run. İETT's timetable and
    # Wikidata are POSTs to one URL with a different form each, so they repeat.
    site = Site()

    def get(url, form=None, headers=None):
        if url == announcements.SITEMAP:
            site.calls.append(url)
            return announcement_sitemap(("8981", "6973", "6742", "6734"))
        if url.endswith("/6734"):
            site.calls.append(url)
            return fixture("announcement_6734.html")
        return site(url, form, headers)

    status = go(tmp_path, get)
    assert all(s["ok"] for s in status["sources"].values()), status
    gets = collections.Counter(u for u in site.calls if u not in (iett.TIMES, films.SPARQL))
    assert {u: n for u, n in gets.items() if n > 1} == {}
    # The one read served all three files.
    pages = [u for u in gets if "/tr/announcements/" in u]
    assert sorted(u.rsplit("/", 1)[1] for u in pages) == ["6734", "6742", "6973", "8981"]
    assert [u["id"] for u in read(tmp_path, "prices.json")["updates"] if "prices" in u] == ["6973", "6742"]
    assert "hours" in read(tmp_path, "ramadan.json")["announcements"][0]


def test_only_answers_are_kept_for_the_run():
    # A POST's answer depends on its form (iett.py passes it by position), and
    # a failed request must be tried again by the next step that needs it.
    calls = []

    def get(url, form=None, headers=None):
        calls.append(url)
        if url.endswith("/down"):
            raise OSError("connection reset")
        return f"{url} {form}".encode()

    once = run.fetch_once(get)
    assert once("https://x/page") == once("https://x/page") == b"https://x/page None"
    assert once("https://x/times", {"hCode": "59RK"}) != once("https://x/times", {"hCode": "59HS"})
    assert once("https://x/times", form={"hCode": "59RK"}) == once("https://x/times", form={"hCode": "59RK"})
    for _ in range(2):
        with pytest.raises(OSError):
            once("https://x/down")
    assert collections.Counter(calls) == {"https://x/page": 1, "https://x/times": 2, "https://x/down": 2}


class Flaky(Site):
    """The fake site with hosts that give no answer until a wait of at least `until` seconds."""

    def __init__(self, down, until, error=None):
        super().__init__()
        self.down, self.until, self.waited = down, until, 0
        self.error = error or urllib.error.URLError(TimeoutError("timed out"))
        self.refused = []

    def sleep(self, seconds):
        self.waited = max(self.waited, seconds)

    def __call__(self, url, form=None, headers=None):
        if self.waited < self.until and any(host in url for host in self.down):
            self.refused.append(url)
            raise self.error
        return super().__call__(url, form, headers)


def test_hosts_that_give_no_answer_are_asked_again_later_in_the_same_run(tmp_path):
    # On 2026-12-18 and 12-20 every connection to the university timed out for
    # the whole run, about five minutes, while iett.istanbul answered. The
    # next run read them all, but both runs had failed and mailed the owner.
    site = Flaky(["bogazici.edu.tr"], until=60)
    status = run.run(tmp_path / "late", get=site, now=NOW, sleep=site.sleep)
    assert site.refused
    assert all(s["ok"] for s in status["sources"].values()), status
    # Nothing is lost or counted by the wait: the files are those of a good run.
    go(tmp_path / "good")
    late, good = files(tmp_path / "late"), files(tmp_path / "good")
    assert late == good
    # A host that did answer is not asked twice: İETT's pages and two timetables.
    asked = [u for u in site.calls if u.startswith(iett.SITE)]
    assert len(asked) == 6 and asked.count(iett.TIMES) == 2


def test_an_outage_that_outlasts_the_second_round_fails_the_run_once(tmp_path):
    # health.py opens its issue after three failed runs in a row: two rounds
    # of one run must count as one, and a real outage must still be reported.
    site = Flaky(["bogazici.edu.tr"], until=float("inf"))
    waits = []
    status = run.run(tmp_path, get=site, now=NOW, sleep=waits.append)
    failed = {name for name, s in status["sources"].items() if not s["ok"]}
    assert {"menu", "cinema", "academic", "shuttle", "events", "announcements", "price_table"} <= failed
    assert {status["sources"][name]["failed_runs"] for name in failed} == {1}
    assert waits.count(run.SECOND_ROUND) == 1
    assert site.refused.count(academic.JSON_URL + "?type=4&date=2026-12-07&last_date=2027-06-05") == 2


def test_an_answer_that_is_wrong_is_not_waited_for(tmp_path):
    # A 500, a 404 or a page that changed will be the same in five minutes.
    site = Flaky(["akademiktakvim"], until=60, error=urllib.error.HTTPError("https://x", 500, "oops", {}, None))
    waits = []
    status = run.run(tmp_path, get=site, now=NOW, sleep=waits.append)
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"academic"}
    assert run.SECOND_ROUND not in waits


def test_a_long_first_round_leaves_no_time_for_a_second(tmp_path):
    # data.yml stops the job after 20 minutes, before anything is committed.
    site = Flaky(["akademiktakvim"], until=60)
    waits = []
    times = iter([0, run.FIRST_ROUND_LIMIT + 1])
    status = run.run(tmp_path, get=site, now=NOW, sleep=waits.append, clock=lambda: next(times))
    assert status["sources"]["academic"]["ok"] is False
    assert run.SECOND_ROUND not in waits


def test_events_are_a_source_of_their_own_and_an_empty_calendar_is_not_a_failure(tmp_path):
    # On 2026-12-07 the calendar has nothing ahead: the file says so and the run is fine.
    status = go(tmp_path)
    assert status["sources"]["events"] == {"ok": True, "url": "https://takvim.bogazici.edu.tr/tr", "items": 0}
    assert read(tmp_path, "events.json")["events"] == []
    before = files(tmp_path)["events.json"]
    status = go(tmp_path, Site(broken=[events.SITE]))
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"events"}
    assert files(tmp_path)["events.json"] == before


def test_status_shows_one_short_line_per_error_without_the_runner_path(tmp_path, monkeypatch, capsys):
    # status.json is public: a traceback-sized message or the runner's
    # folder layout would be published with it. The run log keeps the rest.
    def broken(get, today):
        raise OSError(f"cannot read {tmp_path / 'academic.json'}\n" + "detail " * 500)

    monkeypatch.setattr(run.academic, "fetch", broken)
    error = go(tmp_path)["sources"]["academic"]["error"]
    assert error == "OSError: cannot read <data>/academic.json"
    assert "detail detail" in capsys.readouterr().err


def test_a_shortened_academic_calendar_cancels_nothing_for_subscribers(tmp_path):
    # An answer with three of the 69 dates marked the rest gone, and
    # academic.ics told every subscribed phone they were cancelled, while the
    # run was green. The files stay as they were and the source fails.
    go(tmp_path)
    before = files(tmp_path)
    site = Site()

    def short(url, form=None, headers=None):
        body = site(url, form, headers)
        return json.dumps(json.loads(body)[-3:]).encode() if url.startswith(academic.JSON_URL) else body

    status = go(tmp_path, short)
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"academic"}
    after = files(tmp_path)
    assert after["academic.json"] == before["academic.json"]
    assert after["academic.ics"] == before["academic.ics"]


def test_a_shortened_announcement_list_keeps_the_file_and_when_each_was_first_seen(tmp_path):
    # A sitemap cut to one entry cut the file to one with the run green, and
    # the others came back with a new first_seen: a week-old announcement was
    # shown as new again, and telegram.py --announcements would post it again.
    go(tmp_path)
    before = files(tmp_path)["announcements.json"]
    site = Site()

    def short(url, form=None, headers=None):
        return announcement_sitemap(("8981",)) if url == announcements.SITEMAP else site(url, form, headers)

    status = run.run(tmp_path, get=short, now=NOW + datetime.timedelta(days=1), sleep=lambda s: None)
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"announcements"}
    assert files(tmp_path)["announcements.json"] == before


def test_films_cover_the_months_the_app_shows_and_a_broken_lookup_costs_only_films(tmp_path):
    status = go(tmp_path)
    # December's six films; five are on Wikidata, the Turkish one is not.
    assert status["sources"]["films"] == {"ok": True, "url": films.SPARQL, "items": 5}
    shown = read(tmp_path, "films.json")["films"]
    assert len(shown) == 6 and "KEHANET / SACRIFICE" not in shown  # November's only
    before = files(tmp_path)["films.json"]
    status = go(tmp_path, Site(broken=[films.EDITOR_PAGE]))
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"films"}
    assert files(tmp_path)["films.json"] == before


def test_an_archive_film_is_matched_once_and_its_cinema_file_left_as_it_was(tmp_path):
    archive = {
        "month": "2019-12",
        "origin": "archive:cati",
        "screenings": [{"date": "2019-12-27", "time": "16:15", "title": "EMA", "minutes": 102}],
    }
    put(tmp_path, "cinema/2019-12.json", archive)
    before = files(tmp_path)["cinema/2019-12.json"]
    status = go(tmp_path)
    assert status["sources"]["films"]["ok"]
    assert status["sources"]["films"]["items"] == 5  # counts the program's films, as before
    assert read(tmp_path, "films.json")["films"]["EMA"]["wikidata"]["id"] == "Q56276462"
    assert files(tmp_path)["cinema/2019-12.json"] == before
    site = Site()
    go(tmp_path, site)
    assert films.SPARQL not in site.calls  # matched, and the program's films checked today: Wikidata is not asked


def test_menu_failure_still_writes_cinema_and_academic_and_reports_it(tmp_path):
    status = go(tmp_path, Site(broken=[menu.CALENDAR_URL]))
    assert status["sources"]["menu"]["ok"] is False
    assert status["sources"]["cinema"]["ok"]
    assert status["sources"]["academic"]["ok"]
    assert read(tmp_path, "status.json")["sources"]["menu"]["ok"] is False


def test_a_recovered_source_rewrites_status_even_when_no_data_changed(tmp_path):
    go(tmp_path)
    go(tmp_path, Site(broken=["https://akademiktakvim.bogazici.edu.tr/"]))
    assert read(tmp_path, "status.json")["sources"]["academic"]["ok"] is False
    go(tmp_path)
    assert read(tmp_path, "status.json")["sources"]["academic"]["ok"] is True


def test_a_schema_violation_is_a_failure_and_the_file_is_not_written(tmp_path, monkeypatch):
    real = menu.build_day

    def broken(date, slots):
        day = real(date, slots)
        if date == "2026-12-08":
            day["dishes"]["420"]["category"] = "dessert"
        return day

    monkeypatch.setattr(menu, "build_day", broken)
    status = go(tmp_path)
    assert status["sources"]["menu"]["ok"] is False
    assert "2026-12-08.json breaks day.schema.json at dishes/420/category" in status["sources"]["menu"]["error"]
    assert not (tmp_path / "days/2026/2026-12-08.json").exists()
    assert (tmp_path / "days/2026/2026-12-07.json").exists()


def test_run_url_points_at_the_github_run(tmp_path, monkeypatch):
    for key, value in {
        "GITHUB_SERVER_URL": "https://github.com",
        "GITHUB_REPOSITORY": "emindeniz99/BounApp",
        "GITHUB_RUN_ID": "42",
    }.items():
        monkeypatch.setenv(key, value)
    go(tmp_path)
    assert read(tmp_path, "status.json")["run_url"] == "https://github.com/emindeniz99/BounApp/actions/runs/42"


def test_a_failing_source_counts_its_runs_in_a_row_and_forgets_them_on_recovery(tmp_path):
    # job/health.py opens an issue after three failed runs in a row, so each
    # failing run must reach the data branch, even with nothing else new.
    broken = Site(broken=["https://akademiktakvim.bogazici.edu.tr/"])
    for hours, runs in ((0, 1), (5, 2), (24, 3)):
        when = NOW + datetime.timedelta(hours=hours)
        run.run(tmp_path, get=broken, now=when, sleep=lambda s: None)
        academic = read(tmp_path, "status.json")["sources"]["academic"]
        assert academic["failed_runs"] == runs
        assert academic["failing_since"] == "2026-12-07T03:00:00+00:00"
        assert "failed_runs" not in read(tmp_path, "status.json")["sources"]["menu"]
    go(tmp_path)
    assert read(tmp_path, "status.json")["sources"]["academic"] == {
        "ok": True, "url": "https://akademiktakvim.bogazici.edu.tr/", "items": 69,
    }
    go(tmp_path, broken)
    assert read(tmp_path, "status.json")["sources"]["academic"]["failed_runs"] == 1


def test_the_home_page_price_table_is_a_source_of_its_own(tmp_path):
    # job/health.py opens an issue for a source that fails three runs in a
    # row, so a home page whose box can no longer be read must fail a source
    # by name, and only that one: the announcements' prices still get written.
    status = go(tmp_path)
    assert status["sources"]["price_table"] == {"ok": True, "url": "https://yemekhane.bogazici.edu.tr/tr", "items": 10}
    site = read(tmp_path, "prices.json")["site"]
    assert [t["first_seen"] for t in site["student"] + site["staff"]] == ["2026-12-07", "2026-12-07"]
    before = files(tmp_path)["prices.json"]

    fake = Site()

    def changed_box(url, form=None, headers=None):
        page = fake(url, form, headers)
        return page.replace("<td>Kahvaltı</td>".encode(), "<td>Sabah Kahvaltısı</td>".encode()) if url == "https://yemekhane.bogazici.edu.tr/tr" else page

    status = go(tmp_path, changed_box)
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"price_table"}
    assert status["sources"]["price_table"]["error"] == "ValueError: a student row of no known meal: 'Sabah Kahvaltısı'"
    assert files(tmp_path)["prices.json"] == before  # the tables read before stay as they were
