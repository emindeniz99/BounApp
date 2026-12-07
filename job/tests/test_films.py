"""films.json must link each SineBU film to the right film or to none.

A wrong film is worse than no film: the sheet would show another film's
director and send the reader to its IMDb page. So the tests below are mostly
about what must NOT match. The Wikidata answer is the real one of 2026-12-07
(fixtures/wikidata_films_2026-12-07.json, trimmed); the TMDB answers are
written for the tests in the shape TMDB's API reference gives
(developer.themoviedb.org: movie details, search movie). No test uses the
network.
"""

import copy
import datetime
import json
import urllib.parse

import pytest

from job import films
from job.files import validators
from job.tests.fakes import fixture

TODAY = datetime.date(2026, 12, 7)
TOKEN = "test-token-not-real"  # noqa: S105
DECEMBER = [
    "GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK",
    "KEFARET / ATONEMENT",
    "EN SEVDİĞİM / THE BELOVED",
    "AKIRA",
    "DEVRİNİN ADAMI / A MAN OF HIS TIME",
    "BURUK NOEL / BITTER CHRISTMAS",
]
WIKIDATA = json.loads(fixture("wikidata_films_2026-12-07.json"))


@pytest.fixture(scope="module")
def credits():
    return films.credits(fixture("sinebu_editor_2026-12-07.html").decode())


class Net:
    """get() for films.update: Wikidata answers with answer, TMDB from the fixtures."""

    def __init__(self, answer=WIKIDATA, fail=()):
        self.answer, self.fail, self.calls = answer, fail, []

    def __call__(self, url, form=None, headers=None):
        self.calls.append((url, headers, form))
        if any(url.startswith(f) for f in self.fail):
            raise OSError(f"connection refused: {url.split('?')[0]}")
        if url == films.SPARQL:
            return json.dumps(self.answer).encode()
        if url.startswith(films.TMDB_API):
            assert headers["Authorization"] == f"Bearer {TOKEN}"
            path, query = url[len(films.TMDB_API) :].split("?")
            q = dict(urllib.parse.parse_qsl(query))
            if path == "/search/movie":
                return fixture("tmdb_search_gunesin.json") if q["query"].startswith("GÜNEŞİN") else b'{"results": []}'
            return fixture(f"tmdb_movie_{path.rsplit('/', 1)[1]}_{q['language']}.json")
        raise AssertionError(f"unexpected URL {url}")

    def asked(self, prefix):
        return [u for u, _, _ in self.calls if u.startswith(prefix)]


def without(*ids):
    """The Wikidata answer without these items."""
    answer = copy.deepcopy(WIKIDATA)
    answer["results"]["bindings"] = [
        b for b in answer["results"]["bindings"] if b["item"]["value"].rsplit("/", 1)[1] not in ids
    ]
    return answer


def row(item, names, years, found_by, directors=None):
    """One film as the SPARQL answer gives it."""

    def lit(value):
        return {"type": "literal", "value": value}

    return {
        "item": {"type": "uri", "value": f"http://www.wikidata.org/entity/{item}"},
        "names": lit(films.SEP.join(names)),
        "years": lit(" ".join(map(str, years))),
        "foundBy": lit(found_by),
        "directors": lit(directors or found_by),
    }


def check(doc):
    errors = list(validators()["films.schema.json"].iter_errors(doc))
    assert not errors, errors[0].message


def test_credits_give_year_director_and_runtime_for_all_eight_films(credits):
    assert len(credits) == 8
    assert credits["akira"] == {"year": 1988, "minutes": 125, "directors": ["Katsuhiro Ōtomo"]}
    assert credits[films.fold("KEFARET / ATONEMENT")] == {"year": 2026, "minutes": 118, "directors": ["Reed Van Dyk"]}
    assert credits[films.fold("GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK")]["directors"] == ["Murad Zaloğlu"]


def test_a_page_without_credits_fails_the_step_instead_of_unmatching_every_film():
    with pytest.raises(ValueError, match="no film credits"):
        films.fetch_credits(lambda url: b"<html><body><p>Yeni sayfa</p></body></html>")


