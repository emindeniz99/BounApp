"""Tell the owner when a data source keeps failing: python -m job.health --data <dir>

Runs after the data job (data.yml) on a checkout of the data branch, with a
GH_TOKEN that may write issues. A source is unhealthy when

- it has failed in its last RUNS runs (failed_runs in status.json), or
- it is the menu and no day file covers today or the COMING_DAYS - 1 days
  after it: the old scraper once reported success with zero days for five
  weeks, so the files the app reads are checked, not only the run's verdict.

One more issue, "dish-names", is not a failure: it lists the dish names
the menu used that job/dish_groups.json does not list yet (dishes.json
"new_names"), with what job/dish_match.py decided for each, so the next
judgment pass knows what to look at. It closes once the groups list them all.

An unhealthy source gets one open issue labelled data-health, found again by
a marker in its body, so a second one is never opened while it is open. Its
text is rewritten while the source stays unhealthy, and the issue is closed
once it is healthy again. The error text comes from status.json, which is
public and holds no secrets (run.py keeps one line per error and hides the
runner's paths).
"""

import argparse
import datetime
import json
import os
import re
import subprocess
from pathlib import Path

LABEL = "data-health"
RUNS = 3
COMING_DAYS = 7
TURKEY = datetime.timezone(datetime.timedelta(hours=3))  # no DST since 2016
MARKER = "<!-- data-health source={} -->"
MARKER_RE = re.compile(r"<!-- data-health source=([\w-]+) -->")
DISH_NAMES = "dish-names"
SHOWN = 100  # names in the issue; a GitHub issue body holds 65536 characters


def menu_days(data):
    """Dates (YYYY-MM-DD) that have a day file; a day with no menu has none."""
    return {p.stem for p in Path(data).glob("days/*/*-*-*.json")}


def istanbul(timestamp):
    return datetime.datetime.fromisoformat(timestamp).astimezone(TURKEY).strftime("%Y-%m-%d %H:%M")


def problems(status, days, today):
    """{source: [reason, ...]} for every unhealthy source."""
    found = {}
    for name, source in status["sources"].items():
        if not source["ok"] and source.get("failed_runs", 1) >= RUNS:
            found[name] = [
                f"It has failed in its last {source['failed_runs']} runs, "
                f"since the run of {istanbul(source['failing_since'])} (Istanbul time)."
            ]
    end = today + datetime.timedelta(days=COMING_DAYS - 1)
    if not any(today.isoformat() <= d <= end.isoformat() for d in days):
        last = max((d for d in days if d < today.isoformat()), default=None)
        reason = f"No menu day from {today} to {end} is on the data branch."
        if last:
            gone = datetime.date.fromisoformat(last) + datetime.timedelta(days=1)
            reason += f" The last one is {last}, so the app has shown no menu since {gone}."
        found.setdefault("menu", []).append(reason)
    return found


def new_dish_names(data):
    """[line, ...] for dishes.json "new_names"; none without the file or the field."""
    path = Path(data) / "dishes.json"
    entries = json.loads(path.read_text(encoding="utf-8")).get("new_names", []) if path.exists() else []
    lines = []
    for e in entries:
        name = e["name"].replace("`", "'")  # the menu's text, kept inert in a code span
        near = f"“{e['candidate']['display_name']}”" if e.get("candidate") else None
        verdict = {
            "join": f"joined to {near}; confirm or move it",
            "review": f"kept apart; maybe {near}",
            "own": "a dish of its own" + (f"; nearest {near}" if near else ""),
        }[e["decision"]]
        lines.append(f"`{name}` (dish {e['id']}): {verdict} (score {e['score']}: {e['why']})")
    if len(lines) > SHOWN:
        lines = [*lines[:SHOWN], f"and {len(lines) - SHOWN} more in dishes.json \"new_names\""]
    return lines


def fenced(text):
    """text in a code block whose fence is longer than any backtick run in it,
    so the error cannot close the block or format the issue."""
    fence = "`" * max(3, 1 + max((len(m) for m in re.findall(r"`+", text)), default=0))
    return f"{fence}text\n{text}\n{fence}"


def title(name):
    return "New dish names to review" if name == DISH_NAMES else f"Data source failing: {name}"


