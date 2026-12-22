"""The RSS feeds, sinebu.ics and the yearly CSV files: what other students' readers, bots
and spreadsheets get from boun.app.

They are made at deploy time from the published files, so a mistake here
reaches every subscriber without any day file being wrong. And since
GitHub Actions may not deploy for days, they must follow from the data alone,
never from the day the deploy ran.
"""

import csv
import datetime
import email.utils
import io
import json
import xml.etree.ElementTree as ET

import pytest

from job import academic, feeds
from job.files import Store


def menu_day(date, lunch=True, dinner=True, breakfast=False):
    meals = {}
    if breakfast:
        meals["breakfast"] = {"standard": ["9"]}
    if lunch:
        meals["lunch"] = {"standard": ["1", "2", "3"], "vegan": ["1", "4"]}
    if dinner:
        meals["dinner"] = {"standard": ["5"]}
    return {
        "date": date,
        "origin": "yemekhane",
        "meals": meals,
        "dishes": {
            "1": {"name": "Mercimek Çorba", "category": "soup", "kcal": 160},
            "2": {"name": "Et Haşlama", "category": "main", "kcal": 410},
            "3": {"name": "Ayran, büyük", "category": "extra"},  # a comma inside a name
            "4": {"name": "Ispanak & Pirinç", "category": "main"},  # markup-like text
            "5": {"name": "İzmir Köfte", "category": "main"},
            "9": {"name": "Simit", "category": "extra"},
        },
    }


def days(*dated):
    return {d["date"]: d for d in dated}


def items(text):
    root = ET.fromstring(text)
    return root.find("channel").findall("item")


def test_feed_covers_every_day_of_the_latest_two_months_in_the_data_newest_first():
    data = days(menu_day("2026-10-30"),  # an older month: its history is in the JSON files
                *(menu_day(f"2026-11-{d:02d}") for d in range(1, 31)),
                *(menu_day(f"2026-12-{d:02d}") for d in range(1, 31)),
                menu_day("2026-12-31", lunch=False, dinner=False, breakfast=True))  # nothing to show
    links = [i.findtext("link") for i in items(feeds.rss(data))]
    assert links[0] == "https://boun.app/menu/?date=2026-12-30"
    assert links[-1] == "https://boun.app/menu/?date=2026-11-01"
    assert len(links) == 60


def test_feed_item_is_one_day_in_turkish_with_both_meals_and_escaped_names():
    (item,) = items(feeds.rss(days(menu_day("2026-12-08"))))
    assert item.findtext("title") == "8 Aralık 2026 Salı"
    assert item.findtext("guid") == item.findtext("link")
    assert item.findtext("pubDate") == "Tue, 08 Dec 2026 00:00:00 +0300"
    # The description is HTML a reader renders: a dish name must not become markup.
    assert item.findtext("description") == (
        "<p><strong>Öğle</strong><br>Mercimek Çorba<br>Et Haşlama (Alternatif: Ispanak &amp; Pirinç)<br>Ayran, büyük</p>"
        "<p><strong>Akşam</strong><br>İzmir Köfte</p>"
    )


def test_feed_skips_a_day_with_only_breakfast():
    data = days(menu_day("2026-12-08", lunch=False, dinner=False, breakfast=True), menu_day("2026-12-09"))
    assert [i.findtext("title") for i in items(feeds.rss(data))] == ["9 Aralık 2026 Çarşamba"]


def test_feed_names_each_dish_as_the_app_does_and_falls_back_to_the_menus_name():
    # The menu writes "Mercimek Çorba"; the app and the channel show the dish
    # group's "Mercimek Çorbası". A dish the catalog lacks keeps its own name.
    (item,) = items(feeds.rss(days(menu_day("2026-12-08")), CATALOG))
    assert item.findtext("description").startswith(
        "<p><strong>Öğle</strong><br>Mercimek Çorbası<br>Et Haşlama (Alternatif: Ispanak &amp; Pirinç)<br>")


