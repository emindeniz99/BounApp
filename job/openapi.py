"""openapi.json: an OpenAPI 3.1 description of every file under /api/v2.

python -m job.openapi <dir> writes <dir>/openapi.json. The site deploy runs it
next to job/feeds.py, so the description always matches the schemas it
publishes: each JSON file's response schema is its schema from job/schema,
copied into components. Standard library only: the deploy job installs
nothing.

The schemas refer to each other's parts ("day.schema.json#/$defs/dish_id",
"dishes.schema.json#/properties/..."). Many OpenAPI clients, ChatGPT's GPT
Actions among them, follow only "#/components/schemas/<name>" references, so
each file's $defs become components of their own (Day_dish_id) and a
reference into any other part is replaced by a copy of that part.
"""

import copy
import json
import sys
from pathlib import Path

SCHEMAS = Path(__file__).with_name("schema")
SERVER = "https://boun.app/api/v2"
DOCS = "https://boun.app/api/"

# The data job reads the university's pages at 05:31 and 10:31 Istanbul time
# (data.yml) and redeploys the site; files made at deploy time follow it.
FRESH = "Rewritten by the data job at 05:31 and 10:31 Istanbul time."

YEAR = {"name": "year", "in": "path", "required": True, "description": "Four-digit year.",
        "schema": {"type": "string", "pattern": "^\\d{4}$"}, "example": "2026"}
NOT_FOUND = {"description": "No such file. GitHub Pages answers with the site's HTML 404 page."}


def name_of(file):
    """'day.schema.json' -> 'Day'."""
    return file.removesuffix(".schema.json").title().replace("-", "")


