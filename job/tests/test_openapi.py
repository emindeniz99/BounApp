"""openapi.json: what a GPT Action or any OpenAPI client imports to read
boun.app's data. It is made from job/schema at deploy time, so a schema change
reaches it without anyone editing it; these tests make sure that change still
gives a valid description, and that its schemas accept what the job publishes.
"""

import copy
import json
import re
from pathlib import Path

import jsonschema
import pytest
from openapi_spec_validator import validate

from job import openapi
from job.files import validators
from job.tests.test_feeds import ANNOUNCEMENTS, EVENTS, menu_day

DOC = openapi.build(openapi.load())


def test_is_a_valid_openapi_3_1_document():
    validate(copy.deepcopy(DOC))  # raises with the first problem it finds


def test_every_reference_is_a_component_simple_clients_can_follow():
    # GPT Actions and many code generators resolve only #/components/schemas/<name>.
    refs = re.findall(r'"\$ref": "([^"]+)"', json.dumps(DOC))
    assert refs
    for ref in refs:
        name = ref.removeprefix("#/components/schemas/")
        assert "/" not in name and name in DOC["components"]["schemas"], ref


def test_every_published_json_schema_is_a_response():
    files = {p for p in DOC["paths"] if p.endswith(".json") and not p.startswith("/schema/")}
    described = {f.removesuffix(".schema.json") for f in openapi.load()}
    # all.json, days/, cinema/ and the files named after their schema
    assert {"all", "day", "cinema", "dishes", "films", "academic", "academic-index", "events", "announcements",
            "prices", "ramadan", "screenings", "shuttle", "iett", "status"} == described
    assert len(files) == len(described) + 2  # academic.json and academic/{year}.json share a schema, as do dishes.json and dishes/
    ops = [op["get"]["operationId"] for op in DOC["paths"].values()]
    assert len(set(ops)) == len(ops)


def test_api_page_names_every_published_file():
    # api/index.html is written by hand; announcements.json, events.json and
    # shuttle.json were published with no row of their own there (the first
    # two only named in other rows' text). openapi.json lists every file, so
    # each must head a row of the page's Files table: a templated path
    # ("/days/{year}/{date}.json") by its folder.
    page = (Path(__file__).parents[2] / "api" / "index.html").read_text(encoding="utf-8")
    files = page[page.index('<h2 id="files">'):page.index("</table>")]
    table = "".join(re.findall(r"<tr><td>(.*?)</td>", files))  # the Path column
    missing = []
    for path in DOC["paths"]:
        if path.startswith("/schema/"):
            continue  # the schemas are named in the Schema column
        name = path.removeprefix("/")
        code = f"<code>{name.split('{')[0]}" if "{" in name else f"<code>{name}</code>"
        if code not in table:
            missing.append(name)
    assert not missing


def test_no_page_calls_a_quiet_status_the_last_run():
    # run.py leaves status.json as it was when a run finds nothing new. A page
    # that says "when the last run was" makes a day-old run_at look like a job
    # that stopped, and over a holiday nothing new is normal.
    root = Path(__file__).parents[2]
    texts = [(root / name).read_text(encoding="utf-8") for name in ("api/index.html", "llms.txt")]
    texts += [DOC["paths"]["/status.json"]["get"]["description"], DOC["components"]["schemas"]["Status"]["description"]]
    for text in texts:
        assert "found something new or failed" in text
        assert not re.search(r"when (the last run was|the data was last read|the data job last ran|it ran)", text)


def openapi_validator(name):
    return jsonschema.Draft202012Validator(
        {"components": DOC["components"], "$ref": f"#/components/schemas/{name}"},
        format_checker=jsonschema.FormatChecker(),
    )