def test_feed_names_itself_for_readers_that_check():
    channel = ET.fromstring(feeds.rss({})).find("channel")
    assert channel.findtext("language") == "tr"
    self_link = channel.find("{http://www.w3.org/2005/Atom}link")
    assert self_link.get("href") == "https://boun.app/api/v2/menu.rss" and self_link.get("rel") == "self"


CATALOG = {
    "dishes": {
        "1": {"name": "Mercimek Çorba", "display_name": "Mercimek Çorbası", "name_en": "Lentil Soup",
              "category": "soup", "first_served": "2019-01-02", "last_served": "2026-12-08", "times_served": 3},
    },
    "aliases": {"legacy:corbalar/mercimek-corba": "1"},
}
ARCHIVE_DAY = {
    "date": "2019-01-02",
    "origin": "archive:YemekOcak",
    "meals": {"lunch": {"standard": ["legacy:corbalar/mercimek-corba"], "vegetarian": ["name:nohut"]}},
    "dishes": {
        "legacy:corbalar/mercimek-corba": {"name": "Mercimek Çorbası", "category": "soup"},
        "name:nohut": {"name": "Nohut", "category": "main"},
    },
}


def read_csv(data):
    assert data.startswith(b"\xef\xbb\xbf")  # the BOM: without it Excel shows "Ã‡orba"
    return list(csv.reader(io.StringIO(data[3:].decode("utf-8"), newline="")))


def test_csv_has_one_file_per_year_and_a_row_per_dish_of_each_variant():
    files = feeds.csv_files(days(ARCHIVE_DAY, menu_day("2026-12-08", breakfast=True)), CATALOG)
    assert sorted(files) == ["2019", "2026"]
    rows = read_csv(files["2026"])
    assert rows[0] == ["date", "meal", "variant", "category", "name", "name_en", "kcal", "dish_id", "display_name"]
    assert [r[1:3] + [r[7]] for r in rows[1:]] == [
        ["breakfast", "standard", "9"],
        ["lunch", "standard", "1"], ["lunch", "standard", "2"], ["lunch", "standard", "3"],
        ["lunch", "vegan", "1"], ["lunch", "vegan", "4"],
        ["dinner", "standard", "5"],
    ]
    assert rows[1 + 3] == ["2026-12-08", "lunch", "standard", "extra", "Ayran, büyük", "", "", "3", "Ayran, büyük"]


def test_csv_keeps_the_menus_name_where_it_was_and_adds_the_display_name_last():
    # Spreadsheets built on the files read columns by position: the first eight
    # stay as they were, "name" as the day file has it, and the name the app
    # shows comes after them.
    rows = read_csv(feeds.csv_files(days(menu_day("2026-12-08")), CATALOG)["2026"])
    assert rows[0][:8] == ["date", "meal", "variant", "category", "name", "name_en", "kcal", "dish_id"]
    assert rows[1] == ["2026-12-08", "lunch", "standard", "soup", "Mercimek Çorba", "Lentil Soup", "160", "1",
                       "Mercimek Çorbası"]


def test_csv_counts_a_renumbered_dish_under_its_current_id_with_the_name_of_that_day():
    rows = read_csv(feeds.csv_files(days(ARCHIVE_DAY), CATALOG)["2019"])
    assert rows[1] == ["2019-01-02", "lunch", "standard", "soup", "Mercimek Çorbası", "Lentil Soup", "", "1",
                       "Mercimek Çorbası"]
    assert rows[2] == ["2019-01-02", "lunch", "vegetarian", "main", "Nohut", "", "", "name:nohut", "Nohut"]




# events.rss, announcements.rss and films.rss: what a feed reader or a Slack
# or Discord RSS bot shows for the calendar, the cafeteria's notices and SineBU.


def rss_items_checked(text):
    """The items of an RSS 2.0 document, after the checks a strict reader makes:
    well-formed XML, the channel's required elements, a title or description
    and a unique guid on every item, and an RFC 822 pubDate with its offset."""
    root = ET.fromstring(text)
    assert root.tag == "rss" and root.get("version") == "2.0"
    channel = root.find("channel")
    assert all(channel.findtext(tag) for tag in ("title", "link", "description"))
    found = channel.findall("item")
    guids = [i.findtext("guid") for i in found]
    assert len(set(guids)) == len(guids)
    for i in found:
        assert i.findtext("title") or i.findtext("description")
        assert email.utils.parsedate_to_datetime(i.findtext("pubDate")).tzinfo is not None
    return found


