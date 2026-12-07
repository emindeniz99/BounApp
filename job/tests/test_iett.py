"""iett.json must tell a student when the next 59RK or 59HS is planned to leave, and never invent one.

Fixtures: iett.istanbul's route pages of 59RK and 59HS (trimmed to the
hidden inputs and the notes), their timetables and their notices as served
on 2026-12-07, a Monday, around 19:00 Istanbul time. That evening 59RK had
one notice: its 17:20 trip from Sarıtepe ran shortened.
"""

import datetime
import json

import pytest

from job import iett, run
from job.files import validators
from job.tests.fakes import NOW, TODAY, Site, fixture


def page(name):
    return fixture(f"iett/{name}").decode("utf-8")


def site_with(**answers):
    """The fake site with some answers replaced: site_with(times_59RK="<div>...", status_59HS=OSError())."""
    site = Site()
    sent = []

    def get(url, form=None):
        if form is not None:
            sent.append(form)
            key = f"times_{form['hCode']}"
        elif "/RouteDetail?" in url:
            key = f"route_{url.rsplit('=', 1)[1]}"
        elif "/GetLineStatus?" in url:
            key = f"status_{url.rsplit('=', 1)[1]}"
        else:
            key = None
        if key in answers:
            if isinstance(answers[key], Exception):
                raise answers[key]
            return answers[key].encode("utf-8")
        return site(url, form)

    get.sent = sent
    return get


def fetch(get=None, existing=None, today=TODAY):
    lines, errors = iett.fetch(get or Site(), existing, today)
    return {line["code"]: line for line in lines}, errors


def counts(line):
    return {d["from"]: {day: len(ds) for day, ds in d["departures"].items()} for d in line["directions"]}


@pytest.fixture(scope="module")
def lines():
    found, errors = fetch()
    assert errors == []
    return found


def test_both_lines_are_read_with_every_planned_departure(lines):
    # The counts the feasibility check read off İETT's pages the same afternoon.
    assert list(lines) == ["59RK", "59HS"]
    assert counts(lines["59RK"]) == {
        "BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ": {"weekday": 25, "saturday": 12, "sunday": 11},
        "SARITEPE KAMPÜSÜ": {"weekday": 29, "saturday": 12, "sunday": 12},
    }
    # 59HS runs on weekdays only: an empty weekend is İETT's answer, not a gap in the file.
    assert counts(lines["59HS"]) == {
        "HACIOSMAN METRO": {"weekday": 10, "saturday": 0, "sunday": 0},
        "SARITEPE KAMPÜSÜ": {"weekday": 12, "saturday": 0, "sunday": 0},
    }
    assert lines["59RK"]["url"] == "https://iett.istanbul/RouteDetail?hkod=59RK"


def test_the_timetable_is_asked_for_with_the_terminals_the_route_page_names():
    # The page's own script sends them; asking with other names is asking another question.
    get = site_with()
    fetch(get)
    assert get.sent[0] == {
        "rstart": "BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ",
        "rend": "SARITEPE KAMPÜSÜ",
        "timeschule": "",
        "freq": "",
        "lngid": "1",
        "hCode": "59RK",
    }


def test_times_keep_the_pages_order_and_a_marked_trip_keeps_its_letter_and_meaning(lines):
    rk = lines["59RK"]["directions"][0]["departures"]
    assert [d["time"] for d in rk["weekday"][:3]] == ["07:20", "08:15", "09:20"]
    # Saturday's 08:00 "S" runs the İTÜ Rektörlüğü - Sarıtepe route: shown as a plain
    # 08:00 from Boğaziçi, it would send a student to a stop the bus never calls at.
    assert rk["saturday"][0] == {"time": "08:00", "mark": "S"}
    assert lines["59RK"]["marks"] == {"S": "S İŞARETLİ SAATLERDE İTÜ REKTÖRLÜĞÜ-SARITEPE KAMPÜSÜ GÜZERGAHINDA HİZMET VERİR."}
    assert {"time": "15:40", "mark": "A"} in lines["59HS"]["directions"][1]["departures"]["weekday"]
    assert list(lines["59HS"]["marks"]) == ["A"]


def test_a_time_written_with_a_dot_or_one_hour_digit_is_read_as_the_same_time():
    get = site_with(times_59HS=page("times_59HS.html").replace(">08:10<", ">8.10<"))
    found, _ = fetch(get)
    assert found["59HS"]["directions"][0]["departures"]["weekday"][0] == {"time": "08:10"}


