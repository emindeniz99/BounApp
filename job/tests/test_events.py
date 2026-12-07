"""events.json must list the university events a student can still go to, with the official page.

takvim_2026-12-07.json holds the live answers of
https://takvim.bogazici.edu.tr/{tr,en}/json?type={1,2}&date=2025-12-07&last_date=2027-06-05
saved on 2026-12-07: the four queries events.fetch makes on that day. Only
the Turkish BÜ list has entries (16, the last on 2026-12-02), so the file of
that day is empty; the tests move "today" back to see events in it.
takvim_2025-05.json holds the Turkish and English BÜ lists for May 2025
(date=2025-05-01&last_date=2025-05-31), the last month with English entries.
"""

import datetime
import json

import pytest

from job import events
from job.files import Store
from job.tests.fakes import TODAY, fixture


def answers(name):
    raw = json.loads(fixture(name))
    return {(key[:2], int(key[3:])): items for key, items in raw.items()}


@pytest.fixture(scope="module")
def december():
    return answers("takvim_2026-12-07.json")


def titles(doc, lang="tr"):
    return [e["title"].get(lang) for e in doc["events"]]


def test_today_the_calendar_has_nothing_ahead_and_the_file_says_so(december, tmp_path):
    doc = events.document(december, TODAY)
    assert doc == {
        "source": {"tr": "https://takvim.bogazici.edu.tr/tr", "en": "https://takvim.bogazici.edu.tr/en"},
        "events": [],
    }
    Store(tmp_path).check("events.json", doc, "events.schema.json")


def test_upcoming_events_carry_istanbul_times_place_and_the_official_page(december, tmp_path):
    doc = events.document(december, datetime.date(2026, 11, 18))
    # The concert of 11-18 is still on that day; the one of 11-04 is gone.
    assert titles(doc) == ["Sesler, Renkler, Karşılaşmalar", "Romantik İzler"]
    assert doc["events"][1] == {
        "title": {"tr": "Romantik İzler"},
        "start": "2026-12-02T19:30:00+03:00",
        "end": "2026-12-02T21:00:00+03:00",
        "place": "Albert Long Hall",
        "url": {"tr": "https://takvim.bogazici.edu.tr/tr/events/bu/romantik-izler/16873"},
    }
    Store(tmp_path).check("events.json", doc, "events.schema.json")


def test_an_end_before_the_start_is_dropped_and_the_event_lasts_its_start_day(december):
    # 15008 starts 2026-10-21 19:30 and "ends" 2026-10-07 21:00 in the source.
    organ = "Tarihi Org ile Türk Müziği Resitali"
    on_the_day = events.document(december, datetime.date(2026, 10, 21))["events"]
    assert [e for e in on_the_day if e["title"]["tr"] == organ] == [
        {
            "title": {"tr": organ},
            "start": "2026-10-21T19:30:00+03:00",
            "place": "Albert Long Hall",
            "url": {"tr": "https://takvim.bogazici.edu.tr/tr/events/bu/tarihi-org-ile-turk-muzigi-resitali/15008"},
        }
    ]
    assert organ not in titles(events.document(december, datetime.date(2026, 10, 22)))


def test_english_entries_join_their_turkish_event_and_english_only_ones_stay(tmp_path):
    doc = events.document(answers("takvim_2025-05.json"), datetime.date(2025, 5, 1))
    by_tr = {e["title"].get("tr"): e for e in doc["events"]}
    concert = by_tr["Klasik Müzik Konseri"]
    assert concert["title"] == {"tr": "Klasik Müzik Konseri", "en": "Classical Music Concert"}
    assert concert["url"] == {
        "tr": "https://takvim.bogazici.edu.tr/tr/events/bu/klasik-muzik-konseri/6243",
        "en": "https://takvim.bogazici.edu.tr/en/events/bu/classical-music-concert/12106",
    }
    # The graduation ceremony is only in the English list: kept, in English, five days long.
    assert by_tr[None]["title"] == {"en": "Boğaziçi University 158th Graduation Ceremony"}
    assert (by_tr[None]["start"], by_tr[None]["end"]) == ("2025-05-28T10:20:00+03:00", "2025-06-02T17:00:00+03:00")
    assert len(doc["events"]) == 5  # four Turkish events, four of them with English, plus the ceremony
    Store(tmp_path).check("events.json", doc, "events.schema.json")


def test_fetch_asks_both_lists_in_both_languages_a_year_back_and_half_a_year_ahead():
    asked = []
    events.fetch(lambda url: asked.append(url) or b"[]", TODAY)
    window = "date=2025-12-07&last_date=2027-06-05"
    assert asked == [
        f"https://takvim.bogazici.edu.tr/{lang}/json?type={n}&{window}" for lang in ("tr", "en") for n in (1, 2)
    ]


def test_an_unknown_layout_fails_instead_of_writing_an_empty_file(december):
    with pytest.raises(ValueError, match="expected a list"):
        events.fetch(lambda url: b'{"error": "x"}', TODAY)
    # A whole year without one event means the endpoint changed, not the university.
    with pytest.raises(RuntimeError, match="no events in the year"):
        events.document({("tr", 1): []}, TODAY)
    first = december["tr", 1][0]
    for broken in (
        {**first, "start_date": "02.12.2026 19:30"},
        {**first, "link": "/tr/events/bu/romantik-izler/16873"},
        {k: v for k, v in first.items() if k != "adi"},
    ):
        with pytest.raises(ValueError, match="event 16873"):
            events.document({("tr", 1): [broken]}, TODAY)
