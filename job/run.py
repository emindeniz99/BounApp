"""Run the boun.app data job: python -m job.run --data <dir>

<dir> is a checkout of the data branch; it may be empty (first run) or hold
the 2019-2026 archive. The job writes there:

- days/YYYY/YYYY-MM-DD.json   menus from the cafeteria feed (menu.py)
- cinema/YYYY-MM.json         SineBU screenings (cinema.py)
- films.json                  facts and links per SineBU film (films.py)
- academic.json, academic.ics academic dates, past ones kept (academic.py)
- shuttle.json                mekik routes and departures (shuttle.py)
- iett.json                   İETT 59RK and 59HS planned departures (iett.py)
- events.json                 upcoming university events (events.py)
- announcements.json          cafeteria announcements (announcements.py)
- prices.json                 meal prices from the price announcements and the home page's
                              price table (prices.py), and earlier student prices picked
                              by hand (prices_earlier.json)
- ramadan.json                Ramadan hours from their announcements (ramadan.py)
- dishes.json                 catalog rebuilt from every day file (dishes.py)
- status.json                 this run, per source; a failing source also
                              counts its failed runs in a row (job/health.py
                              opens an issue after three)

Each source runs even when another fails. When a host did not answer at all
(on 2026-12-18 and 12-20 every university host timed out for a whole run, and
the next run read them), the sources are read once more SECOND_ROUND seconds
later, in the same run; only what was not answered is asked again. One that
fails then too is a failure as before. The exit status is 1 when any
source failed, or when the menu feed has no day in this month or the next
(the old scraper reported success with zero days for five weeks), so a
scheduled GitHub run that goes wrong emails the owner.

status.json is rewritten when another file changed, a source's state
changed or a source failed again; a run that finds nothing new leaves every
file as it was.
"""

import argparse
import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.parse

from job import academic, announcements, cinema, dishes, events, films, iett, menu, net, prices, ramadan, shuttle
from job.files import Store

TURKEY = datetime.timezone(datetime.timedelta(hours=3))  # no DST since 2016
# data.yml stops the job after 20 minutes, and nothing is committed then. A
# round in which no university host answers takes about 5 minutes (30 seconds
# per request), a normal one about 1. So the second round starts at most 13
# minutes in, or not at all.
SECOND_ROUND = 300  # seconds to wait before it
FIRST_ROUND_LIMIT = 480  # seconds; after a longer first round there is no second


def failure(e):
    """An error as status.json shows it: its type and the first line of its message.
    The whole message goes to the run log."""
    print(f"{type(e).__name__}: {e}", file=sys.stderr)
    return first_line(f"{type(e).__name__}: {e}")


def first_line(text):
    return text.strip().split("\n", 1)[0][:300]


def outcome(url, items=None, errors=()):
    out = {"ok": not errors, "url": url}
    if items is not None:
        out["items"] = items
    if errors:
        out["error"] = "; ".join(first_line(x) for x in errors)[:1000]
    return out


def fetch_once(get, unanswered=None):
    """get, keeping each answer's body for the rest of the run.

    announcements.py reads a new announcement's page, then prices.py reads a
    price update's page and ramadan.py an hours announcement's page again (and
    prices.py twice when a title names students and staff). The university's
    server should see each page once per run. A POST is kept by its form. A
    request that fails is not kept, so a later step tries it again; while its
    host gives no answer (no connection, or a timeout) it is in unanswered, a
    set. An HTTP error such as 404 or 500 is an answer.
    """
    bodies = {}
    unanswered = set() if unanswered is None else unanswered

    def once(url, form=None, **kw):
        request = (url, None if form is None else tuple(sorted(form.items())))
        if request not in bodies:
            try:
                bodies[request] = get(url, **kw) if form is None else get(url, form, **kw)
            except urllib.error.HTTPError:
                raise
            except OSError:  # URLError and TimeoutError are OSErrors
                unanswered.add(request)
                raise
            unanswered.discard(request)
        return bodies[request]

    return once