SAMPLES = [
    ("Day", "day.schema.json", menu_day("2026-12-08")),
    ("Events", "events.schema.json", EVENTS),
    ("Announcements", "announcements.schema.json", ANNOUNCEMENTS),
    ("All", "all.schema.json", {
        "dishes": {"1": {"name": "Mercimek Çorba", "category": "soup", "first_served": "2019-01-02",
                          "last_served": "2026-12-08", "times_served": 3}},
        "days": {"2026-12-08": {"lunch": {"standard": ["1"]}}},
        "screenings": [{"date": "2026-12-04", "time": "19:00", "title": "AKIRA"}],
    }),
    ("Prices", "prices.schema.json", {"source": "https://yemekhane.bogazici.edu.tr/tr/site/announcements", "updates": [
        {"id": "6973", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/x/6973", "title": "Personel",
         "date": "2026-10-16", "audience": "staff", "from": "2026-10-15",
         "prices": [{"group": "≤ 79,800 ₺", "amount": 90}, {"group": "Misafir", "amount": 350.5}]},
        {"id": "6742", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/x/6742", "title": "Öğrenci",
         "date": "2026-06-30", "audience": "student", "from": "2026-07-01",
         "prices": [{"meal": "breakfast", "amount": 65}, {"meal": "lunch", "amount": 75}, {"meal": "dinner", "amount": 75}]},
        {"id": "6703", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/x/6703", "title": "Personel",
         "date": "2024-08-02", "audience": "staff", "problem": "0 tables, not one"},
    ], "site": {"url": "https://yemekhane.bogazici.edu.tr/tr", "student": [
        {"first_seen": "2026-12-08", "prices": [{"meal": "breakfast", "amount": 70}, {"meal": "lunch", "amount": 85},
                                                {"meal": "dinner", "amount": 85}],
         "stated": {"from": "2026-10-15", "url": "https://kurumsalveri.bogazici.edu.tr/tr/pages/x/1311", "quote": "as of 15.10.2026"}},
    ], "staff": [{"first_seen": "2026-12-08", "prices": [{"group": "≤ 79.800 ₺", "amount": 90}]}]}}),
    ("Ramadan", "ramadan.schema.json", {"source": "https://yemekhane.bogazici.edu.tr/tr/site/announcements", "announcements": [
        {"id": "6734", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/x/6734", "title": "Ramazan",
         "date": "2026-02-17", "ramadan": {"first_day": "2026-02-19", "last_day": "2026-03-19"},
         "hours": {"sahur": {"start": "04:30", "end": "06:30"}, "iftar": {"start": "16:45", "end": "19:45"}},
         "kiosk_closes": "22:00", "sahur_package": ["dinner", "kiosk"]},
        {"id": "6713", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/x/6713", "title": "Ramazan",
         "date": "2025-02-27", "ramadan": {"first_day": "2025-03-01", "last_day": "2025-03-29"},
         "hours": {"sahur": {"start": "04:00", "end": "05:45"}, "iftar": {"start": "16:45", "end": "19:45"}},
         "campuses": ["Kuzey", "Anadolu Hisarı"]},
        {"id": "6693", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/x/6693", "title": "Ramazan",
         "date": "2024-03-08", "ramadan": {"first_day": "2024-03-11", "last_day": "2024-04-09"},
         "problem": "a line of no known shape"},
    ]}),
]


@pytest.mark.parametrize(("component", "schema", "doc"), SAMPLES, ids=[s[0] for s in SAMPLES])
def test_components_accept_what_the_job_accepts(component, schema, doc):
    validators()[schema].validate(doc)
    openapi_validator(component).validate(doc)


def test_components_reject_what_the_job_rejects():
    # A broken file must not pass the copy the clients see, or it checks nothing.
    day = menu_day("2026-12-08")
    day["dishes"]["1"]["category"] = "dessert"
    with pytest.raises(jsonschema.ValidationError):
        validators()["day.schema.json"].validate(day)
    with pytest.raises(jsonschema.ValidationError):
        openapi_validator("Day").validate(day)
    everything = copy.deepcopy(SAMPLES[3][2])
    everything["dishes"]["1"]["category"] = "dessert"  # a part all.schema.json copies from dishes
    with pytest.raises(jsonschema.ValidationError):
        openapi_validator("All").validate(everything)


def test_main_writes_openapi_json(tmp_path):
    assert openapi.main(tmp_path) == 0
    assert json.loads((tmp_path / "openapi.json").read_text(encoding="utf-8")) == DOC
