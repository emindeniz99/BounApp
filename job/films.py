"""films.json: facts and links for each SineBU film, looked up once per film.

The program spreadsheet (cinema.py) gives only a title, written as SineBU
writes it: "KEHANET / SACRIFICE" (Turkish / original) or one title alone.
SineBU's editor page ("Editörden: Bu ayın filmleri neler?") adds credits
for each film of the season: year, genres, runtime and director. This step
reads those credits on every run (one page) and then, for films it has not
looked up yet:

- Wikidata, no key: one SPARQL query finds the films each credited director
  made. A film matches when one of its labels, aliases or original title is
  one of SineBU's titles, its director is SineBU's director, and its first
  release year is within a year of SineBU's (festival premiere and release
  can fall in different years). Exactly one such film must remain; two, or
  none, leave the film unmatched with the reason. A film without credits on
  SineBU's page is not looked up at all: a title alone ("AKIRA", "KEFARET /
  ATONEMENT") also names other films, so it is no proof. An empty result
  beats a wrong film.
- TMDB, only when TMDB_TOKEN is set: the poster path, the overview in
  Turkish and English, the runtime and genres, by the TMDB id Wikidata gives
  or else a TMDB search that must find exactly one film with SineBU's title
  and year.

films.json is the cache: a matched film is never looked up again; an
unmatched one again after RETRY_DAYS, or as soon as SineBU's credits for it
change. Entries are kept after a film leaves the program, so the earlier
screenings of a month keep their facts.
"""

import datetime
import json
import os
import re
import unicodedata
import urllib.parse
from html.parser import HTMLParser

EDITOR_PAGE = "https://sinebu.bogazici.edu.tr/tr/pages/editorden-bu-ayin-filmleri-neler/9000"
SPARQL = "https://query.wikidata.org/sparql"
TMDB_API = "https://api.themoviedb.org/3"
RETRY_DAYS = 7
# Languages a director's name is looked up in. Names in Latin script are the
# same in most of them; "mul" is Wikidata's label for every language.
NAME_LANGS = ("en", "mul", "tr", "fr", "es", "de", "it")
POSTER = re.compile(r"^/\w+\.(jpg|jpeg|png|webp)$")
SEP = "\u001f"  # between the values GROUP_CONCAT joins; never in a label


def fold(text):
    """The form two spellings of a title or name share: lower case, no accents,
    no punctuation, single spaces ("Ōtomo" and "Otomo", "KRALİÇE" and "Kraliçe")."""
    text = unicodedata.normalize("NFKD", text.lower()).replace("ı", "i")
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return " ".join(re.sub(r"[^\w]+", " ", text).split())


def plain(name):
    """A name without accents, case kept: the spelling Wikidata often uses ("Katsuhiro Otomo")."""
    name = unicodedata.normalize("NFKD", name.replace("ı", "i").replace("İ", "I"))
    return "".join(ch for ch in name if not unicodedata.combining(ch))


def titles(title):
    """The folded titles of a program title: "KEHANET / SACRIFICE" -> {"kehanet", "sacrifice"}."""
    return {fold(part) for part in re.split(r"\s+/\s+", title) if fold(part)}