def count_failures(sources, old, run_at):
    """Give each failing source failed_runs (in a row, this run included) and
    failing_since (run_at of the first of them), carried over from the last
    status. A failing run therefore always rewrites status.json, so the count
    on the data branch is the true number of runs."""
    before = old.get("sources", {}) if old else {}
    for name, source in sources.items():
        if source["ok"]:
            continue
        last = before.get(name)
        if last and not last["ok"]:
            source["failed_runs"] = last.get("failed_runs", 1) + 1
            source["failing_since"] = last.get("failing_since", old["run_at"])
        else:
            source["failed_runs"] = 1
            source["failing_since"] = run_at


def run_menu(store, get, today, days, catalog, sleep):
    """Menu feeds, dish pages and day files. Returns (days on disk, status entries)."""
    fresh, errors, upcoming = {}, [], 0
    try:
        months = menu.months_to_fetch(today, days)
        feeds, errors = menu.fetch(get, months)
        errors += menu.drop_emptied(feeds, days, today)
        fresh, label_errors = menu.build_days(feeds)
        gone, gone_errors = menu.withdrawn(feeds, days, today)
        errors += label_errors + gone_errors
        for date in gone:
            print(f"menu: {date} is not in the feed any more; removed its file")
            store.delete(f"days/{date[:4]}/{date}.json")
        days = {d: day for d, day in days.items() if d not in gone}
        # The status counts this and next month's days, which stay the same
        # from run to run; backfilled months only show in the log.
        upcoming = len(menu.regular_days(feeds, today))
        if not upcoming:
            errors.append(f"no menu days for {today:%Y-%m} or the next month")
        print(f"menu: {len(fresh)} days from {', '.join(f'{y}-{m:02d}' for y, m in months)}")
    except Exception as e:  # a broken feed must not stop the files below
        errors.append(failure(e))

    facts = menu.known_facts(days, catalog)
    # The days as write_days will leave them: a past day that has a file keeps its dishes.
    own = {d: day for d, day in days.items() if day.get("origin") == "yemekhane"}
    replaced = {d: day for d, day in fresh.items() if d not in days or (d in own and d >= today.isoformat())}
    target = {**own, **replaced}
    todo = menu.missing_dishes(target, facts, today)
    found, fetched, unknown, error = menu.fetch_pages(get, todo, sleep)
    facts.update(found)
    print(f"dish pages: {fetched} fetched, {len(found)} with data, {unknown} unknown, {len(todo) - fetched} left")
    pages = outcome(menu.DISH_PAGES, fetched, [failure(error)] if error else ())

    days, write_errors = menu.write_days(store, days, fresh, facts, today)
    return days, {"menu": outcome(menu.CALENDAR_URL, upcoming, errors + write_errors), "dish_pages": pages}


def run_cinema(store, get, today):
    program = cinema.fetch_program(get, today)
    months = {d.strftime("%Y-%m") for d in program}
    existing = {m: doc for m in months if (doc := store.read(f"cinema/{m}.json")) is not None}
    for month, doc in cinema.month_files(program, existing, today).items():
        store.write(f"cinema/{month}.json", doc, "cinema.schema.json")
    return sum(f != "-" for _, shows in program.values() for f in shows.values())


def run_films(store, get, today):
    """The films of this and next month's cinema files, as the app shows them."""
    shown = []
    for month in (today.replace(day=1), (today.replace(day=1) + datetime.timedelta(days=31)).replace(day=1)):
        for s in (store.read(f"cinema/{month:%Y-%m}.json") or {}).get("screenings", []):
            if s["title"] not in shown:
                shown.append(s["title"])
    archive = films.archive_titles(store.read(f"cinema/{p.name}") for p in sorted(store.root.glob("cinema/*.json")))
    credits = films.fetch_credits(get)
    doc, errors = films.update(get, store.read("films.json"), shown, credits, today, films.token(), archive)
    store.write("films.json", doc, "films.schema.json")
    matched = sum("wikidata" in doc["films"][t] for t in shown)
    print(f"films: {sum('wikidata' in doc['films'].get(t, {}) for t in archive)} of {len(archive)} archive titles matched")
    return outcome(films.SPARQL, matched, errors)


