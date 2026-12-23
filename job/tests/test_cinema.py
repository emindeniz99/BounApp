"""The cinema files must show what SineBU actually screens, and keep history.

The fixture is the program SineBU published for 2026-11-20 to 2026-12-16
(Program_Kasim_Aralik_2026_SineBU_v2.xlsx). Its days and times were checked
against SineBU's printed poster for the same weeks (afis kasım 2026.pdf).
"""

import datetime
import zipfile
from io import BytesIO

import pytest

from job import cinema
from job.tests.fakes import PROGRAM_FILE, TODAY, fixture


@pytest.fixture(scope="module")
def program():
    return cinema.parse(fixture("sinebu_program_2026-11_12.xlsx"), TODAY)


def xlsx(rows):
    """A minimal spreadsheet from {"A1": value}, strings inline, numbers as numbers."""
    cells = "".join(
        f'<c r="{ref}"><v>{v}</v></c>'
        if isinstance(v, (int, float))
        else f'<c r="{ref}" t="inlineStr"><is><t>{v}</t></is></c>'
        for ref, v in rows.items()
    )
    sheet = (
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"<sheetData><row>{cells}</row></sheetData></worksheet>"
    )
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("xl/worksheets/sheet1.xml", sheet)
    return buf.getvalue()


def test_weekend_day_has_the_four_shows_on_the_poster(program):
    assert cinema.screenings(datetime.date(2026, 12, 13), program[datetime.date(2026, 12, 13)]) == [
        {"date": "2026-12-13", "time": "13:15", "title": "BURUK NOEL / BITTER CHRISTMAS"},
        {"date": "2026-12-13", "time": "16:00", "title": "DEVRİNİN ADAMI / A MAN OF HIS TIME"},
        {"date": "2026-12-13", "time": "18:45", "title": "BURUK NOEL / BITTER CHRISTMAS"},
        {"date": "2026-12-13", "time": "21:30", "title": "DEVRİNİN ADAMI / A MAN OF HIS TIME"},
    ]


def test_weekday_without_an_afternoon_show_lists_only_real_screenings(program):
    shows = cinema.screenings(datetime.date(2026, 12, 7), program[datetime.date(2026, 12, 7)])
    assert [(s["time"], s["title"]) for s in shows] == [
        ("16:15", "AKIRA"),
        ("19:00", "EN SEVDİĞİM / THE BELOVED"),
        ("21:30", "AKIRA"),
    ]


def test_each_week_keeps_its_own_show_times(program):
    # The last week starts 15 minutes earlier; a fixed 13:30 would be wrong.
    assert list(program[datetime.date(2026, 12, 6)]) == ["13:30", "16:15", "19:00", "21:30"]
    assert list(program[datetime.date(2026, 12, 12)]) == ["13:15", "16:00", "18:45", "21:30"]


def test_whole_program_is_read_and_closed_days_stay_empty(program):
    assert (min(program), max(program), len(program)) == (datetime.date(2026, 11, 20), datetime.date(2026, 12, 16), 20)
    assert sum(film != "-" for shows in program.values() for film in shows.values()) == 68
    assert datetime.date(2026, 11, 24) not in program  # Tuesdays and Thursdays have no shows


def test_side_table_of_distributors_is_not_taken_as_films(program):
    films = {film for shows in program.values() for film in shows.values()}
    assert not {f for f in films if "SEÇKİ" in f or f in {"Henüz yok", "YÜKLÜ", "VAR", "Yok", "DCP"}}


def test_runtime_in_the_title_becomes_minutes():
    # Programs of 2019-2023 wrote "THE INNOCENT / MASUM (98')".
    assert cinema.screenings(datetime.date(2027, 1, 9), {"21:30": "THE INNOCENT / MASUM (98')", "13:30": "-"}) == [
        {"date": "2027-01-09", "time": "21:30", "title": "THE INNOCENT / MASUM", "minutes": 98}
    ]


