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

The archive (cinema files of 2019-2024, origin "archive:...") has no
credits: a title, often "TÜRKÇE / ORIGINAL", the screening dates and mostly
a runtime. Those films are matched by title alone, which is only safe when
nothing else could be meant; archive_match has the rule and the numbers it
rests on. Wikidata is searched in batches of titles, one SPARQL query each
(archive_query). An archive film that stays unmatched is asked again after
ARCHIVE_RETRY_DAYS, as the archive never changes and only Wikidata may.
TMDB adds facts to an archive film only by the TMDB id of its Wikidata
match, never by a search (see update).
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
ARCHIVE_RETRY_DAYS = 90
# Wikimedia asks automated clients for a User-Agent naming the tool and a contact.
USER_AGENT = "boun.app-data-job/2 (https://boun.app)"
SPARQL_HEADERS = {"Accept": "application/sparql-results+json", "User-Agent": USER_AGENT}
# Languages a director's name is looked up in. Names in Latin script are the
# same in most of them; "mul" is Wikidata's label for every language.
NAME_LANGS = ("en", "mul", "tr", "fr", "es", "de", "it")
POSTER = re.compile(r"^/\w+\.(jpg|jpeg|png|webp)$")
SEP = "\u001f"  # between the values GROUP_CONCAT joins; never in a label

# Archive matching; the numbers are measured on the archive (see the docstring of archive_match).
WINDOW = 3  # a film SineBU shows as new is from the first screening's year or up to 3 years before
AGREE = 3  # minutes: Wikidata's runtime confirms the program's
DISAGREE = 10  # minutes: Wikidata's runtime rules the film out
BATCH = 10  # titles searched per SPARQL query
# What the archived programs add around a title: a series, a talk, a special screening.
DECORATION = re.compile(
    r"^(?:BAŞKA ÇARŞAMBA - |\(Söyleşi\) |OTİZM DOSTU GÖSTERİM |PABLO LARRAIN: )"
    r"|(?: Seans Sonrası Yönetmen Katılımlı Söyleşi| SİYAH BEYAZ)$"
)
ARTICLES = frozenset({"the", "a", "an", "le", "la", "les", "l", "il", "lo", "el", "los", "las", "der", "das"})
QUALIFIER = r"\s*\([^()]*\)\s*$"  # "Balina (film, 2022)": Wikidata's way to tell two labels apart
# The consonants a name's skeleton keeps: letters that rarely carry an accent
# in film titles, so SPARQL can compare them without Unicode normalisation.
SKELETON = "bdfhjklmpqrtvwx"
# Items the search may return: films (and common subclasses), or anything
# with a director, a TMDB movie id or a Letterboxd id. Wikidata's search
# cannot follow subclass chains; the query checks "film" properly afterwards.
FILM_SEARCH = (
    "haswbstatement:P31=Q11424|P31=Q24869|P31=Q93204|P31=Q29168811|P31=Q202866|P31=Q506240|P31=Q24862"
    "|P4947|P6127|P57"
)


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


def parts(title):
    """An archive title's names without what the program adds around them, split at "/"
    ("FINAL CUT/KESTİK" too, but not "8 1/2")."""
    title = DECORATION.sub("", title)
    return [p.strip() for p in re.split(r"(?<!\d)\s*/\s*|\s*/\s*(?!\d)", title) if p.strip()]


def key(name):
    """What two names of one film share: fold() without a trailing qualifier
    ("Balina (film, 2022)") and a leading article ("The Killing of Two Lovers")."""
    words = fold(re.sub(QUALIFIER, "", name)).split()
    if len(words) > 1 and words[0] in ARTICLES:
        words = words[1:]
    return " ".join(words)