def test_fold_joins_the_spellings_sinebu_and_wikidata_use():
    assert films.fold("KRALİÇE ZOR DURUMDA") == films.fold("Kraliçe Zor Durumda") == "kralice zor durumda"
    assert films.fold("Katsuhiro Ōtomo") == films.fold("Katsuhiro Otomo")
    assert films.fold("BITTER") == "bitter"  # an English title in capitals is not read as Turkish "bıtter"
    assert films.titles("KEHANET / SACRIFICE") == {"kehanet", "sacrifice"}


def test_query_asks_for_both_spellings_of_a_name_and_quotes_safely():
    q = films.query(["Katsuhiro Ōtomo", 'Jean "Le Fou"'])
    assert '"Katsuhiro Ōtomo"@en' in q and '"Katsuhiro Otomo"@mul' in q
    assert '"Jean \\"Le Fou\\""@en' in q


def test_seven_of_eight_films_match_and_the_turkish_one_wikidata_lacks_does_not(credits):
    shown = DECEMBER + ["KEHANET / SACRIFICE", "KRALİÇE ZOR DURUMDA / QUEEN AT SEA"]
    net = Net()
    doc, errors = films.update(net, None, shown, credits, TODAY)
    assert errors == []
    check(doc)
    got = {t: e.get("wikidata", {}).get("id") for t, e in doc["films"].items()}
    assert got == {
        "AKIRA": "Q1905968",
        "BURUK NOEL / BITTER CHRISTMAS": "Q134839394",
        "DEVRİNİN ADAMI / A MAN OF HIS TIME": "Q139078156",
        "EN SEVDİĞİM / THE BELOVED": "Q132240260",
        "GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK": None,
        "KEFARET / ATONEMENT": "Q139374446",  # Reed Van Dyk's, 2026
        "KEHANET / SACRIFICE": "Q125757803",
        "KRALİÇE ZOR DURUMDA / QUEEN AT SEA": "Q137836706",
    }
    assert doc["films"]["GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK"]["unmatched"] == "Wikidata has no film by the director"
    akira = doc["films"]["AKIRA"]["wikidata"]
    assert akira == {
        "id": "Q1905968",
        "match": "title+director+year",
        "year": 1988,
        "directors": ["Katsuhiro Otomo"],
        "imdb": "tt0094625",
        "tmdb": 149,
        "letterboxd": "akira",
    }
    assert len(net.asked(films.SPARQL)) == 1  # every film in one query
    assert "tmdb" not in doc["films"]["AKIRA"]  # no token, no TMDB


def test_the_2007_atonement_whose_turkish_title_is_kefaret_is_not_taken(credits):
    # Joe Wright's Atonement carries the Turkish label "Kefaret", so by title
    # alone it is a perfect match; SineBU screens Reed Van Dyk's 2026 film.
    answer = without("Q139374446")
    answer["results"]["bindings"].append(row("Q1626186", ["Atonement", "Kefaret"], [2007], "Joe Wright"))
    doc, _ = films.update(Net(answer), None, ["KEFARET / ATONEMENT"], credits, TODAY)
    assert doc["films"]["KEFARET / ATONEMENT"]["unmatched"] == "Wikidata has no film by the director"
    assert "wikidata" not in doc["films"]["KEFARET / ATONEMENT"]


def test_a_title_and_director_that_agree_are_refused_when_the_year_is_far_off(credits):
    # A remake by the same director, or SineBU crediting a new film whose item
    # is missing while an old one of the same name exists.
    found = {**credits, "akira": {"year": 2026, "directors": ["Katsuhiro Ōtomo"]}}
    doc, _ = films.update(Net(), None, ["AKIRA"], found, TODAY)
    assert doc["films"]["AKIRA"]["unmatched"] == "the Wikidata film with this title and director is from 1988"


