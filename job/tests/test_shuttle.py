"""shuttle.json must tell a student when the next mekik leaves, in the university's words.

Fixtures: mekik.bogazici.edu.tr's index and its 13 route pages in Turkish
and English as served on 2026-12-07 (a Monday, 15:13 Istanbul time),
trimmed to <main>, plus route 8, which the index no longer links and which
answers "Rota Bulunamadı".
"""

import datetime
import json
import re
import urllib.parse

import pytest

from job import run, shuttle
from job.files import validators
from job.tests.fakes import NOW, TODAY, Site, fixture

ROUTES = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 15, 16]


def page(route_id, lang="tr"):
    return fixture(f"mekik/route_{route_id}_{lang}.html").decode("utf-8")


def get_with(**pages):
    """The fake site, with some route pages replaced: get_with(r5_tr="<html>...")."""
    site = Site()

    def get(url, form=None):
        if url.startswith(shuttle.INDEX + "route.php?"):
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
            if (key := f"r{q['id']}_{q['lang']}") in pages:
                return pages[key].encode("utf-8")
        return site(url, form)

    return get


@pytest.fixture(scope="module")
def routes():
    return {r["id"]: r for r in shuttle.fetch(Site())}


def test_every_route_the_index_links_is_read_in_its_order(routes):
    # The comparison report of 2026-12-06 counted 13 routes; ids 8, 13 and 14 are gone.
    assert list(routes) == ROUTES
    assert sum(len(r["departures"]) for r in routes.values()) == 77


def test_names_are_the_universitys_own_wording_in_both_languages(routes):
    r = routes[6]
    assert r["name"] == {
        "tr": "Etiler Kapı Kalkışlı (Anadolu & Kandilli Yönü)",
        "en": "Etiler Gate Departure (Anadolu & Kandilli Direction)",
    }
    # The English page writes "Anadolu Hisari" without the dotless ı; that is kept, not corrected.
    assert [(s["role"], s["name"]["tr"], s["name"]["en"]) for s in r["stops"]] == [
        ("departure", "Etiler Kapı", "Etiler Gate"),
        ("intermediate", "Anadolu Hisarı Kampüs", "Anadolu Hisari Campus"),
        ("arrival", "Kandilli Kampüs", "Kandilli Campus"),
    ]
    assert r["url"]["tr"] == "https://mekik.bogazici.edu.tr/route.php?id=6&lang=tr"


def test_departures_are_sorted_even_when_the_page_is_not(routes):
    # "Next departure" takes the first time after now; an unsorted list would skip buses.
    for r in routes.values():
        times = [d["time"] for d in r["departures"]]
        assert times == sorted(times), r["id"]
    chips = re.findall(r'<div class="schedule-chip[^>]*>\s*\d\d:\d\d\s*</div>', page(11))
    assert len(chips) == 16
    rest = re.split(r'<div class="schedule-chip[^>]*>\s*\d\d:\d\d\s*</div>', page(11))
    shuffled = rest[0] + "".join(c + r for c, r in zip(reversed(chips), rest[1:], strict=True))
    assert shuffled != page(11)
    r11 = next(r for r in shuttle.fetch(get_with(r11_tr=shuffled)) if r["id"] == 11)
    assert r11["departures"] == routes[11]["departures"]
    assert r11["departures"][0] == {"time": "08:55"}


def test_day_pills_keep_a_weekday_only_departure_apart_from_the_others(routes):
    # Anadolu Hisarı to Kilyos runs Monday to Friday only; a Saturday must not show it.
    assert routes[5]["departures"] == [{"time": "14:00", "days": [1, 2, 3, 4, 5]}]
    # Without pills the page names no days, and the file adds none.
    assert all("days" not in d for d in routes[3]["departures"])


def test_the_same_time_on_other_days_stays_a_separate_departure():
    weekend = page(5).replace('<div class="schedule-item"', WEEKEND_ITEM + '<div class="schedule-item"', 1)
    weekend_en = page(5, "en").replace('<div class="schedule-item"', WEEKEND_ITEM_EN + '<div class="schedule-item"', 1)
    r5 = next(r for r in shuttle.fetch(get_with(r5_tr=weekend, r5_en=weekend_en)) if r["id"] == 5)
    assert r5["departures"] == [{"time": "14:00", "days": [1, 2, 3, 4, 5]}, {"time": "14:00", "days": [6, 7]}]


WEEKEND_ITEM = (
    '<div class="schedule-item"><div class="schedule-chip">14:00<div class="schedule-days">'
    '<span class="day-pill">Cmt</span><span class="day-pill">Paz</span></div></div></div>'
)
WEEKEND_ITEM_EN = WEEKEND_ITEM.replace("Cmt", "Sat").replace("Paz", "Sun")


