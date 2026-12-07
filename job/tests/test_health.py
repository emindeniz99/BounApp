"""job/health.py: one issue per source that keeps failing, closed when it recovers.

The owner learns of a broken source from these issues. The old scraper
reported success with zero days for five weeks, so a quiet menu counts as
broken too; a single failed run does not, since the university's sites
often fail once and work on the next run.
"""

import datetime
import json

import pytest

from job import health, run
from job.files import Store, dump
from job.tests.fakes import NOW, TODAY, Site

RUN_URL = "https://github.com/emindeniz99/BounApp/actions/runs/7"


@pytest.fixture(autouse=True)
def on_github(monkeypatch):
    for key, value in {
        "GITHUB_SERVER_URL": "https://github.com",
        "GITHUB_REPOSITORY": "emindeniz99/BounApp",
        "GITHUB_RUN_ID": "7",
    }.items():
        monkeypatch.setenv(key, value)


def status(**sources):
    return {"run_at": "2026-12-07T02:31:00+00:00", "sources": sources}


def failing(runs, error="ConnectionError: connection refused"):
    return {"ok": False, "url": "https://akademiktakvim.bogazici.edu.tr/", "error": error,
            "failed_runs": runs, "failing_since": "2026-12-06T02:31:00+00:00"}


OK = {"ok": True, "items": 31, "url": "https://yemekhane.bogazici.edu.tr/tr/json_calendar"}
WEEK = {(TODAY + datetime.timedelta(days=n)).isoformat() for n in range(-3, 7)}


class GitHub:
    """The gh CLI over a list of issues: records each call, answers issue list."""

    def __init__(self, issues=()):
        self.issues = [dict(i) for i in issues]
        self.calls = []

    def __call__(self, *args):
        self.calls.append(args)
        if args[:2] == ("issue", "list"):
            assert ("--label", "data-health") == args[args.index("--label"):args.index("--label") + 2]
            return json.dumps(self.issues)
        if args[:2] == ("issue", "create"):
            text = args[args.index("--body") + 1]
            self.issues.append({"number": 100 + len(self.issues), "body": text})
        if args[:2] == ("issue", "close"):
            self.issues = [i for i in self.issues if str(i["number"]) != args[2]]
        return ""

    def made(self, verb):
        return [c for c in self.calls if c[:2] == ("issue", verb)]


def data_dir(tmp_path, doc, days=WEEK):
    (tmp_path / "status.json").write_text(dump(doc), encoding="utf-8")
    for d in days:
        (tmp_path / "days" / d[:4]).mkdir(parents=True, exist_ok=True)
        (tmp_path / "days" / d[:4] / f"{d}.json").write_text("{}", encoding="utf-8")
    return tmp_path


def check(data, github):
    return health.check(data, "emindeniz99/BounApp", now=NOW, run=github)


def test_one_or_two_failed_runs_are_not_a_problem_three_are():
    # A university site that fails once and works on the next run is normal.
    assert health.problems(status(menu=OK, academic=failing(2)), WEEK, TODAY) == {}
    found = health.problems(status(menu=OK, academic=failing(3)), WEEK, TODAY)
    assert list(found) == ["academic"]
    assert "failed in its last 3 runs, since the run of 2026-12-06 05:31" in found["academic"][0]


def test_a_menu_that_reports_success_but_has_no_coming_day_is_a_problem():
    # The old scraper's five quiet weeks: ok in the status, nothing to show.
    past = {d for d in WEEK if d < TODAY.isoformat()}
    found = health.problems(status(menu=OK), past, TODAY)
    assert found["menu"] == [
        "No menu day from 2026-12-07 to 2026-12-13 is on the data branch."
        " The last one is 2026-12-06, so the app has shown no menu since 2026-12-07."
    ]
    # A short gap, as between terms, is not: one day in the coming week is enough.
    assert health.problems(status(menu=OK), past | {"2026-12-13"}, TODAY) == {}
    assert "menu" in health.problems(status(menu=OK), past | {"2026-12-14"}, TODAY)


def test_the_first_unhealthy_run_opens_one_labelled_issue_with_what_the_owner_needs(tmp_path):
    github = GitHub()
    check(data_dir(tmp_path, status(menu=OK, academic=failing(3))), github)
    label = [c for c in github.calls if c[:2] == ("label", "create")]
    assert label and github.calls.index(label[0]) < github.calls.index(github.made("create")[0])
    (call,) = github.made("create")
    assert call[call.index("--title") + 1] == "Data source failing: academic"
    assert call[call.index("--label") + 1] == "data-health"
    text = call[call.index("--body") + 1]
    assert "`academic`" in text
    assert "since the run of 2026-12-06 05:31" in text
    assert "```text\nConnectionError: connection refused\n```" in text
    assert f"Run: {RUN_URL}" in text
    assert "Source: https://akademiktakvim.bogazici.edu.tr/" in text