def run_academic(store, get, today):
    # A file from before first_seen was recorded: its entries were in the
    # source at status.json's run, which left the file as it is.
    status = store.read("status.json")
    confirmed = datetime.datetime.fromisoformat(status["run_at"]).astimezone(TURKEY).date() if status else None
    doc = academic.document(academic.fetch(get, today), store.read("academic.json"), today, confirmed)
    store.write("academic.json", doc, "academic.schema.json")  # validated before the feed is written
    store.write_bytes("academic.ics", academic.ics(academic.feed_events(doc["events"])).encode("utf-8"))
    return len(doc["events"])


def run_shuttle(store, get, today):
    doc = shuttle.document(shuttle.fetch(get), store.read("shuttle.json"), today)
    store.write("shuttle.json", doc, "shuttle.schema.json")
    return len(doc["routes"])


def run_events(store, get, today):
    doc = events.document(events.fetch(get, today), today)
    store.write("events.json", doc, "events.schema.json")
    return len(doc["events"])


def run_iett(store, get, today):
    """A failing notice request is reported, and the timetables are still written."""
    existing = store.read("iett.json")
    lines, errors = iett.fetch(get, existing, today)
    doc = iett.document(lines, existing, today)
    store.write("iett.json", doc, "iett.schema.json")
    count = sum(len(ds) for line in lines for d in line["directions"] for ds in d["departures"].values())
    return outcome(iett.TIMES, count, [failure(e) for e in errors])


def run_announcements(store, get, today, sleep):
    """A page that fails is reported, and the others are still written."""
    doc, errors = announcements.document(get, store.read("announcements.json"), today, sleep)
    store.write("announcements.json", doc, "announcements.schema.json")
    return outcome(announcements.SITEMAP, len(doc["announcements"]), [failure(e) for e in errors])


def run_prices(store, get, today, sleep):
    """The updates with prices, then the home page's price table: two sources.
    A page that fails, a newest update without prices, or a home page whose
    table cannot be read, is reported under its own source."""
    listed = store.read("announcements.json")
    if listed is None:
        raise RuntimeError("announcements.json could not be read")
    doc, errors = prices.document(get, listed, store.read("prices.json"), sleep)
    site, site_errors = prices.site(get, doc.get("site"), today)
    if site:
        doc["site"] = site
    store.write("prices.json", doc, "prices.schema.json")
    rows = None if site_errors else sum(len(site[a][0]["prices"]) for a in prices.BOXES)
    return (outcome(announcements.SITEMAP, sum("prices" in u for u in doc["updates"]), [failure(e) for e in errors]),
            outcome(prices.HOME, rows, [failure(e) for e in site_errors]))


def run_ramadan(store, get, sleep):
    """The announcements with hours; a page that fails, or a newest one without hours, is reported."""
    listed = store.read("announcements.json")
    if listed is None:
        raise RuntimeError("announcements.json could not be read")
    doc, errors = ramadan.document(get, listed, store.read("ramadan.json"), sleep)
    store.write("ramadan.json", doc, "ramadan.schema.json")
    return outcome(announcements.SITEMAP, sum("hours" in a for a in doc["announcements"]), [failure(e) for e in errors])