def search_text(name):
    """A name as Wikidata's search reads it: lower case without accents, apostrophes kept
    ("jacob's ladder" is found, "jacob s ladder" is not), and İ read as i ("TİTANE")."""
    name = unicodedata.normalize("NFKD", name.replace("İ", "i").replace("I", "i").lower().replace("’", "'"))
    name = "".join(ch for ch in name if not unicodedata.combining(ch)).replace("ı", "i")
    return " ".join(re.sub(r"[^\w']+", " ", name).split())


def searchable(name):
    """Two letters ("AN", "NO") name thousands of items; such a title is not searched."""
    return len(re.sub(r"[^a-z]", "", search_text(name))) >= 3


def skeleton(name):
    """The consonants of key(name): SPARQL keeps a label whose consonants end with these."""
    return "".join(ch for ch in key(name) if ch in SKELETON or ch.isdigit() and ch.isascii())


def _accented():
    """{consonant: its accented lower-case letters}, for SPARQL to fold them as key() does."""
    found = {}
    for ch in map(chr, (*range(0xC0, 0x250), *range(0x1E00, 0x1F00))):
        base = "".join(c for c in unicodedata.normalize("NFKD", ch) if not unicodedata.combining(c))
        if ch.islower() and base in SKELETON and base != ch:
            found.setdefault(base, []).append(ch)
    return {base: "".join(chars) for base, chars in sorted(found.items())}


def _label_skeleton(var):
    """SPARQL for skeleton() of a label, without dropping its article: an article
    adds at most two consonants ("the", "der"), so a label fits when its skeleton
    ends with the title's and is at most two letters longer."""
    expr = f'LCASE(REPLACE({var}, "{QUALIFIER.replace(chr(92), chr(92) * 2)}", ""))'
    for base, chars in _accented().items():
        expr = f'REPLACE({expr}, "[{chars}]", "{base}")'
    return f'REPLACE({expr}, "[^{SKELETON}0-9]", "")'


def archive_query(texts):
    """SPARQL for the films whose label or alias, in any language, contains one of
    these search texts as words, with their names that may equal the title
    (labels, aliases and original titles, tagged kind@language), publication
    years, runtimes, directors and ids. One row per (search text, film).

    The search is Wikidata's own (CirrusSearch through the MWAPI service): it
    folds case and accents, so "kacis" finds "Kaçış". A label is returned only
    when its consonants fit the title's (skeleton), which keeps the answer
    small; key() then decides in Python."""
    values = " ".join(f"({json.dumps(t, ensure_ascii=False)} {json.dumps(skeleton(t))})" for t in texts)
    return f"""SELECT ?s ?item
  (GROUP_CONCAT(DISTINCT ?tagged; separator="\\u001f") AS ?names)
  (GROUP_CONCAT(DISTINCT ?lang; separator=" ") AS ?langs)
  (GROUP_CONCAT(DISTINCT ?year; separator=" ") AS ?years)
  (GROUP_CONCAT(DISTINCT ?seconds; separator=" ") AS ?durations)
  (GROUP_CONCAT(DISTINCT ?director; separator="\\u001f") AS ?directors)
  (SAMPLE(?imdb) AS ?imdbId) (SAMPLE(?tmdb) AS ?tmdbId) (SAMPLE(?letterboxd) AS ?letterboxdId)
WHERE {{
  {{ SELECT DISTINCT ?s ?item ?tagged WHERE {{
    hint:Query hint:optimizer "None".
    VALUES (?s ?key) {{ {values} }}
    BIND(CONCAT('inlabel:"', ?s, '" {FILM_SEARCH}') AS ?search)
    SERVICE wikibase:mwapi {{
      bd:serviceParam wikibase:api "Search"; wikibase:endpoint "www.wikidata.org";
        mwapi:srsearch ?search; mwapi:srlimit "max"; mwapi:srnamespace "0".
      ?item wikibase:apiOutputItem mwapi:title.
    }}
    {{ ?item rdfs:label ?name BIND("label" AS ?kind) }} UNION {{ ?item skos:altLabel ?name BIND("alias" AS ?kind) }}
    UNION {{ ?item wdt:P1476 ?name BIND("title" AS ?kind) }}
    BIND({_label_skeleton("STR(?name)")} AS ?skeleton)
    FILTER(STRENDS(?skeleton, ?key) && STRLEN(?skeleton) <= STRLEN(?key) + 2)
    BIND(CONCAT(?kind, "@", LANG(?name), "|", STR(?name)) AS ?tagged)
  }} }}
  ?item wdt:P31/wdt:P279* wd:Q11424.
  {{ BIND(1 AS ?one) }} UNION {{ ?item wdt:P364/wdt:P424 ?lang }}
  UNION {{ ?item wdt:P577 ?date BIND(YEAR(?date) AS ?year) }}
  UNION {{ ?item p:P2047/psn:P2047/wikibase:quantityAmount ?seconds }}
  UNION {{
    ?item wdt:P57 ?person.
    OPTIONAL {{ ?person rdfs:label ?en FILTER(LANG(?en) = "en") }}
    OPTIONAL {{ ?person rdfs:label ?mul FILTER(LANG(?mul) = "mul") }}
    BIND(COALESCE(?en, ?mul) AS ?director)
  }}
  UNION {{ ?item wdt:P345 ?imdb }} UNION {{ ?item wdt:P4947 ?tmdb }} UNION {{ ?item wdt:P6127 ?letterboxd }}
}} GROUP BY ?s ?item"""