def test_another_film_by_the_same_director_is_not_taken(credits):
    # Without Sacrifice in the answer, Gavras's Athena (2022) is all there is.
    doc, _ = films.update(Net(without("Q125757803")), None, ["KEHANET / SACRIFICE"], credits, TODAY)
    assert doc["films"]["KEHANET / SACRIFICE"]["unmatched"] == "no Wikidata film by the director has this title"


def test_two_films_that_fit_equally_leave_the_film_unmatched(credits):
    answer = copy.deepcopy(WIKIDATA)
    answer["results"]["bindings"].append(row("Q99999999", ["Akira"], [1989], "Katsuhiro Otomo"))
    doc, _ = films.update(Net(answer), None, ["AKIRA"], credits, TODAY)
    assert doc["films"]["AKIRA"]["unmatched"] == "2 Wikidata films fit: Q1905968, Q99999999"


def test_a_film_without_credits_is_not_looked_up_by_title_alone(credits):
    net = Net()
    doc, _ = films.update(net, None, ["YENİ FİLM / NEW FILM"], credits, TODAY)
    assert doc["films"]["YENİ FİLM / NEW FILM"] == {
        "checked": "2026-12-07",
        "unmatched": "SineBU's editor page has no credits for this title",
    }
    assert net.asked(films.SPARQL) == []  # no director to ask about, so no query


def test_each_film_is_looked_up_once_and_an_unmatched_one_again_after_a_week(credits):
    doc, _ = films.update(Net(), None, DECEMBER, credits, TODAY)
    quiet = Net(fail=("https://",))  # any request would fail the test below
    again, errors = films.update(quiet, doc, DECEMBER, credits, TODAY + datetime.timedelta(days=6))
    assert (again, errors) == (doc, [])
    assert quiet.calls == []

    net = Net()
    later, _ = films.update(net, doc, DECEMBER, credits, TODAY + datetime.timedelta(days=7))
    assert len(net.asked(films.SPARQL)) == 1
    body = net.calls[0][2]["query"]
    assert "Murad Zalo" in body and "Otomo" not in body  # only the unmatched film is asked about
    assert later["films"]["GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK"]["checked"] == "2026-12-14"
    assert later["films"]["AKIRA"] == doc["films"]["AKIRA"]


def test_new_credits_for_an_unmatched_film_are_tried_at_once(credits):
    doc, _ = films.update(Net(), None, ["KEFARET / ATONEMENT"], {}, TODAY)
    assert "wikidata" not in doc["films"]["KEFARET / ATONEMENT"]
    tomorrow = TODAY + datetime.timedelta(days=1)
    doc, _ = films.update(Net(), doc, ["KEFARET / ATONEMENT"], credits, tomorrow)
    assert doc["films"]["KEFARET / ATONEMENT"]["wikidata"]["id"] == "Q139374446"


def test_wikidata_down_is_an_error_and_the_films_are_asked_again_next_run(credits):
    doc, errors = films.update(Net(fail=(films.SPARQL,)), None, ["AKIRA"], credits, TODAY)
    assert errors == ["Wikidata: OSError: connection refused: https://query.wikidata.org/sparql"]
    assert "checked" not in doc["films"]["AKIRA"]
    doc, errors = films.update(Net(), doc, ["AKIRA"], credits, TODAY)
    assert errors == [] and doc["films"]["AKIRA"]["wikidata"]["id"] == "Q1905968"


def test_without_a_token_tmdb_is_skipped_silently(credits, monkeypatch):
    monkeypatch.delenv("TMDB_TOKEN", raising=False)
    assert films.token() is None
    net = Net()
    doc, errors = films.update(net, None, DECEMBER, credits, TODAY, films.token())
    assert errors == [] and net.asked(films.TMDB_API) == []
    assert all("tmdb" not in e for e in doc["films"].values())