def read_sources(store, get, today, sleep):
    """Read every source and write its files; returns {name: status entry}."""
    sources, days, catalog = {}, None, None
    try:
        catalog = store.read("dishes.json")
        days = store.day_files()
        days, menu_sources = run_menu(store, get, today, days, catalog, sleep)
        sources.update(menu_sources)
    except Exception as e:  # an unreadable data file must not stop the other sources
        sources["menu"] = outcome(menu.CALENDAR_URL, errors=[failure(e)])
    for name, url, step in (
        ("cinema", cinema.PROGRAM_PAGE, run_cinema),
        ("academic", academic.CALENDAR, run_academic),
        ("shuttle", shuttle.INDEX, run_shuttle),
        ("events", events.SOURCE["tr"], run_events),
    ):
        try:
            sources[name] = outcome(url, step(store, get, today))
        except Exception as e:  # each source is independent
            sources[name] = outcome(url, errors=[failure(e)])
    try:
        sources["iett"] = run_iett(store, get, today)
    except Exception as e:
        sources["iett"] = outcome(iett.TIMES, errors=[failure(e)])
    try:
        sources["films"] = run_films(store, get, today)
    except Exception as e:
        sources["films"] = outcome(films.SPARQL, errors=[failure(e)])
    try:
        sources["announcements"] = run_announcements(store, get, today, sleep)
    except Exception as e:
        sources["announcements"] = outcome(announcements.SITEMAP, errors=[failure(e)])
    try:
        sources["prices"], sources["price_table"] = run_prices(store, get, today, sleep)
    except Exception as e:  # prices.json was not written: neither source reached it
        error = failure(e)
        sources["prices"] = outcome(announcements.SITEMAP, errors=[error])
        sources["price_table"] = outcome(prices.HOME, errors=[error])
    try:
        sources["ramadan"] = run_ramadan(store, get, sleep)
    except Exception as e:
        sources["ramadan"] = outcome(announcements.SITEMAP, errors=[failure(e)])
    try:
        if days is None:
            raise RuntimeError("the day files could not be read")
        doc = dishes.build(days, catalog)
        store.write("dishes.json", doc, "dishes.schema.json")
        sources["dishes"] = {"ok": True, "items": len(doc["dishes"])}
    except Exception as e:
        sources["dishes"] = {"ok": False, "error": failure(e)}
    return sources


def run(data, get=None, now=None, sleep=time.sleep, clock=time.monotonic):
    """Write every file into data; returns the status document."""
    unanswered = set()
    get = fetch_once(get or net.get, unanswered)
    now = now or datetime.datetime.now(datetime.UTC)
    today = now.astimezone(TURKEY).date()
    store = Store(data)
    started = clock()
    sources = read_sources(store, get, today, sleep)
    if unanswered and clock() - started < FIRST_ROUND_LIMIT:
        hosts = ", ".join(sorted({urllib.parse.urlsplit(url).netloc for url, _ in unanswered}))
        print(f"no answer from {hosts}; reading the sources again in {SECOND_ROUND} s", flush=True)
        sleep(SECOND_ROUND)
        sources = read_sources(store, get, today, sleep)

    root = os.path.abspath(data)  # where the runner keeps the files says nothing to a reader
    for source in sources.values():
        if "error" in source:
            source["error"] = source["error"].replace(root, "<data>")

    run_at = now.astimezone(datetime.UTC).isoformat(timespec="seconds")
    old = store.read("status.json")
    count_failures(sources, old, run_at)
    status = {"run_at": run_at, "sources": sources}
    env = [os.environ.get(k) for k in ("GITHUB_SERVER_URL", "GITHUB_REPOSITORY", "GITHUB_RUN_ID")]
    if all(env):
        status["run_url"] = "{}/{}/actions/runs/{}".format(*env)
    if store.changed or old is None or old.get("sources") != sources:
        store.write("status.json", status, "status.schema.json")
    return status


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--data", required=True, help="the data directory (a checkout of the data branch)")
    args = ap.parse_args(argv)
    started = time.monotonic()
    status = run(args.data)
    json.dump(status, sys.stdout, ensure_ascii=False, indent=1)
    print(f"\n{time.monotonic() - started:.0f} s")
    return 0 if all(s["ok"] for s in status["sources"].values()) else 1


if __name__ == "__main__":
    sys.exit(main())