def components(schemas):
    """{component name: schema} from {file name: schema}, with every $ref
    pointing at "#/components/schemas/<name>"."""

    def target(file, pointer):
        node = schemas[file]
        for part in filter(None, pointer.split("/")):
            node = node[part.replace("~1", "/").replace("~0", "~")]
        return node

    def convert(node, file):
        if isinstance(node, list):
            return [convert(n, file) for n in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            ref_file, _, pointer = node["$ref"].partition("#")
            ref_file = ref_file or file
            rest = {k: convert(v, file) for k, v in node.items() if k != "$ref"}
            parts = pointer.strip("/").split("/") if pointer.strip("/") else []
            if not parts:
                return {"$ref": f"#/components/schemas/{name_of(ref_file)}", **rest}
            if len(parts) == 2 and parts[0] == "$defs":
                return {"$ref": f"#/components/schemas/{name_of(ref_file)}_{parts[1]}", **rest}
            return {**convert(copy.deepcopy(target(ref_file, pointer)), ref_file), **rest}
        return {k: convert(v, file) for k, v in node.items()}

    out = {}
    for file, schema in sorted(schemas.items()):
        body = {k: v for k, v in schema.items() if k not in ("$schema", "$id", "$defs")}
        out[name_of(file)] = convert(body, file)
        for key, sub in schema.get("$defs", {}).items():
            out[f"{name_of(file)}_{key}"] = convert(sub, file)
    return out


def json_file(op, summary, description, schema, parameters=(), missing=False):
    responses = {"200": {"description": "The file.", "content": {
        "application/json": {"schema": {"$ref": f"#/components/schemas/{schema}"}}}}}
    if missing:
        responses["404"] = NOT_FOUND
    return {"get": {"operationId": op, "summary": summary, "description": description,
                    **({"parameters": list(parameters)} if parameters else {}), "responses": responses}}


def text_file(op, summary, description, media, parameters=(), missing=False):
    responses = {"200": {"description": "The file.", "content": {media: {"schema": {"type": "string"}}}}}
    if missing:
        responses["404"] = NOT_FOUND
    return {"get": {"operationId": op, "summary": summary, "description": description,
                    **({"parameters": list(parameters)} if parameters else {}), "responses": responses}}


def paths(schema_files):
    return {
        "/days/{year}/{date}.json": json_file(
            "getDay", "The cafeteria menu of one date",
            "Breakfast, lunch and dinner of one Istanbul date, each with its menu types (standard, vegan, "
            "package; vegetarian in the 2019-2026 archive), and every dish it names with category, kcal and "
            "ingredients. Dish names are Turkish. A date without a menu (weekends, holidays) has no file "
            "and answers 404, as does a date whose month is not published yet (status.json says "
            "whether the menu source works). Past dates are never rewritten. The whole history is in all.json. " + FRESH,
            "Day",
            [YEAR, {"name": "date", "in": "path", "required": True,
                    "description": "The Istanbul date, YYYY-MM-DD; its year must equal {year}.",
                    "schema": {"type": "string", "format": "date"}, "example": "2026-12-08"}],
            missing=True),
        "/dishes.json": json_file(
            "getDishes", "Every dish served since 2019",
            "One entry per dish (about 1,300) with its English name, kcal, ingredients, allergen hints, "
            "first and last date served and times served; 'aliases' maps the other ids day files use for it "
            "(older numbers, other spellings) to the current one. About 470 KB. " + FRESH,
            "Dishes"),
        "/dishes/{year}/{date}.json": json_file(
            "getDayDishes", "The catalog entries of one date's dishes",
            "The part of dishes.json that one day file needs, in the same shape: the entry of each dish on that "
            "date's menus, the aliases of the ids the day file uses, and every spelling of those dishes. About "
            "12 KB instead of 470 KB. A date without a day file answers 404. " + FRESH,
            "Dishes",
            [YEAR, {"name": "date", "in": "path", "required": True,
                    "description": "The Istanbul date, YYYY-MM-DD; its year must equal {year}.",
                    "schema": {"type": "string", "format": "date"}, "example": "2026-12-08"}],
            missing=True),
        "/all.json": json_file(
            "getAll", "Every menu and screening in one file",
            "Every day's meals with current dish ids, the dish catalog's search fields and every SineBU "
            "screening. About 1.1 MB: use it for search and statistics, and getDay for one date.",
            "All"),
        "/cinema/{month}.json": json_file(
            "getCinemaMonth", "SineBU screenings of one month",
            "Date, time, title and length of each SineBU film screening at Boğaziçi University in a month. "
            "A month without a program answers 404. Past months are never rewritten.",
            "Cinema",
            [{"name": "month", "in": "path", "required": True, "description": "YYYY-MM.",
              "schema": {"type": "string", "pattern": "^\\d{4}-\\d{2}$"}, "example": "2026-12"}],
            missing=True),
        "/screenings.json": json_file(
            "getScreenings", "Every SineBU screening",
            "The screenings of every cinema month file, by date and time: all.json's list alone, about 110 KB.",
            "Screenings"),
        "/films.json": json_file(
            "getFilms", "Facts and links for each SineBU film",
            "Keyed by the title as the cinema files write it: year, director and runtime from SineBU, "
            "Wikidata, IMDb, TMDB and Letterboxd ids where they match, and TMDB's overview and genres.",
            "Films"),
        "/academic.json": json_file(
            "getAcademic", "Academic dates, past ones kept",
            "Dates from Boğaziçi University's academic calendar (akademiktakvim.bogazici.edu.tr), past dates "
            "included: a date the calendar removes before it ends stays, with gone_since. " + FRESH,
            "Academic"),
        "/academic/{year}.json": json_file(
            "getAcademicYear", "Academic dates of one academic year",
            "The entries of academic.json that end in one academic year, September to August, in the same "
            "shape. academic/index.json lists the years. A year without entries answers 404. " + FRESH,
            "Academic",
            [{"name": "year", "in": "path", "required": True, "description": "The academic year, YYYY-YYYY.",
              "schema": {"type": "string", "pattern": "^\\d{4}-\\d{4}$"}, "example": "2026-2027"}],
            missing=True),
        "/academic/index.json": json_file(
            "getAcademicYears", "The academic years with a file",
            "Each academic year that has a file academic/{year}.json, oldest first, with its number of entries. " + FRESH,
            "AcademicIndex"),
        "/academic-all.ics": text_file(
            "getAcademicCalendarAll", "Every academic date as iCalendar",
            "Every entry of academic.json, back to 2014, as a calendar feed to subscribe to: all-day events, "
            "a removed date cancelled. About 1 MB; academic.ics holds the latest two academic years. " + FRESH,
            "text/calendar"),
        "/academic.ics": text_file(
            "getAcademicCalendar", "Academic dates as iCalendar",
            "The dates of academic.json in the latest academic year and the one before it, as a calendar feed "
            "to subscribe to: all-day events, a removed date cancelled, "
            "Europe/Istanbul as the calendar's zone. " + FRESH,
            "text/calendar"),
        "/sinebu.ics": text_file(
            "getSinebuCalendar", "SineBU screenings as iCalendar",
            "Every screening in the cinema files as a calendar feed to subscribe to: Europe/Istanbul times, "
            "the film's runtime (two hours when unknown), all-day events for days the program gives no time.",
            "text/calendar"),
        "/events.ics": text_file(
            "getEventsCalendar", "University events as iCalendar",
            "The same events as events.json as a calendar feed to subscribe to: Europe/Istanbul times, "
            "all-day events for entries the calendar gives as whole days (midnight to 23:59). May hold no events.",
            "text/calendar"),
        "/events.json": json_file(
            "getEvents", "Upcoming university events",
            "Events from takvim.bogazici.edu.tr that end on the day of the last data run or later, by start time, "
            "Istanbul time. "
            "The list may be empty. " + FRESH,
            "Events"),
        "/announcements.json": json_file(
            "getAnnouncements", "Cafeteria announcements",
            "The newest announcements of yemekhane.bogazici.edu.tr (closures, prices, services), newest "
            "first, in Turkish. " + FRESH,
            "Announcements"),
        "/prices.json": json_file(
            "getPrices", "Cafeteria meal prices and their history",
            "The prices in each price announcement of the cafeteria, in Turkish lira, newest announcement first: "
            "students by meal (breakfast, lunch, dinner), staff and guests by salary band or group as the "
            "announcement labels them, each with the date the prices apply from and the announcement's link. "
            "Every update read since 2024-08 is kept, so the list is the price history. An announcement whose "
            "text is not of a known shape has no prices, only its link and the reason. The newest update of an "
            "audience is the current one when announcements.json's prices names the same id, unless site's newest "
            "table is newer (its stated from, else its first_seen, after the update's from) and gives other "
            "amounts. earlier holds student "
            "prices from before the oldest announcement (since 2008), picked by hand from news, reports, a guide "
            "and a blog, each with its source kind, link, quote and the amount as the source wrote it (as_written), "
            "and its campus when it is one campus's price (meal_named false when the source names no meal); "
            "none is dated on or after an announcement. One whose source gives only a date the price applied on "
            "(date_basis by) or a school year (school_year, with period) is marked approximate. "
            "site holds the price tables on the cafeteria's home page, which give no date: per audience every "
            "table read, newest first, each with first_seen (the day the job first read it) and, where a "
            "university page states one, the date it applies from (stated). " + FRESH,
            "Prices"),
        "/ramadan.json": json_file(
            "getRamadan", "Cafeteria hours during Ramadan",
            "The sahur and iftar (evening) windows in each Ramadan hours announcement of the cafeteria since "
            "2024, newest first, with the first and last day of fasting of that Ramadan by Diyanet's calendar, "
            "the campuses named, and where sahur can be taken away. There is no separate Ramadan menu: the day "
            "files keep lunch and dinner. An announcement whose text is not of a known shape has no hours, only "
            "its link and the reason. " + FRESH,
            "Ramadan"),
        "/shuttle.json": json_file(
            "getShuttle", "Mekik (inter-campus shuttle) routes and departures",
            "Routes and departure times of the university's ring shuttles from mekik.bogazici.edu.tr, "
            "Istanbul time. " + FRESH,
            "Shuttle"),
        "/iett.json": json_file(
            "getIett", "İETT buses 59RK and 59HS: planned departures",
            "Planned departures of İETT lines 59RK and 59HS from both ends for weekdays, Saturday and "
            "Sunday, and each line's notices of the day. Planned times only: no cancellations. " + FRESH,
            "Iett"),
        "/status.json": json_file(
            "getStatus", "The last data run",
            "The last data run that found something new or failed: when it was and, for each source, whether it "
            "worked and how many items it read. A later run that finds nothing new leaves it as it is.",
            "Status"),
        "/menu.rss": text_file(
            "getMenuFeed", "RSS: lunch and dinner",
            "RSS 2.0, one item per day of the latest two months in the data, lunch and dinner in Turkish.",
            "application/rss+xml"),
        "/events.rss": text_file(
            "getEventsFeed", "RSS: upcoming university events",
            "RSS 2.0, one item per event of events.json.", "application/rss+xml"),
        "/announcements.rss": text_file(
            "getAnnouncementsFeed", "RSS: cafeteria announcements",
            "RSS 2.0, one item per announcement of announcements.json.", "application/rss+xml"),
        "/films.rss": text_file(
            "getFilmsFeed", "RSS: SineBU films",
            "RSS 2.0, one item per film of the latest two months' SineBU programs, with its screenings.",
            "application/rss+xml"),
        "/csv/{year}.csv": text_file(
            "getMenuCsv", "A year of menus as CSV",
            "One row per date, meal, menu type and dish: date, meal, variant, category, name (as the day's menu "
            "wrote it), name_en, kcal, dish_id, display_name (the name boun.app shows, from dishes.json). UTF-8 "
            "with a byte order mark. Years from 2019.",
            "text/csv", [YEAR], missing=True),
        "/schema/{name}.schema.json": {"get": {
            "operationId": "getSchema", "summary": "The JSON Schema of a file",
            "description": "The JSON Schema (draft 2020-12) each JSON file is checked against before it is published.",
            "parameters": [{"name": "name", "in": "path", "required": True,
                            "schema": {"type": "string", "enum": sorted(f.removesuffix(".schema.json") for f in schema_files)}}],
            "responses": {"200": {"description": "The schema.",
                                  "content": {"application/schema+json": {"schema": {"type": "object"}}}}}}},
    }


def build(schemas):
    """The OpenAPI document from {file name: JSON Schema}."""
    return {
        "openapi": "3.1.0",
        "info": {
            "title": "boun.app open data",
            "version": "2",
            "summary": "Boğaziçi University cafeteria menus, SineBU films, events and transport as static files.",
            "description": (
                "Read-only static files on GitHub Pages: no key, no sign-up, CORS open to every origin. "
                "Every menu of the Boğaziçi University cafeteria since 2019, the SineBU film program, the "
                "academic calendar, university events, cafeteria announcements and meal prices, the inter-campus shuttle and "
                "İETT's planned times for lines 59RK and 59HS. Keys are English; names and texts stay Turkish "
                "as the university writes them. Dates and times are Istanbul time. boun.app is a student "
                "project, not a university service."
            ),
            "contact": {"name": "boun.app", "url": "https://github.com/emindeniz99/BounApp"},
        },
        "externalDocs": {"description": "Human-readable documentation", "url": DOCS},
        "servers": [{"url": SERVER}],
        "paths": paths(schemas),
        "components": {"schemas": components(schemas)},
    }


def load(folder=SCHEMAS):
    return {p.name: json.loads(p.read_text(encoding="utf-8")) for p in sorted(Path(folder).glob("*.schema.json"))}


def main(root):
    doc = build(load())
    text = json.dumps(doc, ensure_ascii=False, indent=1)
    (Path(root) / "openapi.json").write_text(text + "\n", encoding="utf-8")
    print(f"openapi.json: {len(doc['paths'])} paths, {len(doc['components']['schemas'])} schemas, {len(text) // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