EVENTS = {
    "source": {"tr": "https://takvim.bogazici.edu.tr/tr", "en": "https://takvim.bogazici.edu.tr/en"},
    "events": [
        {
            "title": {"tr": "Romantik İzler", "en": "Romantic Traces"},
            "start": "2026-12-09T19:30:00+03:00",
            "end": "2026-12-09T21:00:00+03:00",
            "place": "Albert Long Hall",
            "url": {"tr": "https://takvim.bogazici.edu.tr/tr/events/bu/romantik-izler/16873",
                    "en": "https://takvim.bogazici.edu.tr/en/events/bu/romantic-traces/16874"},
        },
        {
            "title": {"en": "Spring Festival"},
            "start": "2026-12-10T10:00:00+03:00",
            "end": "2026-12-12T17:00:00+03:00",
            "url": {"en": "https://takvim.bogazici.edu.tr/en/events/bu/spring-festival/16900"},
        },
    ],
}


def test_events_feed_has_an_item_per_event_linked_to_its_official_page_in_turkish_first():
    first, second = rss_items_checked(feeds.events_rss(EVENTS))
    assert first.findtext("title") == "Romantik İzler"
    assert first.findtext("link") == first.findtext("guid") == EVENTS["events"][0]["url"]["tr"]
    assert first.findtext("pubDate") == "Wed, 09 Dec 2026 19:30:00 +0300"
    assert first.findtext("description") == (
        "<p>9 Aralık 2026 Çarşamba 19:30–21:00<br>Albert Long Hall</p><p lang=\"en\">Romantic Traces</p>"
    )
    # An event the calendar has only in English is still listed, in English.
    assert second.findtext("title") == "Spring Festival"
    assert second.findtext("guid") == EVENTS["events"][1]["url"]["en"]
    assert second.findtext("description") == "<p>10 Aralık 2026 Perşembe 10:00 – 12 Aralık 2026 Cumartesi 17:00</p>"


def test_events_feed_without_events_is_still_a_valid_feed():
    assert rss_items_checked(feeds.events_rss({**EVENTS, "events": []})) == []


ANNOUNCEMENTS = {
    "source": "https://yemekhane.bogazici.edu.tr/tr/site/announcements",
    "announcements": [
        {"id": "8981", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/kiosk/8981",
         "title": "Güney Kampüs Kiosk Büfe", "date": "2026-11-13", "first_seen": "2026-12-07",
         "body": "Paket yemek <yeni> & ucuz.\nBilginize sunar, iyi günler dileriz."},
        {"id": "8638", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/afis/8638",
         "title": "Afiş", "date": "2026-11-11", "first_seen": "2026-12-07", "body": ""},
    ],
}


def test_announcements_feed_dates_each_by_the_site_and_keeps_its_text_as_text():
    first, picture = rss_items_checked(feeds.announcements_rss(ANNOUNCEMENTS))
    assert first.findtext("guid") == first.findtext("link") == ANNOUNCEMENTS["announcements"][0]["url"]
    # The site's date, not the day the job first read it: a reader orders by it.
    assert first.findtext("pubDate") == "Fri, 13 Nov 2026 00:00:00 +0300"
    assert first.findtext("description") == (
        "<p>Paket yemek &lt;yeni&gt; &amp; ucuz.<br>Bilginize sunar, iyi günler dileriz.</p>"
    )
    # A picture-only announcement has its title and link, and no empty paragraph.
    assert picture.find("description") is None