def archive_candidates(response):
    """{search text: [film]} from archive_query's answer; a film is {"id", "names":
    [(kind, language, name)], "langs", "year", "minutes", "directors", ids...}."""
    found = {}
    for row in response["results"]["bindings"]:
        v = {k: x["value"] for k, x in row.items()}
        names = []
        for tagged in v.get("names", "").split(SEP):
            tag, _, name = tagged.partition("|")
            kind, _, lang = tag.partition("@")
            if name:
                names.append((kind, lang, name))
        years = [int(y) for y in v.get("years", "").split() if y.lstrip("-").isdigit()]
        seconds = [float(s) for s in v.get("durations", "").split() if re.fullmatch(r"\d+(\.\d+)?", s)]
        film = {
            "id": v["item"].rsplit("/", 1)[1],
            "names": names,
            "langs": {lang.split("-")[0] for lang in v.get("langs", "").split()},
            "year": min(years) if years else None,
            "minutes": sorted({round(s / 60) for s in seconds if s > 0}),
            "directors": sorted(n for n in v.get("directors", "").split(SEP) if n),
        }
        if re.fullmatch(r"tt\d+", v.get("imdbId", "")):
            film["imdb"] = v["imdbId"]
        if v.get("tmdbId", "").isdigit():
            film["tmdb"] = int(v["tmdbId"])
        if re.fullmatch(r"[a-z0-9-]+", v.get("letterboxdId", "")):
            film["letterboxd"] = v["letterboxdId"]
        found.setdefault(v["s"], []).append(film)
    return found


def plausible(kind, lang, film):
    """Whether SineBU would call a film by this name: its Turkish, English or
    every-language ("mul") name, its original title, or its name in the language
    it was made in. Not "Ema", the Estonian label of Sorogoyen's "Madre"."""
    base = lang.split("-")[0]
    return kind == "title" or base in ("tr", "en", "mul") or base in film["langs"]


def runtime_gap(film, minutes):
    """Minutes between Wikidata's runtime and the program's, or None when either is unknown."""
    if not film["minutes"] or not minutes:
        return None
    return min(abs(a - b) for a in film["minutes"] for b in minutes)