def test_with_a_token_tmdb_adds_poster_overview_runtime_and_genres_by_wikidatas_id(credits):
    net = Net()
    doc, errors = films.update(net, None, ["KEFARET / ATONEMENT"], credits, TODAY, TOKEN)
    assert errors == []
    check(doc)
    assert doc["films"]["KEFARET / ATONEMENT"]["tmdb"] == {
        "checked": "2026-12-07",
        "id": 1484085,
        "match": "wikidata",
        "poster": "/fixtureAtonementTr.jpg",
        "overview": {"tr": "Testler için yazılmış bir özet.", "en": "A summary written for the tests."},
        "minutes": 118,
        "genres": {"tr": ["Dram", "Savaş"], "en": ["Drama", "War"]},
        "imdb": "tt36789083",
    }
    assert net.asked(films.TMDB_API + "/search") == []  # Wikidata's id is used, not a search
    assert TOKEN not in json.dumps(doc)
    # Once fetched, never again.
    quiet = Net(fail=("https://",))
    assert films.update(quiet, doc, ["KEFARET / ATONEMENT"], credits, TODAY, TOKEN) == (doc, [])


def test_tmdb_search_takes_the_one_film_with_sinebus_title_and_year(credits):
    # Wikidata has no item for this film. TMDB has two films of this title;
    # only one is from 2025 (the 2011 one is a documentary), and "Güneşin
    # Altında" (2025) is another title.
    doc, errors = films.update(Net(), None, ["GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK"], credits, TODAY, TOKEN)
    assert errors == []
    check(doc)
    tmdb = doc["films"]["GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK"]["tmdb"]
    assert tmdb == {
        "checked": "2026-12-07",
        "id": 9990001,
        "match": "search",
        "minutes": 82,
        "genres": {"tr": ["Dram"], "en": ["Drama"]},
    }


def test_tmdb_search_without_a_fitting_film_stores_nothing_and_retries_after_a_week(credits):
    found = {**credits, films.fold("GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK"): {"year": 2019, "directors": ["Murad Zaloğlu"]}}
    doc, _ = films.update(Net(), None, ["GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK"], found, TODAY, TOKEN)
    assert doc["films"]["GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK"]["tmdb"] == {"checked": "2026-12-07"}
    net = Net()
    films.update(net, doc, ["GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK"], found, TODAY + datetime.timedelta(days=7), TOKEN)
    assert len(net.asked(films.TMDB_API + "/search")) == 1


def test_one_film_tmdb_cannot_answer_is_reported_and_the_others_still_get_theirs(credits):
    net = Net(fail=(films.TMDB_API + "/search",))
    doc, errors = films.update(
        net, None, ["GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK", "KEFARET / ATONEMENT"], credits, TODAY, TOKEN
    )
    assert errors == [
        "TMDB GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK: OSError: connection refused: https://api.themoviedb.org/3/search/movie"
    ]
    assert "tmdb" not in doc["films"]["GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK"]
    assert doc["films"]["KEFARET / ATONEMENT"]["tmdb"]["id"] == 1484085
    assert TOKEN not in " ".join(errors)


# The archive (2019-2024): titles with no credits. ARCHIVE is Wikidata's real
# answer of 2026-12-07 to archive_query for the titles below.
ARCHIVE = json.loads(fixture("wikidata_archive_2026-12-07.json"))
FOUND = films.archive_candidates(ARCHIVE)


class ArchiveNet(Net):
    """Wikidata answers every archive query with ARCHIVE (the batches' rows are all in it)."""

    def __init__(self, answer=ARCHIVE, fail=(), flaky=0):
        super().__init__(answer, fail)
        self.flaky = flaky  # this many SPARQL requests fail before the others answer

    def __call__(self, url, form=None, headers=None):
        if url == films.SPARQL and self.flaky:
            self.flaky -= 1
            self.calls.append((url, headers, form))
            raise OSError("HTTP Error 502: Bad Gateway")
        return super().__call__(url, form, headers)


def archive_match(title, year, minutes=()):
    return films.archive_match(title, year, list(minutes), FOUND)


def test_an_archive_title_loses_what_the_program_adds_and_splits_at_any_slash():
    assert films.parts("BAŞKA ÇARŞAMBA - LA BELLE ÉPOQUE / YENİ BAŞTAN") == ["LA BELLE ÉPOQUE", "YENİ BAŞTAN"]
    assert films.parts("YUVA Seans Sonrası Yönetmen Katılımlı Söyleşi") == ["YUVA"]
    assert films.parts("FINAL CUT/KESTİK") == ["FINAL CUT", "KESTİK"]
    assert films.parts("8 1/2") == ["8 1/2"]  # Fellini's, not two titles