def test_a_control_character_pasted_into_a_title_does_not_break_the_feed():
    # ElementTree writes \x02 as it is, and then no reader can parse the feed:
    # every announcement would be gone from it, not only this one.
    odd = {**ANNOUNCEMENTS["announcements"][0], "title": "Yılbaşı \x02menüsü 🎄", "body": "bir\x0b\niki\uffff"}
    item = rss_items_checked(feeds.announcements_rss({**ANNOUNCEMENTS, "announcements": [odd]}))[0]
    assert item.findtext("title") == "Yılbaşı menüsü 🎄"
    assert item.findtext("description") == "<p>bir<br>iki</p>"


def cinema_month(month, *screenings):
    return {"month": month, "origin": "sinebu", "screenings": [
        {"date": d, "time": t, "title": title} for d, t, title in screenings]}


FILMS = {
    "KEFARET / ATONEMENT": {
        "sinebu": {"directors": ["Reed Van Dyk"], "minutes": 118, "year": 2026},
        "tmdb": {"checked": "2026-12-07", "overview": {"tr": "Bir aile & bir asker.", "en": "A family."}},
    },
}


def test_films_feed_has_one_item_per_film_of_a_month_with_all_its_screenings():
    months = [
        cinema_month("2026-10", ("2026-10-10", "19:00", "AKIRA")),  # before the latest two months
        cinema_month("2026-11", ("2026-11-24", "19:00", "AKIRA")),
        cinema_month("2026-12",
                     ("2026-12-09", "21:30", "KEFARET / ATONEMENT"),
                     ("2026-12-02", "19:00", "KEFARET / ATONEMENT"),
                     ("2026-12-04", "19:00", "AKIRA")),
    ]
    found = rss_items_checked(feeds.films_rss(months, FILMS))
    # Newest first by first screening; AKIRA's November and December runs are two items.
    assert [(i.findtext("title"), i.findtext("guid")) for i in found] == [
        ("AKIRA", "sinebu:2026-12:AKIRA"),
        ("KEFARET / ATONEMENT", "sinebu:2026-12:KEFARET / ATONEMENT"),
        ("AKIRA", "sinebu:2026-11:AKIRA"),
    ]
    kefaret = found[1]
    assert kefaret.find("guid").get("isPermaLink") == "false"
    assert kefaret.findtext("pubDate") == "Wed, 02 Dec 2026 19:00:00 +0300"
    assert kefaret.findtext("description") == (
        "<p>Yönetmen: Reed Van Dyk · 2026 · 118 dk</p>"
        "<p>Bir aile &amp; bir asker. (Özet: TMDB)</p>"
        "<p><strong>Gösterimler</strong><br>2 Aralık Çarşamba 19:00<br>9 Aralık Çarşamba 21:30</p>"
    )
    # A film films.json does not know yet still gets its screenings.
    assert found[0].findtext("description") == "<p><strong>Gösterimler</strong><br>4 Aralık Cuma 19:00</p>"


def test_films_feed_guid_does_not_change_when_the_program_grows():
    before = cinema_month("2026-12", ("2026-12-04", "19:00", "AKIRA"))
    after = cinema_month("2026-12", ("2026-12-04", "19:00", "AKIRA"), ("2026-12-11", "16:00", "AKIRA"))
    (a,) = rss_items_checked(feeds.films_rss([before], {}))
    (b,) = rss_items_checked(feeds.films_rss([after], {}))
    assert a.findtext("guid") == b.findtext("guid")


def test_main_makes_every_feed_it_has_data_for_and_then_fails_loudly(tmp_path):
    store = Store(tmp_path)
    store.write("days/2026/2026-12-08.json", menu_day("2026-12-08"), "day.schema.json")
    store.write("dishes.json", CATALOG, "dishes.schema.json")
    store.write("announcements.json", ANNOUNCEMENTS, "announcements.schema.json")
    store.write("cinema/2026-12.json", cinema_month("2026-12", ("2026-12-04", "19:00", "AKIRA")), "cinema.schema.json")
    store.write("films.json", {"films": FILMS}, "films.schema.json")
    # events.json is missing: its feed alone is not made, and the run says so.
    try:
        feeds.main(tmp_path)
    except SystemExit as exit:
        assert "events.rss (events.json is missing)" in str(exit)
        assert "events.ics (events.json is missing)" in str(exit)
    else:
        raise AssertionError("main() should fail when a feed's file is missing")
    assert not (tmp_path / "events.rss").exists()
    assert not (tmp_path / "events.ics").exists()
    for name in ("menu.rss", "announcements.rss", "films.rss"):
        rss_items_checked((tmp_path / name).read_text(encoding="utf-8"))
    assert list(calendar_events((tmp_path / "sinebu.ics").read_text(encoding="utf-8", newline=""))) == [
        "sinebu-20261204-1900-akira@boun.app"]