def test_reads_a_hand_made_sheet_with_another_layout():
    # Text dates and times, the first time above the date column, and a note
    # row: the shapes a hand-edited sheet drifts into between programs.
    data = xlsx(
        {
            "A1": "SineBU Ocak Programı",
            "A2": "13:30",
            "C2": "16.15",
            "D2": "19:00",
            "E2": "21:30",
            "A3": "09.01.2027 Cumartesi",
            "B3": "FİLM A",
            "C3": "FİLM B",
            "D3": "FİLM A",
            "E3": "FİLM B",
            "A4": "11 Ocak Pazartesi",
            "C4": "FİLM B",
            "D4": "-",
            "E4": "FİLM A",
            "G4": "KDM 5 Ocak - 12 Ocak",
        }
    )
    assert cinema.parse(data, datetime.date(2026, 12, 30)) == {
        datetime.date(2027, 1, 9): {"13:30": "FİLM A", "16:15": "FİLM B", "19:00": "FİLM A", "21:30": "FİLM B"},
        datetime.date(2027, 1, 11): {"13:30": "-", "16:15": "FİLM B", "19:00": "-", "21:30": "FİLM A"},
    }


def test_a_date_without_a_year_is_the_nearest_one_across_new_year_and_on_leap_day():
    december, january = datetime.date(2026, 12, 29), datetime.date(2027, 1, 3)
    assert cinema.show_date("2 Ocak Cumartesi", december) == datetime.date(2027, 1, 2)
    assert cinema.show_date("30 Aralık Çarşamba", january) == datetime.date(2026, 12, 30)
    # 29 February failed the whole program: the years around 2028 have none.
    assert cinema.show_date("29 Şubat Salı", datetime.date(2028, 2, 20)) == datetime.date(2028, 2, 29)


def test_unreadable_program_fails_instead_of_writing_nothing():
    pages = {
        cinema.PROGRAM_PAGE: b'<a href="https://mediastore.example/Program.xlsx">Program</a>',
        "https://mediastore.example/Program.xlsx": xlsx({"A1": "Program yakında"}),
    }
    with pytest.raises(ValueError, match="no screenings"):
        cinema.fetch_program(pages.__getitem__, TODAY)


def test_page_without_a_program_file_is_not_an_error():
    # Between programs (summer) the page may list no spreadsheet at all.
    assert cinema.fetch_program({cinema.PROGRAM_PAGE: "<p>Yaz arası</p>".encode()}.__getitem__, TODAY) == {}


def test_a_link_with_a_space_or_a_turkish_letter_can_be_requested():
    # SineBU names each file after its months; the next is January and February's
    # (Şubat). urllib raises on such a link before it asks the server.
    page = '<a href="/f/Program Ocak Şubat 2027.xlsx">x</a> <a href="/f/a%20b.xlsx">y</a> <a href="/f/g?a=1&amp;f=P.xlsx">z</a>'
    links = cinema.program_files(page)
    assert links == [
        "https://sinebu.bogazici.edu.tr/f/Program%20Ocak%20%C5%9Eubat%202027.xlsx",
        "https://sinebu.bogazici.edu.tr/f/a%20b.xlsx",
        "https://sinebu.bogazici.edu.tr/f/g?a=1&f=P.xlsx",
    ]


def test_relative_and_repeated_links_are_fetched_once():
    page = '<a href="/files/P.xlsx">x</a> <a href="/files/P.xlsx">y</a> <a href="a.pdf">poster</a>'
    assert cinema.program_files(page) == ["https://sinebu.bogazici.edu.tr/files/P.xlsx"]


def program_from(url, days):
    return {d: (url, shows) for d, shows in days.items()}


def test_one_file_per_month_with_the_program_file_as_source(program):
    docs = cinema.month_files(program_from(PROGRAM_FILE, program), {}, TODAY)
    assert list(docs) == ["2026-11", "2026-12"]
    assert docs["2026-11"]["source"] == PROGRAM_FILE
    assert docs["2026-11"]["screenings"][0] == {"date": "2026-11-20", "time": "16:15", "title": "KEHANET / SACRIFICE"}
    assert sum(len(d["screenings"]) for d in docs.values()) == 68