def test_an_open_issue_is_updated_never_doubled(tmp_path):
    github = GitHub()
    data = data_dir(tmp_path, status(menu=OK, academic=failing(3)))
    check(data, github)
    data_dir(tmp_path, status(menu=OK, academic=failing(4, "HTTPError: 502")))
    check(data, github)
    assert len(github.made("create")) == 1
    (edit,) = github.made("edit")
    assert edit[2] == "100"
    assert "HTTPError: 502" in edit[edit.index("--body") + 1]
    # The same text again: nothing to send.
    github.issues[0]["body"] = edit[edit.index("--body") + 1]
    check(data, github)
    assert len(github.made("edit")) == 1 and len(github.made("create")) == 1


def test_a_recovered_source_closes_its_issue_and_leaves_the_others(tmp_path):
    github = GitHub()
    data = data_dir(tmp_path, status(menu=OK, academic=failing(3), shuttle=failing(5)))
    check(data, github)
    github.issues.append({"number": 9, "body": "A person's issue with the same label and no marker."})
    data_dir(tmp_path, status(menu=OK, academic=dict(OK), shuttle=failing(6)))
    check(data, github)
    (close,) = github.made("close")
    assert close[2] == "100"  # academic's
    assert close[close.index("--comment") + 1] == f"`academic` is healthy again in {RUN_URL}."
    assert {i["number"] for i in github.issues} == {101, 9}
    assert len([c for c in github.calls if c[0] == "label"]) == 1  # only before the first issue


def test_nothing_unhealthy_and_no_issue_means_no_write(tmp_path):
    github = GitHub()
    assert check(data_dir(tmp_path, status(menu=OK, academic=failing(1))), github) == []
    assert [c[:2] for c in github.calls] == [("issue", "list")]


def test_an_error_with_backticks_cannot_break_out_of_its_code_block():
    text = health.body("menu", ["x"], {"error": "ValueError: ```\n# @owner"}, RUN_URL)
    assert "````text\nValueError: ```\n# @owner\n````" in text


def test_three_failing_job_runs_open_the_issue(tmp_path):
    # End to end: the counts run.py writes are what health.py reads.
    broken = Site(broken=["https://akademiktakvim.bogazici.edu.tr/"])
    github = GitHub()
    for hours in (0, 5, 24):
        run.run(tmp_path, get=broken, now=NOW + datetime.timedelta(hours=hours), sleep=lambda s: None)
        check(tmp_path, github)
    assert Store(tmp_path).read("status.json")["sources"]["academic"]["failed_runs"] == 3
    (call,) = github.made("create")
    assert "since the run of 2026-12-07 06:00" in call[call.index("--body") + 1]


NEW_NAMES = [
    {"name": "Zy.Turp Otu", "id": "2000", "decision": "own", "score": 0.0, "why": "no candidate"},
    {"name": "Krutonlu Domatez Çorba", "id": "2001", "decision": "join", "score": 0.95, "why": "typo 1, kcal 120/118",
     "candidate": {"key": "krutonlu domates çorba", "display_name": "Krutonlu Domates Çorbası"}},
    {"name": "Barbunya `Yemeği`", "id": "2002", "decision": "review", "score": 0.7, "why": "same stems, one says yemeği",
     "candidate": {"key": "barbunya", "display_name": "Barbunya"}},
]


def test_names_the_dish_groups_do_not_list_get_one_review_issue_until_they_do(tmp_path):
    # Not a failure: the catalog already shows each one, but the next judgment
    # pass has to see them, and a join the matcher made needs a human's yes.
    github = GitHub()
    data = data_dir(tmp_path, status(menu=OK))
    (data / "dishes.json").write_text(dump({"dishes": {}, "aliases": {}, "new_names": NEW_NAMES}), encoding="utf-8")
    check(data, github)
    (call,) = github.made("create")
    assert call[call.index("--title") + 1] == "New dish names to review"
    text = call[call.index("--body") + 1]
    assert "- `Zy.Turp Otu` (dish 2000): a dish of its own (score 0.0: no candidate)" in text
    assert "joined to “Krutonlu Domates Çorbası”; confirm or move it" in text
    assert "`Barbunya 'Yemeği'` (dish 2002): kept apart; maybe “Barbunya”" in text  # no backtick escapes the span
    # A judgment pass lists them all; the next build has no new names and the issue closes.
    (data / "dishes.json").write_text(dump({"dishes": {}, "aliases": {}, "new_names": []}), encoding="utf-8")
    check(data, github)
    (close,) = github.made("close")
    assert close[close.index("--comment") + 1] == f"the dish groups list every name in {RUN_URL}."


def test_a_catalog_written_before_the_groups_opens_no_names_issue(tmp_path):
    data = data_dir(tmp_path, status(menu=OK))
    (data / "dishes.json").write_text(dump({"dishes": {}, "aliases": {}}), encoding="utf-8")
    assert health.new_dish_names(data) == []
    assert health.new_dish_names(tmp_path / "nowhere") == []