def test_main_writes_every_file_into_the_published_folder(tmp_path):
    store = Store(tmp_path)
    for d in (ARCHIVE_DAY, menu_day("2026-12-08")):
        store.write(f"days/{d['date'][:4]}/{d['date']}.json", d, "day.schema.json")
    store.write("dishes.json", CATALOG, "dishes.schema.json")
    store.write("events.json", EVENTS, "events.schema.json")
    store.write("announcements.json", ANNOUNCEMENTS, "announcements.schema.json")
    store.write("cinema/2026-12.json", cinema_month("2026-12", ("2026-12-04", "19:00", "AKIRA")), "cinema.schema.json")
    store.write("films.json", {"films": FILMS}, "films.schema.json")
    store.write("academic.json", ACADEMIC, "academic.schema.json")
    assert feeds.main(tmp_path) == 0
    assert len(items((tmp_path / "menu.rss").read_text(encoding="utf-8"))) == 2
    assert not (tmp_path / "today.txt").exists()
    assert sorted(p.name for p in (tmp_path / "csv").iterdir()) == ["2019.csv", "2026.csv"]
    for name, count in (("events.rss", 2), ("announcements.rss", 2), ("films.rss", 1)):
        assert len(rss_items_checked((tmp_path / name).read_text(encoding="utf-8"))) == count
    assert len(calendar_events((tmp_path / "events.ics").read_text(encoding="utf-8", newline=""))) == 2
    # academic-all.ics: every year, for those who want the history the 2-year academic.ics leaves out.
    assert len(calendar_events((tmp_path / "academic-all.ics").read_text(encoding="utf-8", newline=""))) == 5
    assert sorted(p.name for p in (tmp_path / "academic").iterdir()) == ["2014-2015.json", "2025-2026.json", "2026-2027.json", "index.json"]


def academic_entry(id, start, end=None, **more):
    return {"title": f"Tarih {id}", "start": start, "end": end or start, "url": f"https://x/a/{id}", "first_seen": "2026-12-07", **more}


ACADEMIC = {
    "source": "https://akademiktakvim.bogazici.edu.tr/",
    "events": [
        academic_entry("1", "2014-09-22", origin="import"),
        academic_entry("2", "2025-08-25", "2025-09-05", origin="import"),  # ends in September: the next year's
        academic_entry("3", "2026-02-16", origin="import"),
        academic_entry("4", "2026-12-11"),
        academic_entry("5", "2026-12-14", gone_since="2026-12-09"),
    ],
}


def test_academic_json_is_split_by_academic_year_for_the_app(tmp_path):
    # The app loads this year's file, not the history since 2014 (about 50 KB gzipped).
    files = feeds.academic_files(ACADEMIC)
    docs = {name: json.loads(data) for name, data in files.items()}
    assert docs["academic/index.json"]["years"] == [{"year": "2014-2015", "events": 1}, {"year": "2025-2026", "events": 2},
                                                    {"year": "2026-2027", "events": 2}]
    assert [e["url"][-1] for e in docs["academic/2025-2026.json"]["events"]] == ["2", "3"]
    assert docs["academic/2026-2027.json"]["events"] == ACADEMIC["events"][3:]
    # Every entry lands in exactly one year file, shaped as academic.json and valid against its schema.
    assert sum(len(d["events"]) for n, d in docs.items() if n != "academic/index.json") == len(ACADEMIC["events"])
    store = Store(tmp_path)
    for name, doc in docs.items():
        store.check(name, doc, "academic-index.schema.json" if name.endswith("index.json") else "academic.schema.json")


