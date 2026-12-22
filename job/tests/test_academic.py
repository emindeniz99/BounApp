"""academic.json and academic.ics must list the official dates a student acts on,
and keep them once they are over: a subscriber's past dates must not vanish,
and the data branch is the calendar's only history.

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
from job.files import dump
from job.tests.fakes import TODAY, fixture


@pytest.fixture(scope="module")
def items():
    return json.loads(fixture("akademiktakvim_2026-12-07.json"))


@pytest.fixture(scope="module")
def doc(items):
    return academic.document(items, None, TODAY)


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


def listing(items, day):
    """What the source answers on day: the entries that end that day or later."""
    return [x for x in items if x["end_date"][:10] >= day.isoformat()]


def test_a_period_that_ended_stays_as_it_was(items):
    # The evaluation period ran 2026-11-30 to 12-11. From 12-12 on the source
    # no longer lists it; the file keeps it, as a calendar subscriber needs,
    # and an entry that simply ended gains nothing.
    doc = None
    for day in (TODAY, datetime.date(2026, 12, 11), datetime.date(2026, 12, 12), datetime.date(2026, 12, 20)):
        doc = academic.document(listing(items, day), doc, day)
    period = next(e for e in doc["events"] if e["url"].endswith("/13095"))
    first = academic.document(items, None, TODAY)
    assert period == next(e for e in first["events"] if e["url"].endswith("/13095"))
    assert period["first_seen"] == "2026-12-07" and "gone_since" not in period
    # Nothing is dropped, nothing is marked gone.
    assert doc == first


def test_a_run_that_finds_the_same_dates_writes_the_same_bytes(items):
    # A daily rewrite would put a data commit on every day for nothing.
    first = academic.document(items, None, TODAY)
    again = academic.document(items, json.loads(dump(first)), datetime.date(2026, 12, 8))
    assert dump(again) == dump(first)


def entry(id, title, start, end=None):
    """A source item as the calendar's JSON gives it."""
    return {
        "id": id,
        "adi": title,
        "start_date": f"{start} 03:00:00",
        "end_date": f"{end or start} 23:59:00",
        "kategoriadi": "Eğitim-Öğretim",
        "link": f"https://akademiktakvim.bogazici.edu.tr/tr/events/akademik/x/{id}",
    }


def test_an_edited_entry_takes_the_sources_latest_wording_and_dates():
    first = academic.document([entry("13101", "Derslerin son günü", "2026-12-11")], None, TODAY)
    later = datetime.date(2026, 12, 9)
    moved = academic.document([entry("13101", "Derslerin son günü (değişti)", "2026-12-12")], first, later)
    assert [(e["title"], e["start"], e["first_seen"]) for e in moved["events"]] == [
        ("Derslerin son günü (değişti)", "2026-12-12", "2026-12-07"),
    ]


def test_a_date_removed_before_its_end_is_kept_and_marked_gone_once():
    keep, removed = entry("13100", "Final sınavları", "2026-12-14", "2026-12-23"), entry("13101", "Derslerin son günü", "2026-12-11")
    doc = academic.document([keep, removed], None, TODAY)
    for day in (datetime.date(2026, 12, 9), datetime.date(2026, 12, 10)):
        doc = academic.document([keep], doc, day)
    gone = next(e for e in doc["events"] if academic.uid(e) == "akademik-13101@boun.app")
    assert gone["gone_since"] == "2026-12-09"  # the first run that missed it, not moved by the next
    assert "gone_since" not in next(e for e in doc["events"] if e is not gone)


def test_a_new_id_for_the_same_date_keeps_both_entries():
    # The calendar has no edit history to tell a re-created entry from a new
    # one, so the job keeps both; the old one is marked gone.
    first = academic.document([entry("13101", "Derslerin son günü", "2026-12-11")], None, TODAY)
    later = datetime.date(2026, 12, 9)
    doc = academic.document([entry("14000", "Derslerin son günü", "2026-12-11")], first, later)
    assert [(academic.uid(e), e["first_seen"], e.get("gone_since")) for e in doc["events"]] == [
        ("akademik-13101@boun.app", "2026-12-07", "2026-12-09"),
        ("akademik-14000@boun.app", "2026-12-09", None),
    ]


@pytest.mark.parametrize(("known", "gone", "fails"), [(8, 5, True), (9, 5, True), (10, 5, False), (5, 4, False)])
def test_more_than_half_and_at_least_five_dates_gone_at_once_is_a_broken_answer(known, gone, fails):
    # The university removes a date or two at a time; near the end of the
    # list, four of the last five may well go together.
    entries = [entry(str(13000 + n), f"Tarih {n}", "2026-12-20") for n in range(known)]
    doc = academic.document(entries, None, TODAY)
    if fails:
        with pytest.raises(RuntimeError, match=f"{gone} of {known} coming dates"):
            academic.document(entries[gone:], doc, TODAY)
    else:
        after = academic.document(entries[gone:], doc, TODAY)
        assert sum("gone_since" in e for e in after["events"]) == gone