def test_a_ring_keeps_both_windows_and_their_wording(routes):
    # The page gives two windows and does not say which day each is for; both are kept as written.
    assert routes[1]["departures"] == []
    assert routes[1]["rings"] == [
        {
            "start": "08:30",
            "end": "19:00",
            "every_minutes": 5,
            "text": {"tr": "08:30 ile 19:00 arası her 5 dakikada bir", "en": "Every 5 minutes between 08:30 and 19:00"},
        },
        {
            "start": "08:30",
            "end": "17:00",
            "every_minutes": 5,
            "text": {"tr": "08:30 ile 17:00 arası her 5 dakikada bir", "en": "Every 5 minutes between 08:30 and 17:00"},
        },
    ]


@pytest.mark.parametrize(
    ("change", "message"),
    [
        # The route the index links is gone: the site answers "Rota Bulunamadı" with no stops.
        (lambda p: fixture("mekik/route_8_tr.html").decode(), "0 stops"),
        (lambda p: p.replace("08:35", "8.35"), "unrecognised departure '8.35'"),
        (lambda p: p.replace("schedule-wrapper", "timetable"), "expected one .schedule-wrapper, found 0"),
        (lambda p: p.replace('class="stop-type"', 'class="kind"'), "expected one .stop-type, found 0"),
        (lambda p: p.replace("Ara Durak", "Aktarma"), "unrecognised stop type 'aktarma'"),
    ],
)
def test_a_route_page_in_another_layout_fails_loudly(change, message):
    # Writing what little still parses would show students a wrong or empty timetable.
    with pytest.raises(ValueError, match=message):
        shuttle.fetch(get_with(r3_tr=change(page(3))))


def test_an_unknown_day_or_ring_wording_fails_rather_than_being_guessed():
    with pytest.raises(ValueError, match="unrecognised day 'cumartesi'"):
        shuttle.fetch(get_with(r5_tr=page(5).replace(">Cum<", ">Cumartesi<")))
    with pytest.raises(ValueError, match="unrecognised ring"):
        shuttle.fetch(get_with(r1_tr=page(1).replace("her 5 dakikada bir", "sık sık")))


def test_turkish_and_english_pages_that_disagree_fail():
    with pytest.raises(ValueError, match="different times"):
        shuttle.fetch(get_with(r3_en=page(3, "en").replace("16:50", "16:55")))


def test_an_index_without_route_links_fails():
    with pytest.raises(ValueError, match="no route links"):
        shuttle.route_ids(b"<html><body><main>Bak\xc4\xb1m</main></body></html>")


def test_the_file_passes_its_schema_and_read_on_moves_only_when_the_timetable_does(routes):
    listed = list(routes.values())
    doc = shuttle.document(listed, None, TODAY)
    assert list(validators()["shuttle.schema.json"].iter_errors(doc)) == []
    assert doc["read_on"] == "2026-12-07"
    later = TODAY + datetime.timedelta(days=30)
    assert shuttle.document(listed, doc, later)["read_on"] == "2026-12-07"
    changed = json.loads(json.dumps(listed))
    changed[2]["departures"][0]["time"] = "08:40"
    assert shuttle.document(changed, doc, later)["read_on"] == later.isoformat()


def test_the_run_writes_shuttle_json_and_reports_the_route_count(tmp_path):
    status = run.run(tmp_path, get=Site(), now=NOW, sleep=lambda s: None)
    assert status["sources"]["shuttle"] == {"ok": True, "url": shuttle.INDEX, "items": 13}
    doc = json.loads((tmp_path / "shuttle.json").read_text(encoding="utf-8"))
    assert len(doc["routes"]) == 13


def test_a_broken_route_page_keeps_the_last_good_file_and_fails_only_this_source(tmp_path, monkeypatch):
    run.run(tmp_path, get=Site(), now=NOW, sleep=lambda s: None)
    good = (tmp_path / "shuttle.json").read_bytes()
    broken = get_with(r12_en=page(12, "en").replace("schedule-wrapper", "x"))
    status = run.run(tmp_path, get=broken, now=NOW + datetime.timedelta(days=1), sleep=lambda s: None)
    failed = {name for name, s in status["sources"].items() if not s["ok"]}
    assert failed == {"shuttle"}
    assert "route.php?id=12&lang=en" in status["sources"]["shuttle"]["error"]
    assert (tmp_path / "shuttle.json").read_bytes() == good


def test_nothing_is_written_when_the_site_is_down(tmp_path):
    status = run.run(tmp_path, get=Site(broken=[shuttle.INDEX]), now=NOW, sleep=lambda s: None)
    assert status["sources"]["shuttle"]["ok"] is False
    assert not (tmp_path / "shuttle.json").exists()
