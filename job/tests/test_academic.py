"""academic.json and academic.ics must list the official dates a student acts on.

The fixture is the live answer of
https://akademiktakvim.bogazici.edu.tr/tr/json?type=4&date=2026-12-07&last_date=2027-06-05
saved on 2026-12-07: the query academic.fetch makes on that day. Two entries
(13101, 13109) were checked against their own pages on the calendar site.
"""

import datetime
import json
import re

import pytest

from job import academic
from job.tests.fakes import TODAY, fixture


@pytest.fixture(scope="module")
def items():
    return json.loads(fixture("akademiktakvim_2026-12-07.json"))


@pytest.fixture(scope="module")
def doc(items):
    return academic.document(items, TODAY)


def test_today_shows_the_end_of_term_in_official_wording(doc):
    assert [(e["title"], e["start"], e["end"]) for e in doc["events"][:4]] == [
        ("Ders değerlendirme dönemi (YADYOK Hazırlık Okulu dersleri hariç)", "2026-11-30", "2026-12-11"),
        ("YADYOK Hazırlık Okulu Ders Değerlendirme dönemi", "2026-12-07", "2026-12-25"),
        # The source has a leading space here; the wording is otherwise untouched.
        (
            "Ders değerlendirme dönemi son günü (23:59) (YADYOK Hazırlık Okulu dersleri hariç)",
            "2026-12-11",
            "2026-12-11",
        ),
        ("Derslerin son günü", "2026-12-11", "2026-12-11"),
    ]
    assert (
        doc["events"][3]["url"] == "https://akademiktakvim.bogazici.edu.tr/tr/events/akademik/derslerin-son-gunu/13101"
    )
    assert doc["events"][3]["category"] == "Eğitim-Öğretim"
    assert doc["source"] == "https://akademiktakvim.bogazici.edu.tr/"


def test_a_running_period_stays_until_its_last_day(items):
    # The evaluation period started on 2026-11-30; on its last day it is
    # still something to do, the day after it is gone (the spring one stays).
    period = ("Ders değerlendirme dönemi (YADYOK Hazırlık Okulu dersleri hariç)", "2026-11-30")

    def periods(day):
        return {(e["title"], e["start"]) for e in academic.document(items, day)["events"]}

    assert period in periods(datetime.date(2026, 12, 11))
    assert period not in periods(datetime.date(2026, 12, 12))
    assert (period[0], "2027-04-12") in periods(datetime.date(2026, 12, 12))


def test_office_work_and_applicants_are_left_out(doc):
    titles = {e["title"] for e in doc["events"]}
    for hidden in [
        "Ders notu girişi için sistemin açılışı (10:00)",  # instructors enter grades
        "Mazeret Komisyonu Toplantısı (Saat 13:30)",  # a committee meeting
        "Yaz Öğretiminde açılacak derslerin Öğrenci İşleri Daire Başkanlığı'na bildirilmesi için son gün",
        "Ders onayı (consent) sisteminin öğretim elemanına kapanışı Add/Drop (21:00)",
        "Ders ekleme/bırakma dönemi için akademik kayıt sisteminin danışman erişimine kapanışı (23:59)",
        "Lisansüstü Programlara 2027 Bahar yarıyılı için başvuru yapan adaylar için bilim sınavları",
    ]:
        assert hidden not in titles
    # "İdari" also holds holidays and the student's own deadlines.
    assert {"Yılbaşı (Tatil)", "Çevrimiçi kayıt dönemi"} <= titles


def test_fetch_asks_for_half_a_year_from_today():
    asked = []
    assert academic.fetch(lambda url: asked.append(url) or b"[]", TODAY) == []
    assert asked == ["https://akademiktakvim.bogazici.edu.tr/tr/json?type=4&date=2026-12-07&last_date=2027-06-05"]


def test_unexpected_answer_fails_instead_of_writing_nothing():
    with pytest.raises(ValueError, match="expected a list"):
        academic.fetch(lambda url: b'{"error": "x"}', TODAY)
    with pytest.raises(RuntimeError, match="no academic calendar entries"):
        academic.document([], TODAY)


def unfold(feed):
    return feed.replace("\r\n ", "").split("\r\n")