def test_academic_ics_holds_the_latest_two_academic_years_of_the_data():
    # The data's latest year, not the build's date, sets the window: 2026-2027 and 2025-2026 here.
    window = calendar_events(academic.ics(academic.feed_events(ACADEMIC["events"])))
    assert sorted(window) == ["akademik-2@boun.app", "akademik-3@boun.app", "akademik-4@boun.app", "akademik-5@boun.app"]
    assert str(window["akademik-5@boun.app"]["STATUS"]) == "CANCELLED"


def calendar_events(text):
    """A calendar feed read by a real iCalendar parser, as calendar apps would: {UID: event}."""
    import icalendar

    raw = text.encode("utf-8")
    assert all(len(line) <= 75 for line in raw.split(b"\r\n")), "RFC 5545 folds lines at 75 octets"
    assert b"\n" not in raw.replace(b"\r\n", b""), "RFC 5545 ends every line with CRLF"
    cal = icalendar.Calendar.from_ical(raw)
    events = {str(e["UID"]): e for e in cal.walk("VEVENT")}
    assert len(events) == len(cal.walk("VEVENT")), "every event has its own UID"
    return events


def test_sinebu_calendar_puts_each_screening_at_istanbul_time_for_its_runtime():
    months = [cinema_month("2026-12",
                           ("2026-12-02", "19:00", "KEFARET / ATONEMENT"),
                           ("2026-12-04", "21:30", "AKIRA"))]
    months[0]["screenings"].append({"date": "2026-12-05", "time": "13:30", "title": "AKIRA", "minutes": 125})
    events = calendar_events(feeds.sinebu_ics(months, FILMS))
    kefaret = events["sinebu-20261202-1900-kefaret-atonement@boun.app"]
    # 19:00 in Istanbul is 16:00 UTC whatever zone the reader's phone is in.
    assert kefaret.decoded("DTSTART").astimezone(datetime.UTC) == datetime.datetime(2026, 12, 2, 16, 0, tzinfo=datetime.UTC)
    assert kefaret["DTSTART"].params["TZID"] == "Europe/Istanbul"
    # The runtime films.json knows (118 minutes), the program's own when it gives one,
    # and two hours for a film nobody gave a runtime for.
    assert kefaret.decoded("DTEND") - kefaret.decoded("DTSTART") == datetime.timedelta(minutes=118)
    assert (events["sinebu-20261205-1330-akira@boun.app"].decoded("DTEND").hour,
            events["sinebu-20261205-1330-akira@boun.app"].decoded("DTEND").minute) == (15, 35)
    akira = events["sinebu-20261204-2130-akira@boun.app"]
    assert akira.decoded("DTEND") - akira.decoded("DTSTART") == datetime.timedelta(hours=2)
    assert str(kefaret["SUMMARY"]) == "SineBU: KEFARET / ATONEMENT"
    assert "Kuzey Kampüs" in str(kefaret["LOCATION"])
    assert str(kefaret["DESCRIPTION"]) == "Yönetmen: Reed Van Dyk · 2026 · 118 dk\nhttps://boun.app/campus/"


def test_sinebu_calendar_gives_a_day_without_times_as_one_all_day_event_per_film():
    # The 2019 programs list days, not times, and sometimes the same film twice a day:
    # two identical events would only say twice that nobody knows when.
    months = [{"month": "2019-05", "origin": "archive:cati", "screenings": [
        {"date": "2019-05-17", "title": "YUVA", "minutes": 119},
        {"date": "2019-05-17", "title": "YUVA", "minutes": 119},
        {"date": "2019-05-18", "title": "YUVA", "minutes": 119},
    ]}]
    events = calendar_events(feeds.sinebu_ics(months, {}))
    assert sorted(events) == ["sinebu-20190517-yuva@boun.app", "sinebu-20190518-yuva@boun.app"]
    day = events["sinebu-20190517-yuva@boun.app"]
    assert day.decoded("DTSTART") == datetime.date(2019, 5, 17)
    assert day.decoded("DTEND") == datetime.date(2019, 5, 18)  # exclusive: one day
    assert str(day["DESCRIPTION"]).startswith("2 gösterim; saatleri programda yok.")
    assert str(events["sinebu-20190518-yuva@boun.app"]["DESCRIPTION"]).startswith("Saati programda yok.")