def archive_match(title, year, minutes, found):
    """(the "wikidata" entry, None) for the one film an archive title can only
    mean, or (None, why not). year: the year of the first screening; minutes:
    the runtimes the program gives (often one, sometimes none); found:
    archive_candidates().

    A film is a candidate when one of its plausible() names equals (key()) a
    part of the title. Candidates out after year + 1, or whose runtime is more
    than DISAGREE minutes off the program's, are dropped. Then:

    - "titles": a title with two parts ("CLOSE / YAKIN") whose both parts name
      one film, and no other, takes it if it is from year - WINDOW to year, or
      older with a runtime within AGREE minutes of the program's.
    - "title": otherwise exactly one candidate may be from year - WINDOW to
      year + 1 (from year at the latest), and when older candidates or ones
      without a year exist, its runtime must agree with the program's and
      none of theirs may: "UNDERGROUND" in a classics series with no runtime
      is Kusturica's 1995 film, not Dupuis's 2020 one.

    match says what agreed: titles or title, +year, +runtime.

    Measured on the 210 archive titles (2019-2024) on 2026-12-07: the 24 films
    both parts of a title name were from 0 to 1 year before their first
    screening, the 93 that one title names from 0 to 3 years before (the
    cinema was closed from 2020-03 to 2022-03). For those 24, Wikidata's
    runtime was within 3 minutes of the program's 20 times and within 8
    every time, so 3 confirms and over 10 rules out.

    The film taken must also have an IMDb or TMDB id (archive_entry)."""
    names = parts(title)
    if not any(searchable(n) for n in names):
        return None, "the title is too short to search for"
    films = {}  # id -> (film, indexes of the parts that name it)
    for i, name in enumerate(names):
        for f in found.get(search_text(name), []):
            if any(key(n) == key(name) and plausible(kind, lang, f) for kind, lang, n in f["names"]):
                films.setdefault(f["id"], (f, set()))[1].add(i)
    if not films:
        return None, "no Wikidata film has this title"
    live = [
        (f, which)
        for f, which in films.values()
        if not (f["year"] and f["year"] > year + 1) and (runtime_gap(f, minutes) or 0) <= DISAGREE
    ]
    if not live:
        return None, "the Wikidata films with this title are newer or differ in runtime"

    def agrees(f):
        gap = runtime_gap(f, minutes)
        return gap is not None and gap <= AGREE

    def recent(f):
        return f["year"] is not None and year - WINDOW <= f["year"] <= year + 1

    if len(names) > 1:
        both = [f for f, which in live if len(which) == len(names)]
        if len(both) > 1:
            return None, f"{len(both)} Wikidata films have both titles: " + ", ".join(sorted(f["id"] for f in both))
        if both and both[0]["year"] and both[0]["year"] <= year and (recent(both[0]) or agrees(both[0])):
            f = both[0]
            how = "titles" + ("+year" if recent(f) else "") + ("+runtime" if agrees(f) else "")
            return archive_entry(f, how)
    new = [f for f, _ in live if recent(f)]
    rest = [f for f, _ in live if not recent(f)]
    if len(new) > 1:
        return None, f"{len(new)} Wikidata films of {year - WINDOW}-{year + 1} have this title: " + ", ".join(
            sorted(f["id"] for f in new)
        )
    if not new:
        years = sorted({str(f["year"]) if f["year"] else "an unknown year" for f in rest})
        return None, "the Wikidata films with this title are from " + ", ".join(years)
    f = new[0]
    if f["year"] > year:
        return None, f"the one recent Wikidata film with this title is from {f['year']}, after the screening"
    if rest and not agrees(f):
        return None, "films of other or unknown years have this title too and the runtime does not tell them apart"
    if any(agrees(o) for o in rest):
        return None, "an older film with this title has the same runtime"
    return archive_entry(f, "title+year" + ("+runtime" if agrees(f) else ""))