def test_dates_that_ended_or_were_gone_before_do_not_count_as_vanished():
    past = [entry(str(12000 + n), f"Biten {n}", "2026-12-08") for n in range(9)]
    ahead = [entry(str(13000 + n), f"Tarih {n}", "2026-12-20") for n in range(9)]
    doc = academic.document(past + ahead, None, TODAY)
    later = datetime.date(2026, 12, 9)
    doc = academic.document(ahead[4:], doc, later)  # four removed; the nine past ones have simply ended
    doc = academic.document(ahead[4:], doc, later)
    assert sum("gone_since" in e for e in doc["events"]) == 4


def test_a_date_listed_again_is_no_longer_gone():
    e, finals = entry("13101", "Derslerin son günü", "2026-12-11"), entry("13100", "Final sınavları", "2026-12-14")
    doc = academic.document([finals], academic.document([e], None, TODAY), datetime.date(2026, 12, 8))
    assert doc["events"][0]["gone_since"] == "2026-12-08"
    back = academic.document([e, finals], doc, datetime.date(2026, 12, 9))
    assert [(x["title"], x["first_seen"], x.get("gone_since")) for x in back["events"]] == [
        ("Derslerin son günü", "2026-12-07", None),
        ("Final sınavları", "2026-12-08", None),
    ]


def test_a_file_from_before_first_seen_dates_its_entries_by_the_run_that_wrote_it():
    old = {"source": academic.CALENDAR, "events": [{"title": "Kayıt", "start": "2026-12-01", "end": "2026-12-05"}]}
    doc = academic.document([entry("13101", "Derslerin son günü", "2026-12-11")], old, TODAY, datetime.date(2026, 12, 5))
    assert doc["events"] == [
        {"title": "Kayıt", "start": "2026-12-01", "end": "2026-12-05", "first_seen": "2026-12-05"},
        {**academic.event(entry("13101", "Derslerin son günü", "2026-12-11")), "first_seen": "2026-12-07"},
    ]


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
        academic.document([], None, TODAY)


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


def test_ics_keeps_past_dates_and_follows_the_dates_alone(items):
    # A subscriber's calendar keeps a date once it is over: the feed still carries it.
    doc = academic.document(listing(items, datetime.date(2026, 12, 20)), academic.document(items, None, TODAY), datetime.date(2026, 12, 20))
    feed = academic.ics(doc["events"])
    assert "UID:akademik-13095@boun.app" in unfold(feed)
    assert feed.count("BEGIN:VEVENT") == len(doc["events"])
    # first_seen and origin are not in the feed: a date imported or found by a run reads the same.
    assert academic.ics([{**e, "first_seen": "2026-12-21", "origin": "import"} for e in doc["events"]]) == feed


def test_ics_marks_a_removed_date_cancelled_under_the_same_uid():
    # Same UID, so a subscriber's calendar shows the date it holds as cancelled.
    import icalendar

    e = {"title": "Derslerin son günü", "start": "2026-12-11", "end": "2026-12-11", "url": "https://x/a/13101", "first_seen": "2026-12-07"}
    cal = icalendar.Calendar.from_ical(academic.ics([e, {**e, "url": "https://x/a/13102", "gone_since": "2026-12-09"}]).encode())
    assert [(str(v["UID"]), str(v.get("STATUS"))) for v in cal.walk("VEVENT")] == [
        ("akademik-13101@boun.app", "None"),
        ("akademik-13102@boun.app", "CANCELLED"),
    ]


def test_ics_escapes_text_and_keeps_uids_stable_when_a_title_changes():
    e = {"title": "Kayıt; ders seçimi, onay", "start": "2027-02-01", "end": "2027-02-05", "url": "https://x/a/13101"}
    renamed = {**e, "title": "Kayıt dönemi"}
    feed, again = academic.ics([e]), academic.ics([renamed])
    assert "SUMMARY:Kayıt\\; ders seçimi\\, onay" in unfold(feed)
    assert "UID:akademik-13101@boun.app" in unfold(feed)
    assert "UID:akademik-13101@boun.app" in unfold(again)


def test_a_line_break_in_the_sources_link_or_category_adds_no_line_to_the_feed():
    # The schema's uri check lets a line break through (urlsplit drops it), and
    # URL and a bare \r are not escaped as TEXT is.
    item = {"adi": "Kayıt", "start_date": "2027-02-01 03:00:00", "end_date": "2027-02-01 23:59:00",
            "link": "https://x/a/1\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:sahte", "kategoriadi": "Lisans\rSUMMARY:sahte"}
    lines = [part for line in unfold(academic.ics([academic.event(item)])) for part in re.split(r"[\r\n]", line)]
    assert lines.count("BEGIN:VEVENT") == 1
    assert [x for x in lines if x.startswith("SUMMARY")] == ["SUMMARY:Kayıt"]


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


def test_the_academic_year_runs_from_september_by_the_end_date():
    # By the end, so a date not over yet is in the current academic year's file or a later one.
    assert academic.academic_year({"start": "2014-09-22", "end": "2014-09-22"}) == 2014
    assert academic.academic_year({"start": "2015-08-31", "end": "2015-08-31"}) == 2014
    assert academic.academic_year({"start": "2026-08-25", "end": "2026-09-05"}) == 2026
