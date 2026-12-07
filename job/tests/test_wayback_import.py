"""The July 2024 import from the Wayback Machine.

The fixture is SineBU's program_akisi.xlsx as the Wayback Machine saved it
on 2024-07-19: 2024-06-28 to 2024-07-31, shows at 13:30, 16:15, 19:00 and
21:30, six films.
"""

import json

from job import wayback_import
from job.files import validators
from job.tests.fakes import fixture

URL = "https://web.archive.org/web/20240719040251id_/https://sinebu.bogazici.edu.tr/sites/sinebu.boun.edu.tr/files/program_akisi.xlsx"


def run(tmp_path):
    xlsx = tmp_path / "program.xlsx"
    xlsx.write_bytes(fixture("sinebu_program_2024-07.xlsx"))
    wayback_import.main(tmp_path, xlsx, URL)


def test_writes_each_month_the_file_covers_with_its_wayback_source(tmp_path):
    run(tmp_path)
    june = json.loads((tmp_path / "cinema/2024-06.json").read_text(encoding="utf-8"))
    july = json.loads((tmp_path / "cinema/2024-07.json").read_text(encoding="utf-8"))
    assert june["origin"] == july["origin"] == "archive:wayback"
    assert july["source"] == URL
    # The sheet's first day: no 13:30 show, then Yurt, Tereddüt Çizgisi, Yurt.
    assert june["screenings"][:3] == [
        {"date": "2024-06-28", "time": "16:15", "title": "YURT"},
        {"date": "2024-06-28", "time": "19:00", "title": "TEREDDÜT ÇİZGİSİ"},
        {"date": "2024-06-28", "time": "21:30", "title": "YURT"},
    ]
    assert len(june["screenings"]) + len(july["screenings"]) == 82
    # A day marked "-" in every column (2024-07-15) has no screenings.
    assert not any(s["date"] == "2024-07-15" for s in july["screenings"])
    for doc in (june, july):
        assert not list(validators()["cinema.schema.json"].iter_errors(doc))


def test_a_month_that_already_has_a_file_is_left_as_it_is(tmp_path):
    (tmp_path / "cinema").mkdir()
    kept = '{"month": "2024-07", "origin": "archive:cati", "screenings": []}\n'
    (tmp_path / "cinema/2024-07.json").write_text(kept, encoding="utf-8")
    run(tmp_path)
    assert (tmp_path / "cinema/2024-07.json").read_text(encoding="utf-8") == kept
    assert (tmp_path / "cinema/2024-06.json").exists()