def test_a_past_month_once_written_is_frozen(program):
    old = {"month": "2026-11", "origin": "sinebu", "screenings": [{"date": "2026-11-20", "title": "kept"}]}
    docs = cinema.month_files(program_from(PROGRAM_FILE, program), {"2026-11": old}, TODAY)
    assert "2026-11" not in docs


def test_a_day_whose_films_are_taken_off_loses_them():
    # SineBU keeps a cancelled day in its sheet with dashes or empty cells. The
    # day was read as not listed, so its screenings stayed in the app and in
    # subscribers' calendars.
    def sheet(films):
        return xlsx({"B1": "13:30", "C1": "16:15", "A2": "20 Aralık Pazar", "B2": "FİLM A", "C2": "FİLM B", "A3": "21 Aralık Pazartesi", **films})

    def published(old, *sheets):
        page = "".join(f'<a href="/{n}.xlsx">x</a>' for n in range(len(sheets))).encode()
        pages = {cinema.PROGRAM_PAGE: page, **{f"https://sinebu.bogazici.edu.tr/{n}.xlsx": s for n, s in enumerate(sheets)}}
        return cinema.month_files(cinema.fetch_program(pages.__getitem__, TODAY), old, TODAY)

    before = published({}, sheet({"B3": "FİLM A"}))
    assert [s["date"] for s in before["2026-12"]["screenings"]] == ["2026-12-20", "2026-12-20", "2026-12-21"]
    for cancelled in ({"B3": "-", "C3": "-"}, {}):
        after = published(before, sheet(cancelled))
        assert [s["date"] for s in after["2026-12"]["screenings"]] == ["2026-12-20", "2026-12-20"]
    # Two programs can both list the day; the one that names a film counts, whichever is linked last.
    assert published(before, sheet({"B3": "FİLM A"}), sheet({}))["2026-12"]["screenings"] == before["2026-12"]["screenings"]


def test_a_month_listed_without_a_film_gets_no_file():
    program = {datetime.date(2027, 1, 1): ("https://x/v1.xlsx", {"13:30": "-"})}
    assert cinema.month_files(program, {}, TODAY) == {}


def test_an_archive_month_is_never_touched(program):
    old = {"month": "2026-12", "origin": "archive:cati", "screenings": []}
    assert "2026-12" not in cinema.month_files(program_from(PROGRAM_FILE, program), {"2026-12": old}, TODAY)


def test_this_month_follows_a_corrected_program_from_today_and_keeps_earlier_days():
    # SineBU replaced its file with ..._v2.xlsx once; a later fix must win for
    # today and later, while days already shown stay as they were.
    old_screenings = [
        {"date": "2026-12-06", "time": "13:30", "title": "OLD"},
        {"date": "2026-12-07", "time": "13:30", "title": "OLD"},
        {"date": "2026-12-20", "time": "13:30", "title": "NOT IN THE NEW FILE"},
    ]
    old = {"month": "2026-12", "origin": "sinebu", "source": "https://x/v1.xlsx", "screenings": old_screenings}
    new = program_from(
        "https://x/v2.xlsx",
        {
            datetime.date(2026, 12, 5): {"13:30": "NEW"},
            datetime.date(2026, 12, 6): {"13:30": "NEW"},
            datetime.date(2026, 12, 7): {"13:30": "NEW"},
        },
    )
    doc = cinema.month_files(new, {"2026-12": old}, TODAY)["2026-12"]
    assert [(s["date"], s["title"]) for s in doc["screenings"]] == [
        ("2026-12-05", "NEW"),  # a past day the file lacked is filled in
        ("2026-12-06", "OLD"),  # a past day keeps what was shown
        ("2026-12-07", "NEW"),  # today follows the program
        ("2026-12-20", "NOT IN THE NEW FILE"),  # a day the new file does not list stays
    ]
    assert doc["source"] == "https://x/v2.xlsx"