def test_names_compare_without_case_accents_articles_or_wikidatas_qualifier():
    assert films.key("Balina (film, 2022)") == films.key("BALİNA")
    assert films.key("The Killing of Two Lovers") == films.key("KILLING OF TWO LOVERS")
    assert films.key("L’immensità") == films.key("L’IMMENSITA")
    assert films.key("An") == "an"  # a title that is only an article keeps it
    # Wikidata's search needs the apostrophe and reads İ as i.
    assert films.search_text("JACOB’S LADDER") == "jacob's ladder"
    assert films.search_text("TİTANE") == "titane" and films.search_text("KAÇIŞ") == "kacis"


def test_the_sparql_prefilter_folds_accented_consonants_as_key_does():
    # Wikidata's labels keep their accents; key() drops them. The query maps
    # each accented consonant to its letter so a Czech "ř" still fits "R".
    accented = films._accented()
    assert "ř" in accented["r"] and "ł" not in accented.get("l", "")  # ł has no decomposition, key() keeps it
    assert films.skeleton("THE WHALE") == "whl" and films.skeleton("Balina (film, 2022)") == "bl"
    assert 'mwapi:srsearch ?search' in films.archive_query(["kacis"])


def test_a_title_another_film_also_had_takes_the_one_the_runtime_confirms():
    # "EMA": Larraín's Ema (2019, 102 min) and Kõusaar's Estonian "Ema" (2016, 89 min).
    entry, why = archive_match("EMA", 2019, [102])
    assert why is None
    assert entry == {
        "id": "Q56276462",
        "match": "title+year+runtime",
        "year": 2019,
        "directors": ["Pablo Larraín"],
        "imdb": "tt8800266",
        "tmdb": 540709,
        "letterboxd": "ema",
    }
    # The same film in a series screening the program gives no runtime for: both fit.
    entry, why = archive_match("BAŞKA ÇARŞAMBA - EMA", 2019)
    assert entry is None and why == "2 Wikidata films of 2016-2020 have this title: Q26912964, Q56276462"


def test_a_name_in_an_unrelated_language_is_not_the_films_name():
    # Sorogoyen's "Madre" is "Ema" in Estonian and Neil Jordan's "Greta" is
    # "Stalker" in Danish; SineBU would not call either film that.
    madre = next(f for f in FOUND["ema"] if f["id"] == "Q71307273")
    assert not any(films.plausible(k, lang, madre) for k, lang, name in madre["names"] if name == "Ema")
    greta = next(f for f in FOUND["stalker"] if f["id"] == "Q55392278")
    assert not any(films.plausible(k, lang, greta) for k, lang, _ in greta["names"])
    entry, why = archive_match("STALKER", 2019, [98])  # Greta's runtime
    assert entry is None and "Q55392278" not in why


def test_both_titles_naming_one_film_match_through_a_qualified_turkish_label():
    entry, why = archive_match("CLOSE / YAKIN", 2023, [105])
    assert why is None and entry["id"] == "Q107920304" and entry["match"] == "titles+year+runtime"


def test_halves_naming_two_films_match_only_when_the_runtime_rules_one_out():
    # "SYSTEM CRASHER" is Fingscheidt's 2019 film; "OYUNBOZAN" alone is a
    # Turkish film of 2000 (105 min). The program's 118 minutes rule that out.
    entry, why = archive_match("SYSTEM CRASHER / OYUNBOZAN", 2019, [118])
    assert why is None and entry["id"] == "Q56296349" and entry["match"] == "title+year+runtime"
    # Without a runtime the older film could be meant: no match.
    entry, why = archive_match("SYSTEM CRASHER / OYUNBOZAN", 2019)
    assert entry is None and why.startswith("films of other or unknown years have this title too")