def test_sinebu_calendar_keeps_an_events_uid_when_the_program_grows():
    # A subscribed calendar matches events by UID: a changed UID would show a screening twice.
    before = cinema_month("2026-12", ("2026-12-04", "19:00", "AKIRA"))
    after = cinema_month("2026-12", ("2026-12-01", "16:00", "KEFARET / ATONEMENT"), ("2026-12-04", "19:00", "AKIRA"))
    assert set(calendar_events(feeds.sinebu_ics([before], {}))) < set(calendar_events(feeds.sinebu_ics([after], FILMS)))


def test_sinebu_calendar_refuses_a_date_before_istanbuls_fixed_offset():
    # The VTIMEZONE says UTC+3 always, which is true only from 2016-09-07.
    month = cinema_month("2016-03", ("2016-03-27", "19:00", "AKIRA"))
    with pytest.raises(ValueError, match="2016-03-27"):
        feeds.sinebu_ics([month], {})


def test_sinebu_slug_matches_the_apps_for_turkish_titles():
    # lib/calendar.ts builds the same UID for a single screening; calendar.test.ts checks these too.
    assert feeds.slug("KEFARET / ATONEMENT") == "kefaret-atonement"
    assert feeds.slug("GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK") == "gunesin-altinda-yeni-bir-sey-yok"
    assert feeds.slug("L’IMMENSITA / UÇSUZ BUCAKSIZ") == "l-immensita-ucsuz-bucaksiz"


def test_events_calendar_puts_each_event_at_istanbul_time_named_by_its_official_page():
    events = calendar_events(feeds.events_ics(EVENTS))
    assert list(events) == ["etkinlik-16873@boun.app", "etkinlik-16900@boun.app"]
    concert = events["etkinlik-16873@boun.app"]
    # 19:30 in Istanbul is 16:30 UTC whatever zone the reader's phone is in.
    assert concert.decoded("DTSTART").astimezone(datetime.UTC) == datetime.datetime(2026, 12, 9, 16, 30, tzinfo=datetime.UTC)
    assert concert["DTSTART"].params["TZID"] == "Europe/Istanbul"
    assert concert.decoded("DTEND") - concert.decoded("DTSTART") == datetime.timedelta(minutes=90)
    # The calendar's Turkish title first; the English one, where it has one, in the description.
    assert str(concert["SUMMARY"]) == "Romantik İzler"
    assert str(concert["LOCATION"]) == "Albert Long Hall"
    assert str(concert["DESCRIPTION"]) == f"Romantic Traces\n{EVENTS['events'][0]['url']['tr']}"
    assert str(concert["URL"]) == EVENTS["events"][0]["url"]["tr"]
    # A timed event over three days keeps its hours: from 10:00 on the first day to 17:00 on the last.
    festival = events["etkinlik-16900@boun.app"]
    assert (festival.decoded("DTSTART").isoformat(), festival.decoded("DTEND").isoformat()) == (
        "2026-12-10T10:00:00+03:00", "2026-12-12T17:00:00+03:00")
    assert str(festival["SUMMARY"]) == "Spring Festival"
    assert "LOCATION" not in festival


def calendar_event(**fields):
    return {"title": {"tr": "Bahar Şenliği"}, "url": {"tr": "https://takvim.bogazici.edu.tr/tr/events/bu/bahar-senligi/17001"}, **fields}