@pytest.mark.parametrize(
    ("name", "change", "message"),
    [
        # A frequency ("every 10 minutes between ...") is not a departure time; guessing one would mislead.
        ("times_59RK.html", lambda p: p.replace(">07:20<", ">07:00-09:00<"), "unrecognised departure '07:00-09:00'"),
        ("times_59RK.html", lambda p: p.replace("<th>Pazar</th>", "<th>Bayram</th>"), "unrecognised day columns"),
        ("times_59RK.html", lambda p: p.replace("SARITEPE KAMP&#220;S&#220; KALKIŞ", "SARIYER KALKIŞ"), "headed 'SARIYER KALKIŞ'"),
        ("times_59RK.html", lambda p: p.replace("line-table", "timetable"), "expected two timetables, found 0"),
        ("times_59RK.html", lambda p: p.replace("<td></td>", "", 1), "a row with 2 cells"),
        ("route_59RK.html", lambda p: p.replace('id="SHATSONU"', 'id="x"'), "expected one #SHATSONU, found 0"),
        ("route_59RK.html", lambda p: p.replace('value="59RK"', 'value="59R"'), "not about 59RK"),
    ],
)
def test_a_page_in_another_layout_fails_loudly(name, change, message):
    # Writing what still parses would show students a wrong or empty timetable.
    with pytest.raises(ValueError, match=message):
        fetch(site_with(**{name.split(".")[0]: change(page(name))}))


def test_notices_are_kept_with_the_day_they_were_seen(lines):
    assert lines["59RK"]["notices"] == [
        {
            "text": "SARITEPE KAMPÜSÜ kalkışlı 17:20 seferi 18:00 hareketle 31. (KEMER MAHALLESİ) - "
            "50. (BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ) duraklar arasında çalışacak şekilde düzenlenmiştir.",
            "seen_on": "2026-12-07",
        }
    ]
    assert lines["59HS"]["notices"] == []


def test_a_notice_reads_its_apostrophes_as_ietts_page_does():
    found, _ = fetch(site_with(status_59HS=json.dumps(["HACIOSMAN?DAN 08:10 seferi yapılamayacaktır."])))
    assert found["59HS"]["notices"][0]["text"] == "HACIOSMAN'DAN 08:10 seferi yapılamayacaktır."


def test_a_failing_notice_request_keeps_the_timetable_and_the_notices_last_seen(lines):
    existing = iett.document(list(lines.values()), None, TODAY)
    tomorrow = TODAY + datetime.timedelta(days=1)
    found, errors = fetch(site_with(status_59RK=OSError("reset")), existing, tomorrow)
    assert [str(e) for e in errors] == ["reset"]
    assert counts(found["59RK"]) == counts(lines["59RK"])
    # Still dated the day they were seen, so the app does not show them as today's.
    assert found["59RK"]["notices"] == lines["59RK"]["notices"]
    _, errors = fetch(site_with(status_59HS='{"error": "x"}'))
    assert [str(e) for e in errors] == [f"{iett.status_url('59HS')}: expected a list of texts"]


def test_the_file_passes_its_schema_and_read_on_moves_only_with_the_timetable(lines):
    listed = list(lines.values())
    doc = iett.document(listed, None, TODAY)
    assert list(validators()["iett.schema.json"].iter_errors(doc)) == []
    assert doc["read_on"] == "2026-12-07"
    later = TODAY + datetime.timedelta(days=3)
    quiet = json.loads(json.dumps(listed))
    quiet[0]["notices"] = []  # a notice gone is not a new timetable
    assert iett.document(quiet, doc, later)["read_on"] == "2026-12-07"
    changed = json.loads(json.dumps(listed))
    changed[1]["directions"][0]["departures"]["weekday"][0]["time"] = "08:15"
    assert iett.document(changed, doc, later)["read_on"] == later.isoformat()


def test_the_run_writes_iett_json_and_reports_the_departure_count(tmp_path):
    status = run.run(tmp_path, get=Site(), now=NOW, sleep=lambda s: None)
    assert status["sources"]["iett"] == {"ok": True, "url": iett.TIMES, "items": 25 + 12 + 11 + 29 + 12 + 12 + 10 + 12}
    doc = json.loads((tmp_path / "iett.json").read_text(encoding="utf-8"))
    assert [line["code"] for line in doc["lines"]] == ["59RK", "59HS"]


def test_a_broken_timetable_keeps_the_last_good_file_and_fails_only_this_source(tmp_path):
    run.run(tmp_path, get=Site(), now=NOW, sleep=lambda s: None)
    good = (tmp_path / "iett.json").read_bytes()
    broken = site_with(times_59HS=page("times_59HS.html").replace(">12:55<", ">öğlen<"))
    status = run.run(tmp_path, get=broken, now=NOW + datetime.timedelta(days=1), sleep=lambda s: None)
    assert {name for name, s in status["sources"].items() if not s["ok"]} == {"iett"}
    assert "59HS: unrecognised departure 'öğlen'" in status["sources"]["iett"]["error"]
    assert (tmp_path / "iett.json").read_bytes() == good


def test_a_failing_notice_request_is_reported_but_the_file_is_written(tmp_path):
    status = run.run(tmp_path, get=site_with(status_59RK=OSError("reset")), now=NOW, sleep=lambda s: None)
    assert status["sources"]["iett"]["ok"] is False
    assert status["sources"]["iett"]["error"] == "OSError: reset"
    assert (tmp_path / "iett.json").exists()


def test_nothing_is_written_when_the_site_is_down(tmp_path):
    status = run.run(tmp_path, get=Site(broken=[iett.SITE]), now=NOW, sleep=lambda s: None)
    assert status["sources"]["iett"]["ok"] is False
    assert not (tmp_path / "iett.json").exists()