def names_body(reasons, run_url):
    lines = [MARKER.format(DISH_NAMES),
             "The menu used dish names that job/dish_groups.json does not list yet. "
             "Each is in the catalog already, as job/dish_match.py decided:", ""]
    lines += [f"- {r}" for r in reasons]
    lines += ["", "Add each to a group in job/dish_groups.json (a group of its own if it is a new dish)."]
    if run_url:
        lines.append(f"Run: {run_url}")
    lines += ["", "This issue closes itself after a run in which dishes.json lists no new names."]
    return "\n".join(lines) + "\n"


def body(name, reasons, source, run_url):
    if name == DISH_NAMES:
        return names_body(reasons, run_url)
    lines = [MARKER.format(name), f"The data job's `{name}` source needs a look.", ""]
    lines += [f"- {r}" for r in reasons]
    if source.get("error"):
        lines += ["", "Last error:", "", fenced(source["error"])]
    lines.append("")
    if source.get("url"):
        lines.append(f"Source: {source['url']}")
    if run_url:
        lines.append(f"Run: {run_url}")
    lines += ["", "This issue closes itself after a run in which the source is healthy again."]
    return "\n".join(lines) + "\n"


def plan(found, status, issues, run_url):
    """[(action, ...)]: ("create", title, body), ("edit", number, body) or
    ("close", number, comment), from the open data-health issues."""
    open_issues = {}
    for issue in sorted(issues, key=lambda i: i["number"]):
        if m := MARKER_RE.search(issue.get("body") or ""):
            open_issues.setdefault(m[1], []).append(issue)
    actions = []
    for name, reasons in sorted(found.items()):
        text = body(name, reasons, status["sources"].get(name, {}), run_url)
        if name not in open_issues:
            actions.append(("create", title(name), text))
        elif open_issues[name][0]["body"] != text:
            actions.append(("edit", open_issues[name][0]["number"], text))
    for name, issues in sorted(open_issues.items()):
        if name not in found:
            where = f" in {run_url}" if run_url else ""
            done = "the dish groups list every name" if name == DISH_NAMES else f"`{name}` is healthy again"
            actions += [("close", i["number"], f"{done}{where}.") for i in issues]
    return actions


def gh(*args):
    """Run the GitHub CLI; its errors go to the run log and fail the step."""
    return subprocess.run(["gh", *args], check=True, stdout=subprocess.PIPE, text=True).stdout


def apply(actions, repo, run=gh):
    if any(a[0] == "create" for a in actions):  # an issue cannot carry a label that does not exist
        run("label", "create", LABEL, "--repo", repo, "--force", "--color", "D93F0B",
            "--description", "A boun.app data source keeps failing")
    for action, target, text in actions:
        print(f"{action} {target}")
        if action == "create":
            run("issue", "create", "--repo", repo, "--label", LABEL, "--title", target, "--body", text)
        elif action == "edit":
            run("issue", "edit", str(target), "--repo", repo, "--body", text)
        else:
            run("issue", "close", str(target), "--repo", repo, "--comment", text)


def check(data, repo, now=None, run=gh):
    now = now or datetime.datetime.now(datetime.UTC)
    status = json.loads((Path(data) / "status.json").read_text(encoding="utf-8"))
    found = problems(status, menu_days(data), now.astimezone(TURKEY).date())
    if names := new_dish_names(data):
        found[DISH_NAMES] = names
    env = [os.environ.get(k) for k in ("GITHUB_SERVER_URL", "GITHUB_REPOSITORY", "GITHUB_RUN_ID")]
    run_url = "{}/{}/actions/runs/{}".format(*env) if all(env) else status.get("run_url")
    issues = json.loads(run("issue", "list", "--repo", repo, "--label", LABEL, "--state", "open",
                            "--limit", "100", "--json", "number,body"))
    actions = plan(found, status, issues, run_url)
    print(f"unhealthy: {', '.join(sorted(found)) or 'none'}; {len(issues)} open issues; {len(actions)} actions")
    apply(actions, repo, run)
    return actions


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--data", required=True, help="a checkout of the data branch")
    ap.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY"), help="owner/name (default: $GITHUB_REPOSITORY)")
    args = ap.parse_args(argv)
    if not args.repo:
        ap.error("--repo is required outside GitHub Actions")
    check(args.data, args.repo)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