def test_halves_naming_two_recent_films_leave_the_title_unmatched():
    def lit(value):
        return {"type": "literal", "value": value}

    def film(item, name, year):
        return {
            "s": lit(films.search_text(name)),
            "item": {"type": "uri", "value": f"http://www.wikidata.org/entity/{item}"},
            "names": lit(f"label@en|{name}"),
            "years": lit(str(year)),
            "imdbId": lit("tt0000001"),
        }

    found = films.archive_candidates({"results": {"bindings": [film("Q1", "Dawn", 2018), film("Q2", "Şafak", 2019)]}})
    entry, why = films.archive_match("DAWN / ŞAFAK", 2019, [], found)
    assert entry is None and why == "2 Wikidata films of 2016-2020 have this title: Q1, Q2"


def test_a_remake_is_not_taken_for_a_classic_without_a_runtime_to_tell_them_apart():
    # The 2019 remake is the only Jacob's Ladder of 2017-2021, but the series
    # also shows classics, and Lyne's 1990 film has the same title.
    entry, why = archive_match("BAŞKA ÇARŞAMBA - JACOB'S LADDER", 2020)
    assert entry is None and why.startswith("films of other or unknown years")
    # With the original's 108 minutes the remake (89) is ruled out, and the original is too old to take.
    entry, why = archive_match("BAŞKA ÇARŞAMBA - JACOB'S LADDER", 2020, [108])
    assert entry is None and why == "the Wikidata films with this title are from 1990, an unknown year"
    # The same holds for Kusturica's Underground (1995) and Dupuis's (2020).
    entry, why = archive_match("BAŞKA ÇARŞAMBA - UNDERGROUND", 2022)
    assert entry is None and why.startswith("films of other or unknown years")


def test_an_older_film_without_a_runtime_blocks_a_recent_one_whose_runtime_is_off():
    # Flee (2021) is 83 minutes on Wikidata, the program says 89; a 2016 film is also "Kaçış".
    entry, why = archive_match("KAÇIŞ", 2022, [89])
    assert entry is None and why.startswith("films of other or unknown years")


def test_a_bare_wikidata_item_with_no_id_to_check_it_by_is_not_taken():
    entry, why = archive_match("YARAMAZ ÇOCUKLAR", 2022)
    assert entry is None and why == "the one Wikidata film that fits (Q118212784) has no IMDb or TMDB id to check it by"


def test_titles_of_two_letters_are_not_searched():
    assert archive_match("PABLO LARRAIN: NO", 2019, [118]) == (None, "the title is too short to search for")


def test_archive_titles_take_the_first_screenings_year_and_every_runtime():
    docs = [
        {"origin": "archive:cati", "screenings": [{"date": "2019-10-19", "title": "CLIMAX", "minutes": 97}]},
        {"origin": "archive:cati", "screenings": [{"date": "2019-10-26", "title": "CLIMAX", "minutes": 95}]},
        {"origin": "archive:cati", "screenings": [{"date": "2020-01-02", "title": "CLIMAX", "minutes": 97}]},
        {"origin": "sinebu", "screenings": [{"date": "2026-12-01", "title": "AKIRA"}]},
    ]
    assert films.archive_titles(docs) == {"CLIMAX": {"year": 2019, "minutes": [95, 97]}}


ARCHIVE_TITLES = {
    "EMA": {"year": 2019, "minutes": [102]},
    "CLOSE / YAKIN": {"year": 2023, "minutes": [105]},
    "KAÇIŞ": {"year": 2022, "minutes": [89]},
    "STALKER": {"year": 2019, "minutes": [162]},
    "BAŞKA ÇARŞAMBA - UNDERGROUND": {"year": 2022, "minutes": []},
    "AN": {"year": 2024, "minutes": []},
}