def test_events_calendar_makes_a_day_long_entry_an_all_day_event_with_an_exclusive_end():
    doc = {**EVENTS, "events": [
        # The CMS's day-long entry: midnight to 23:59, here over three days.
        calendar_event(start="2027-05-04T00:00:00+03:00", end="2027-05-06T23:59:59+03:00"),
        # The same with the start at 03:00, the academic calendar's UTC midnight, on one day.
        calendar_event(start="2027-05-10T03:00:00+03:00", end="2027-05-10T23:59:00+03:00",
                       url={"tr": "https://takvim.bogazici.edu.tr/tr/events/bu/kariyer/17002"}),
        # Midnight to the evening is a time, not a whole day.
        calendar_event(start="2027-05-11T00:00:00+03:00", end="2027-05-11T18:00:00+03:00",
                       url={"tr": "https://takvim.bogazici.edu.tr/tr/events/bu/gece/17003"}),
        # No end (the calendar's end came before the start): an event at its start time.
        calendar_event(start="2027-05-12T19:00:00+03:00", url={"tr": "https://takvim.bogazici.edu.tr/tr/events/bu/konser/17004"}),
    ]}
    events = calendar_events(feeds.events_ics(doc))
    festival, career, night, concert = (events[f"etkinlik-{n}@boun.app"] for n in (17001, 17002, 17003, 17004))
    assert (festival.decoded("DTSTART"), festival.decoded("DTEND")) == (datetime.date(2027, 5, 4), datetime.date(2027, 5, 7))
    assert (career.decoded("DTSTART"), career.decoded("DTEND")) == (datetime.date(2027, 5, 10), datetime.date(2027, 5, 11))
    # Shown beside the day's other plans, as academic.ics's dates, rather than as busy.
    assert str(festival["TRANSP"]) == "TRANSPARENT" and "TRANSP" not in night
    assert isinstance(night.decoded("DTSTART"), datetime.datetime)
    assert night.decoded("DTEND") - night.decoded("DTSTART") == datetime.timedelta(hours=18)
    assert concert.decoded("DTSTART").hour == 19 and "DTEND" not in concert
    assert feeds.event_all_day(doc["events"][0]) and not feeds.event_all_day(doc["events"][2])


def test_events_calendar_keeps_an_events_uid_when_its_title_changes_or_the_list_grows():
    # A subscribed calendar matches events by UID: a changed UID would show an event twice.
    first = calendar_event(start="2027-05-04T19:00:00+03:00")
    renamed = {**first, "title": {"tr": "Bahar Şenliği 2027", "en": "Spring Festival 2027"}}
    grown = [calendar_event(start="2027-05-01T10:00:00+03:00", url={"tr": "https://takvim.bogazici.edu.tr/tr/events/bu/a/16990"}), renamed]
    assert set(calendar_events(feeds.events_ics({**EVENTS, "events": [first]}))) < set(
        calendar_events(feeds.events_ics({**EVENTS, "events": grown})))
    # The Turkish page names an event the calendar has in both languages; a page without an id, its path.
    assert feeds.event_uid(EVENTS["events"][0]) == "etkinlik-16873@boun.app"
    assert feeds.event_uid(calendar_event(url={"en": "https://takvim.bogazici.edu.tr/en/events/bu/Open-Day"})) == "etkinlik-bu-open-day@boun.app"


def test_events_calendar_escapes_text_and_folds_long_turkish_lines():
    title = "Söyleşi: Şehir, deniz; ve İstanbul'un ağaçları üzerine uzun bir başlık ğğğğğğğğğğğğğğğğ"
    doc = {**EVENTS, "events": [calendar_event(start="2027-05-04T19:00:00+03:00", title={"tr": title}, place="Kuzey Kampüs, Albert Long Hall")]}
    feed = feeds.events_ics(doc)
    assert "SUMMARY:Söyleşi: Şehir\\, deniz\\; ve" in feed.replace("\r\n ", "")
    (event,) = calendar_events(feed).values()
    assert str(event["SUMMARY"]) == title
    assert str(event["LOCATION"]) == "Kuzey Kampüs, Albert Long Hall"


def test_events_calendar_without_events_is_still_a_valid_calendar():
    import icalendar

    feed = feeds.events_ics({**EVENTS, "events": []})
    assert calendar_events(feed) == {}
    cal = icalendar.Calendar.from_ical(feed.encode())
    assert str(cal["X-WR-TIMEZONE"]) == "Europe/Istanbul"
    assert [str(z["TZID"]) for z in cal.walk("VTIMEZONE")] == ["Europe/Istanbul"]