def test_ics_is_valid_rfc5545_with_one_all_day_event_per_date(doc):
    feed = academic.ics(doc["events"])
    raw = feed.encode("utf-8")
    # CRLF everywhere, lines at most 75 octets, never cut inside a character.
    assert raw.endswith(b"\r\n")
    assert b"\n" not in raw.replace(b"\r\n", b"")
    for line in raw.split(b"\r\n"):
        assert len(line) <= 75
        line.decode("utf-8")
    lines = unfold(feed)
    assert lines[:2] == ["BEGIN:VCALENDAR", "VERSION:2.0"]
    assert lines[-2:] == ["END:VCALENDAR", ""]
    assert any(line.startswith("PRODID:") for line in lines)
    events = "\r\n".join(lines).split("BEGIN:VEVENT\r\n")[1:]
    assert len(events) == len(doc["events"])
    uids = []
    for text, e in zip(events, doc["events"], strict=True):
        props = dict(line.split(":", 1) for line in text.split("\r\n") if line and line != "END:VEVENT")
        assert {"UID", "DTSTAMP", "DTSTART;VALUE=DATE", "DTEND;VALUE=DATE", "SUMMARY"} <= props.keys()
        assert re.fullmatch(r"\d{8}T\d{6}Z", props["DTSTAMP"])
        start = datetime.datetime.strptime(props["DTSTART;VALUE=DATE"], "%Y%m%d").date()
        end = datetime.datetime.strptime(props["DTEND;VALUE=DATE"], "%Y%m%d").date()
        # DTEND is exclusive: a one-day entry ends the next day.
        assert (start.isoformat(), (end - datetime.timedelta(days=1)).isoformat()) == (e["start"], e["end"])
        uids.append(props["UID"])
    assert len(set(uids)) == len(uids)


def test_ics_escapes_text_and_keeps_uids_stable_when_a_title_changes():
    e = {"title": "Kayıt; ders seçimi, onay", "start": "2027-02-01", "end": "2027-02-05", "url": "https://x/a/13101"}
    renamed = {**e, "title": "Kayıt dönemi"}
    feed, again = academic.ics([e]), academic.ics([renamed])
    assert "SUMMARY:Kayıt\\; ders seçimi\\, onay" in unfold(feed)
    assert "UID:akademik-13101@boun.app" in unfold(feed)
    assert "UID:akademik-13101@boun.app" in unfold(again)


def test_long_turkish_summary_folds_between_characters():
    line = "SUMMARY:" + "ğ" * 60
    folded = academic.fold(line)
    assert all(len(part.encode()) <= 75 for part in folded.split("\r\n"))
    assert folded.replace("\r\n ", "") == line


def test_ics_reads_in_a_real_calendar_parser_as_istanbul_all_day_dates(doc):
    # The same bar as sinebu.ics and events.ics (test_feeds.py): what a calendar app reads.
    import icalendar

    cal = icalendar.Calendar.from_ical(academic.ics(doc["events"]).encode("utf-8"))
    assert str(cal["X-WR-TIMEZONE"]) == "Europe/Istanbul"
    assert [str(z["TZID"]) for z in cal.walk("VTIMEZONE")] == ["Europe/Istanbul"]
    found = {str(e["UID"]): e for e in cal.walk("VEVENT")}
    assert len(found) == len(doc["events"])
    # A period of twelve days: all-day dates, the end exclusive, no time and so no zone to get wrong.
    period = found["akademik-13095@boun.app"]
    assert (period.decoded("DTSTART"), period.decoded("DTEND")) == (datetime.date(2026, 11, 30), datetime.date(2026, 12, 12))
    last_day = found["akademik-13101@boun.app"]
    assert (last_day.decoded("DTSTART"), last_day.decoded("DTEND")) == (datetime.date(2026, 12, 11), datetime.date(2026, 12, 12))
    # Most apps show neither CATEGORIES nor URL, so the description carries both.
    assert str(last_day["DESCRIPTION"]) == f"Eğitim-Öğretim\n{doc['events'][3]['url']}"
    # DTSTAMP is the constant, never the run's clock, so an unchanged calendar is an unchanged file.
    assert {e.decoded("DTSTAMP") for e in found.values()} == {datetime.datetime(2026, 12, 7, tzinfo=datetime.UTC)}