def archive_entry(f, how):
    """archive_match's answer for the film f; a film without an IMDb or TMDB id
    is not taken: such an item is a bare label and date nobody can check."""
    if "imdb" not in f and "tmdb" not in f:
        return None, f"the one Wikidata film that fits ({f['id']}) has no IMDb or TMDB id to check it by"
    entry = {"id": f["id"], "match": how, "year": f["year"]}
    if f["directors"]:
        entry["directors"] = f["directors"]
    for k in ("imdb", "tmdb", "letterboxd"):
        if k in f:
            entry[k] = f[k]
    return entry, None


def archive_titles(cinema_docs):
    """{title: {"year": first screening's year, "minutes": [runtimes]}} for the
    films of the archived cinema files (origin "archive:...")."""
    found = {}
    for doc in cinema_docs:
        if not doc.get("origin", "").startswith("archive:"):
            continue
        for s in doc["screenings"]:
            a = found.setdefault(s["title"], {"year": int(s["date"][:4]), "minutes": []})
            a["year"] = min(a["year"], int(s["date"][:4]))
            if s.get("minutes") and s["minutes"] not in a["minutes"]:
                a["minutes"] = sorted([*a["minutes"], s["minutes"]])
    return found


def look_up_archive(get, films, todo, today):
    """Match the archive titles in todo ({title: archive_titles() value}) into
    films, BATCH search texts per query; returns the errors. The first failing
    query stops the lookup: the titles left are asked on the next run."""
    texts = sorted({search_text(n) for t in todo for n in parts(t) if searchable(n)})
    found, done, errors = {}, set(), []
    for i in range(0, len(texts), BATCH):
        batch = texts[i : i + BATCH]
        form = {"query": archive_query(batch)}
        try:
            try:
                answer = get(SPARQL, form=form, headers=SPARQL_HEADERS)
            except Exception:  # Wikidata answered 502 to 2 of 110 queries on 2026-12-07; once more
                answer = get(SPARQL, form=form, headers=SPARQL_HEADERS)
            for text, candidates in archive_candidates(json.loads(answer)).items():
                found.setdefault(text, []).extend(candidates)
            done.update(batch)
        except Exception as e:  # Wikidata down: the rest wait for the next run
            errors.append(f"Wikidata (archive): {type(e).__name__}: {e}")
            break
    for title, a in todo.items():
        if not all(search_text(n) in done for n in parts(title) if searchable(n)):
            continue
        wikidata, why = archive_match(title, a["year"], a["minutes"], found)
        entry = films.setdefault(title, {})
        entry["checked"] = today.isoformat()
        if wikidata:
            entry["wikidata"] = wikidata
            entry.pop("unmatched", None)
        else:
            entry["unmatched"] = why
    return errors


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


def stale(checked, today, days=RETRY_DAYS):
    return datetime.date.fromisoformat(checked) <= today - datetime.timedelta(days=days)


def update(get, old, shown, found, today, token=None, archive=None):
    """The new films.json document and the errors met.

    old: films.json as on disk (or None); shown: the program titles to cover;
    found: credits(); token: TMDB_TOKEN or None; archive: archive_titles(), the
    archived films (a title also in shown is left to the credits).

    TMDB adds facts to an archive film only by the TMDB id its Wikidata match
    gives. A search is not enough there: the archive gives no director and no
    year to check a result against, and its matches could not be tried
    against TMDB before they went live (the job's token is a secret of the
    data workflow), so a search-made archive match would be unverified.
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
                answer = get(SPARQL, form={"query": query(directors)}, headers=SPARQL_HEADERS)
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

    archive = {t: a for t, a in (archive or {}).items() if t not in shown}
    waiting = {
        t: a
        for t, a in sorted(archive.items())
        if "wikidata" not in films.get(t, {})
        and ("checked" not in films.get(t, {}) or stale(films[t]["checked"], today, ARCHIVE_RETRY_DAYS))
    }
    if waiting:
        errors += look_up_archive(get, films, waiting, today)

    by_id = [t for t in sorted(archive) if "tmdb" in films.get(t, {}).get("wikidata", {})]
    for t in [*shown, *by_id]:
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