class _Lines(HTMLParser):
    """The page's text, one line per paragraph or <br>."""

    BREAKS = frozenset({"p", "br", "div", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6"})

    def __init__(self):
        super().__init__()
        self.lines, self.skip = [""], 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        if tag in self.BREAKS:
            self.lines.append("")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1)
        if tag in self.BREAKS:
            self.lines.append("")

    def handle_data(self, data):
        if not self.skip:
            self.lines[-1] += data


def credits(page):
    """{folded title: {"year", "directors", "minutes"}} from the editor page.

    Each film's credits are a title line, then "2025 | Aksiyon - Komedi |
    103’ | İngilizce; Türkçe Altyazılı", then "Yönetmen: Romain Gavras".
    """
    parser = _Lines()
    parser.feed(page)
    lines = [" ".join(line.split()) for line in parser.lines if line.strip()]
    found = {}
    for i, line in enumerate(lines):
        m = re.match(r"(\d{4})\s*\|", line)
        if not m or i == 0 or not titles(lines[i - 1]):
            continue
        credit = {"year": int(m[1])}
        if minutes := re.search(r"\|\s*(\d{1,3})\s*['’′]\s*(?:\||$)", line):
            credit["minutes"] = int(minutes[1])
        for after in lines[i + 1 : i + 3]:
            if d := re.match(r"Yönetmen(?:ler)?\s*:\s*(.+)", after):
                names = [" ".join(n.split()) for n in re.split(r",|&|\s+ve\s+", d[1])]
                credit["directors"] = [n for n in names if n]
                break
        found[fold(lines[i - 1])] = credit
    return found


def fetch_credits(get):
    found = credits(get(EDITOR_PAGE).decode("utf-8", "replace"))
    if not found:
        # The page lists credits for every season's films; none means its layout changed.
        raise ValueError(f"no film credits found in {EDITOR_PAGE}")
    return found


def literal(text, lang):
    return json.dumps(text, ensure_ascii=False) + "@" + lang


def query(directors):
    """SPARQL for every film (instance of film or a subclass) any of these people
    directed: one row per film with the names it was found by, and its titles
    in Turkish, English and its original title.

    Only those languages, as a film's labels in every language times its
    release dates times its directors made the answer too big to return."""
    names = sorted({v for n in directors for v in (n, plain(n))})
    values = " ".join(literal(n, lang) for n in names for lang in NAME_LANGS)
    return f"""SELECT ?item
  (GROUP_CONCAT(DISTINCT STR(?label); separator="\\u001f") AS ?foundBy)
  (GROUP_CONCAT(DISTINCT ?name; separator="\\u001f") AS ?names)
  (GROUP_CONCAT(DISTINCT ?year; separator=" ") AS ?years)
  (GROUP_CONCAT(DISTINCT ?director; separator="\\u001f") AS ?directors)
  (SAMPLE(?imdb) AS ?imdbId) (SAMPLE(?tmdb) AS ?tmdbId) (SAMPLE(?letterboxd) AS ?letterboxdId)
WHERE {{
  VALUES ?label {{ {values} }}
  {{ ?person rdfs:label ?label }} UNION {{ ?person skos:altLabel ?label }}
  ?item wdt:P57 ?person; wdt:P31/wdt:P279* wd:Q11424.
  OPTIONAL {{ ?item rdfs:label ?name. FILTER(LANG(?name) IN ("tr", "en", "mul")) }}
  OPTIONAL {{ ?item skos:altLabel ?name. FILTER(LANG(?name) IN ("tr", "en", "mul")) }}
  OPTIONAL {{ ?item wdt:P1476 ?name }}
  OPTIONAL {{ ?item wdt:P577 ?date. BIND(YEAR(?date) AS ?year) }}
  OPTIONAL {{ ?item wdt:P57/rdfs:label ?director. FILTER(LANG(?director) = "en") }}
  OPTIONAL {{ ?item wdt:P345 ?imdb }}
  OPTIONAL {{ ?item wdt:P4947 ?tmdb }}
  OPTIONAL {{ ?item wdt:P6127 ?letterboxd }}
}} GROUP BY ?item"""


def candidates(response):
    """The films in a SPARQL answer, each {"id", "names", "year", "directors", "found_by", ids...};
    found_by holds the director names (folded) the film was found by."""
    films = []
    for row in response["results"]["bindings"]:
        v = {k: x["value"] for k, x in row.items()}
        years = [int(y) for y in v.get("years", "").split() if y.lstrip("-").isdigit()]
        film = {
            "id": v["item"].rsplit("/", 1)[1],
            "names": {fold(n) for n in v.get("names", "").split(SEP) if fold(n)},
            "year": min(years) if years else None,
            "directors": sorted(n for n in v.get("directors", "").split(SEP) if n),
            "found_by": {fold(n) for n in v.get("foundBy", "").split(SEP) if fold(n)},
        }
        if re.fullmatch(r"tt\d+", v.get("imdbId", "")):
            film["imdb"] = v["imdbId"]
        if v.get("tmdbId", "").isdigit():
            film["tmdb"] = int(v["tmdbId"])
        if re.fullmatch(r"[a-z0-9-]+", v.get("letterboxdId", "")):
            film["letterboxd"] = v["letterboxdId"]
        films.append(film)
    return films


def match(title, credit, films):
    """(the "wikidata" entry, None) for the one film that fits, or (None, why not)."""
    if not credit:
        return None, "SineBU's editor page has no credits for this title"
    directors = {fold(n) for n in credit.get("directors", [])}
    if not directors:
        return None, "SineBU's credits name no director"
    names = titles(title)
    by_director = [f for f in films if f["found_by"] & directors]
    titled = [f for f in by_director if f["names"] & names]
    year = credit.get("year")
    fits = [f for f in titled if not (year and f["year"] and abs(f["year"] - year) > 1)]
    if len(fits) > 1:
        return None, f"{len(fits)} Wikidata films fit: " + ", ".join(sorted(f["id"] for f in fits))
    if not fits:
        if titled:
            return None, "the Wikidata film with this title and director is from " + ", ".join(
                str(f["year"]) for f in titled
            )
        if by_director:
            return None, "no Wikidata film by the director has this title"
        return None, "Wikidata has no film by the director"
    f = fits[0]
    entry = {"id": f["id"], "match": "title+director" + ("+year" if year and f["year"] else "")}
    if f["year"]:
        entry["year"] = f["year"]
    if f["directors"]:
        entry["directors"] = f["directors"]
    for key in ("imdb", "tmdb", "letterboxd"):
        if key in f:
            entry[key] = f[key]
    return entry, None


def tmdb_get(get, token, path, **params):
    url = f"{TMDB_API}{path}?{urllib.parse.urlencode(params)}"
    return json.loads(get(url, headers={"Authorization": f"Bearer {token}", "Accept": "application/json"}))


def tmdb_search(get, token, title, year):
    """The TMDB id of the one film titled as SineBU writes it and released within a year of year, else None."""
    names = titles(title)
    parts = re.split(r"\s+/\s+", title)
    found = {}
    for part in parts[-1:] if len(parts) > 1 else parts:  # the original title is the one TMDB knows best
        for r in tmdb_get(get, token, "/search/movie", query=part, include_adult="false").get("results", []):
            released = r.get("release_date") or ""
            if not re.match(r"\d{4}", released) or abs(int(released[:4]) - year) > 1:
                continue
            if {fold(r.get("title") or ""), fold(r.get("original_title") or "")} & names:
                found[r["id"]] = r
    return next(iter(found)) if len(found) == 1 else None


def tmdb_facts(get, token, movie_id):
    """The "tmdb" entry for a TMDB movie: poster, overview, runtime and genres in Turkish and English."""
    tr = tmdb_get(get, token, f"/movie/{movie_id}", language="tr-TR")
    en = tmdb_get(get, token, f"/movie/{movie_id}", language="en-US")
    facts = {"id": movie_id}
    poster = tr.get("poster_path") or en.get("poster_path")
    if poster and POSTER.match(poster):
        facts["poster"] = poster
    overview = {lang: " ".join(d.get("overview", "").split()) for lang, d in (("tr", tr), ("en", en))}
    if overview := {k: v for k, v in overview.items() if v}:
        facts["overview"] = overview
    if isinstance(en.get("runtime"), int) and 0 < en["runtime"] <= 600:
        facts["minutes"] = en["runtime"]
    genres = {lang: [g["name"] for g in d.get("genres", []) if g.get("name")] for lang, d in (("tr", tr), ("en", en))}
    if genres["tr"] or genres["en"]:
        facts["genres"] = {k: v for k, v in genres.items() if v}
    if re.fullmatch(r"tt\d+", en.get("imdb_id") or ""):
        facts["imdb"] = en["imdb_id"]
    return facts


def stale(checked, today):
    return datetime.date.fromisoformat(checked) <= today - datetime.timedelta(days=RETRY_DAYS)


def update(get, old, shown, found, today, token=None):
    """The new films.json document and the errors met.

    old: films.json as on disk (or None); shown: the program titles to cover;
    found: credits(); token: TMDB_TOKEN or None.
    """
    films = {t: dict(e) for t, e in (old or {}).get("films", {}).items()}
    for title in shown:
        entry = films.setdefault(title, {})
        if credit := found.get(fold(title)):
            if entry.get("sinebu") != credit:
                entry["sinebu"] = credit
                entry.pop("checked", None)  # new credits: look the film up again

    todo = [
        t
        for t in shown
        if "wikidata" not in films[t] and ("checked" not in films[t] or stale(films[t]["checked"], today))
    ]
    directors = {n for t in todo for n in films[t].get("sinebu", {}).get("directors", [])}
    errors = []
    if todo:
        try:
            response = {"results": {"bindings": []}}
            if directors:
                answer = get(
                    SPARQL, form={"query": query(directors)}, headers={"Accept": "application/sparql-results+json"}
                )
                response = json.loads(answer)
            known = candidates(response)
            for t in todo:
                wikidata, why = match(t, films[t].get("sinebu"), known)
                films[t]["checked"] = today.isoformat()
                if wikidata:
                    films[t]["wikidata"] = wikidata
                    films[t].pop("unmatched", None)
                else:
                    films[t]["unmatched"] = why
        except Exception as e:  # Wikidata down: try again next run, TMDB may still work
            errors.append(f"Wikidata: {type(e).__name__}: {e}")

    for t in shown:
        if not token:
            break  # no token: TMDB is skipped, silently
        entry = films[t]
        tmdb_id = entry.get("wikidata", {}).get("tmdb")
        old_tmdb = entry.get("tmdb")
        if old_tmdb and ("id" in old_tmdb or not (tmdb_id or stale(old_tmdb["checked"], today))):
            continue
        try:
            facts = {"checked": today.isoformat()}
            how = "wikidata"
            year = entry.get("wikidata", {}).get("year") or entry.get("sinebu", {}).get("year")
            if not tmdb_id and year:
                tmdb_id, how = tmdb_search(get, token, t, year), "search"
            if tmdb_id:
                facts.update(tmdb_facts(get, token, tmdb_id), match=how)
            entry["tmdb"] = facts
        except Exception as e:  # one film's failure leaves the others
            errors.append(f"TMDB {t}: {type(e).__name__}: {e}")
    return {"films": dict(sorted(films.items()))}, errors


def token():
    """TMDB_TOKEN from the environment, or None: without it the step skips TMDB."""
    return os.environ.get("TMDB_TOKEN", "").strip() or None