def test_archive_films_are_searched_in_batches_and_unmatched_ones_asked_again_after_90_days(credits):
    net = ArchiveNet()
    doc, errors = films.update(net, None, [], credits, TODAY, archive=ARCHIVE_TITLES)
    assert errors == []
    check(doc)
    assert {t: e.get("wikidata", {}).get("id") for t, e in doc["films"].items()} == {
        "AN": None,
        "BAŞKA ÇARŞAMBA - UNDERGROUND": None,
        "CLOSE / YAKIN": "Q107920304",
        "EMA": "Q56276462",
        "KAÇIŞ": None,
        "STALKER": None,
    }
    # Six search texts ("an" is not searched): one query.
    queries = [form["query"] for url, _, form in net.calls if url == films.SPARQL]
    assert len(queries) == 1 and '("yakin" "k")' in queries[0]
    assert net.calls[0][1]["User-Agent"] == films.USER_AGENT

    quiet = Net(fail=("https://",))
    later = TODAY + datetime.timedelta(days=89)
    assert films.update(quiet, doc, [], credits, later, archive=ARCHIVE_TITLES) == (doc, [])
    net = ArchiveNet()
    films.update(net, doc, [], credits, TODAY + datetime.timedelta(days=90), archive=ARCHIVE_TITLES)
    (query,) = [form["query"] for url, _, form in net.calls if url == films.SPARQL]
    assert '"kacis"' in query and '"yakin"' not in query  # only the unmatched are asked


def test_more_titles_than_a_batch_take_one_query_per_batch(credits, monkeypatch):
    monkeypatch.setattr(films, "BATCH", 2)
    net = ArchiveNet()
    films.update(net, None, [], credits, TODAY, archive=ARCHIVE_TITLES)
    assert len(net.asked(films.SPARQL)) == 3  # 6 search texts, 2 per query


def test_wikidata_failing_twice_stops_the_archive_lookup_until_the_next_run(credits, monkeypatch):
    monkeypatch.setattr(films, "BATCH", 2)
    net = ArchiveNet(flaky=1)  # one 502 is asked again
    doc, errors = films.update(net, None, [], credits, TODAY, archive=ARCHIVE_TITLES)
    assert errors == [] and len(net.asked(films.SPARQL)) == 4
    net = ArchiveNet(fail=(films.SPARQL,))
    doc, errors = films.update(net, None, [], credits, TODAY, archive=ARCHIVE_TITLES)
    assert errors == ["Wikidata (archive): OSError: connection refused: https://query.wikidata.org/sparql"]
    assert len(net.asked(films.SPARQL)) == 2  # the first batch twice, then no more
    assert set(doc["films"]) == {"AN"}  # not searched at all, so nothing waited on Wikidata


def test_a_title_in_the_program_is_left_to_sinebus_credits(credits):
    net = ArchiveNet()
    archive = {"AKIRA": {"year": 2019, "minutes": [124]}}
    films.update(net, None, [], credits, TODAY, archive=archive)
    assert len(net.asked(films.SPARQL)) == 1
    net = Net()
    doc, _ = films.update(net, None, ["AKIRA"], credits, TODAY, archive=archive)
    assert doc["films"]["AKIRA"]["wikidata"]["match"] == "title+director+year"
    assert "mwapi" not in net.calls[0][2]["query"]


def test_an_archive_film_gets_tmdb_facts_by_wikidatas_id_and_never_by_a_search(credits):
    # Larraín's Ema, with Wikidata's TMDB id pointed at the TMDB fixture film;
    # the other films lose theirs, as the fixtures have no TMDB page for them.
    answer = copy.deepcopy(ARCHIVE)
    for b in answer["results"]["bindings"]:
        if b["item"]["value"].endswith("/Q56276462"):
            b["tmdbId"]["value"] = "1484085"
        else:
            b.pop("tmdbId", None)
    net = ArchiveNet(answer)
    doc, errors = films.update(net, None, [], credits, TODAY, TOKEN, ARCHIVE_TITLES)
    assert errors == []
    check(doc)
    assert doc["films"]["EMA"]["tmdb"]["match"] == "wikidata" and doc["films"]["EMA"]["tmdb"]["id"] == 1484085
    assert all("tmdb" not in e for t, e in doc["films"].items() if t != "EMA")  # unmatched: no TMDB at all
    assert net.asked(films.TMDB_API + "/search") == []
