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
