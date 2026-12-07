"""The OneSignal push: Telegram's words cut to fit, sent only when asked, and the key stays secret."""

import io
import json
import urllib.error

import pytest

from job import push, telegram
from job.tests.test_telegram import CATALOG, DAY

KEY = "os_v2_app_SECRETSECRET"


def write_day(tmp_path, day=DAY, date="2026-12-07"):
    (tmp_path / "days/2026").mkdir(parents=True, exist_ok=True)
    (tmp_path / f"days/2026/{date}.json").write_text(json.dumps(day), encoding="utf-8")


def test_the_morning_push_says_what_the_channel_says_without_the_extras():
    # Subscribers of both channels must not read two different menus. The
    # extras (dessert, drink, salad) are cut so both meals fit a notification.
    title, body = push.notification(DAY, ["lunch", "dinner"])
    assert title == "Öğle ve Akşam"
    assert body == (
        "Öğle: Süzme Mercimek Çorba, Et Haşlama (Alternatif: Ispanak Graten), "
        "Nohutlu Pirinç Pilavı, Domates Soslu Makarna\n"
        "Akşam: Tavuk Suyu Çorba, Izgara Köfte (Alternatif: Pırasa Yemeği), "
        "Patlıcanlı Pirinç Pilavı, Zerdeçallı Makarna"
    )
    channel = telegram.message(DAY, ["lunch", "dinner"])
    for line in body.split("\n"):
        for dish in line.split(": ", 1)[1].split(", "):
            assert dish in channel
    assert "Profiterol" not in body and "Kola" not in body


def test_the_push_names_each_dish_as_the_channel_and_the_app_do():
    title, body = push.notification(DAY, ["lunch", "dinner"], CATALOG)
    assert body.startswith("Öğle: Süzme Mercimek Çorbası, Et Haşlama")
    assert "Akşam: Tavuk Suyu Çorbası, " in body
    channel = telegram.message(DAY, ["lunch", "dinner"], CATALOG)
    for line in body.split("\n"):
        for dish in line.split(": ", 1)[1].split(", "):
            assert dish in channel


def test_the_afternoon_push_is_dinner_titled_by_its_meal():
    assert push.notification(DAY, ["dinner"]) == (
        "Akşam",
        "Tavuk Suyu Çorba, Izgara Köfte (Alternatif: Pırasa Yemeği), Patlıcanlı Pirinç Pilavı, Zerdeçallı Makarna",
    )


def test_a_meal_of_extras_only_still_lists_them():
    day = json.loads(json.dumps(DAY))
    day["meals"]["dinner"] = {"standard": ["378", "111"]}
    assert push.notification(day, ["dinner"]) == ("Akşam", "Kola, Hayrabolu Tatlısı")


def test_the_payload_is_web_push_to_every_subscriber_and_opens_the_app():
    [body] = push.menu_payloads(DAY, ["lunch", "dinner"], "2026-12-07", push.SEGMENT)
    assert body["app_id"] == "16a94c8d-5853-4ef9-b16e-a46f7d509fc2"  # the one in app/src/lib/onesignal.ts
    assert body["target_channel"] == "push" and body["isAnyWeb"] is True
    assert body["included_segments"] == [push.SEGMENT] and "filters" not in body
    assert body["url"] == "https://boun.app/"
    assert set(body["headings"]) == set(body["contents"]) == {"en"}  # OneSignal requires en
    # A rerun on the same day is deduplicated by OneSignal; the next day is not.
    [again] = push.menu_payloads(DAY, ["lunch", "dinner"], "2026-12-07", push.SEGMENT)
    [tomorrow] = push.menu_payloads(DAY, ["lunch", "dinner"], "2026-12-08", push.SEGMENT)
    [dinner] = push.menu_payloads(DAY, ["dinner"], "2026-12-07", push.SEGMENT)
    assert body["idempotency_key"] == again["idempotency_key"]
    assert len({body["idempotency_key"], tomorrow["idempotency_key"], dinner["idempotency_key"]}) == 3


def test_a_day_without_the_meals_makes_no_request(tmp_path, monkeypatch, capsys):
    # The old page's pushes stayed silent on days with no menu; so must this,
    # even with --post and a key, and without even checking the key.
    write_day(tmp_path, {"meals": {"breakfast": {"standard": ["870"]}}, "dishes": DAY["dishes"]})
    monkeypatch.setattr(push.urllib.request, "urlopen", lambda *a, **k: pytest.fail("no request expected"))
    monkeypatch.setenv("ONESIGNAL_REST_API_KEY", KEY)
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-07", "--post"]) == 0
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-08", "--post"]) == 0  # no day file at all
    assert "nothing to send" in capsys.readouterr().out


def test_without_post_it_prints_the_json_and_sends_nothing(tmp_path, monkeypatch, capsys):
    write_day(tmp_path)
    calls = []

    def fake(key, method, path, body=None):
        calls.append((method, path.split("?")[0]))
        return {"segments": [{"name": push.SEGMENT, "is_active": True}]} if method == "GET" else {"id": "n1"}

    monkeypatch.setattr(push, "call", fake)
    monkeypatch.setenv("ONESIGNAL_REST_API_KEY", KEY)
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-07"]) == 0
    out = capsys.readouterr().out
    assert calls == [("GET", f"/apps/{push.APP_ID}/segments")]  # the check only
    assert "Dry run: not sent." in out and '"Öğle ve Akşam"' in out and KEY not in out

    assert push.main(["--data", str(tmp_path), "--date", "2026-12-07", "--post"]) == 0
    assert calls[-1] == ("POST", "/notifications")


def test_a_dry_run_without_the_key_prints_and_a_post_without_it_fails(tmp_path, monkeypatch, capsys):
    write_day(tmp_path)
    monkeypatch.delenv("ONESIGNAL_REST_API_KEY", raising=False)
    monkeypatch.setattr(push.urllib.request, "urlopen", lambda *a, **k: pytest.fail("no request expected"))
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-07"]) == 0
    assert "not checked" in capsys.readouterr().out
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-07", "--post"]) == 1


def test_onesignal_errors_never_show_the_key(monkeypatch):
    def refuse(req, timeout=None):
        assert req.get_header("Authorization") == f"Key {KEY}"  # the header form OneSignal documents
        body = io.BytesIO(json.dumps({"errors": [f"Access denied for key {KEY}"]}).encode())
        raise urllib.error.HTTPError(req.full_url, 403, "Forbidden", {}, body)

    monkeypatch.setattr(push.urllib.request, "urlopen", refuse)
    with pytest.raises(RuntimeError) as e:
        push.call(KEY, "POST", "/notifications?c=push", {"app_id": push.APP_ID})
    assert str(e.value).startswith("POST /notifications: HTTP 403")
    assert "SECRET" not in repr(e.value) and e.value.__cause__ is None


def test_a_missing_segment_fails_and_names_the_ones_there(monkeypatch):
    # The default segment's name differs between older and newer OneSignal apps.
    reply = {"segments": [{"name": "Total Subscriptions", "is_active": True}, {"name": "Old", "is_active": False}]}
    monkeypatch.setattr(push, "call", lambda key, method, path, body=None: reply)
    with pytest.raises(RuntimeError, match="'Subscribed Users' not found; the app has: Total Subscriptions$"):
        push.check(KEY, "Subscribed Users")


def test_a_menu_that_reaches_nobody_fails_loudly(tmp_path, monkeypatch, capsys):
    # HTTP 200 with an empty id means no subscriber matched: for the daily menu
    # that is a wrong segment, not a quiet day.
    write_day(tmp_path)
    replies = {"GET": {"segments": [{"name": push.SEGMENT}]}, "POST": {"id": "", "errors": ["All included players are not subscribed"]}}
    monkeypatch.setattr(push, "call", lambda key, method, path, body=None: replies[method])
    monkeypatch.setenv("ONESIGNAL_REST_API_KEY", KEY)
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-07", "--post"]) == 1
    assert "reached nobody" in capsys.readouterr().err


# Favorite-dish alerts. The app tags a student with these keys and the job
# filters on them, so app/src/lib/onesignal.test.ts asserts the same vectors.


def test_a_favorite_tag_is_the_app_s_tag_for_the_same_name_key():
    assert push.favorite_tag("et haşlama") == "fav_a9b4661e"
    assert push.favorite_tag("imam bayıldı") == "fav_9077d0bd"
    assert push.favorite_tag("ıspanak graten") == "fav_a074f9c5"
    # FNV-1a's published 32-bit vectors, so either side can be checked alone.
    assert push.favorite_tag("a") == "fav_e40c292c" and push.favorite_tag("foobar") == "fav_bf9cf968"
    # Spellings the app stores under one name key get one tag.
    assert push.favorite_tag(push.name_key("İMAM  Bayıldı")) == push.favorite_tag("imam bayıldı")


def test_favorites_mode_sends_one_push_per_dish_filtered_by_its_tag():
    bodies = push.favorite_payloads(DAY, ["lunch", "dinner"], "2026-12-07")
    by_tag = {b["filters"][0]["key"]: b for b in bodies}
    ids = {i for meal in ("lunch", "dinner") for ids in DAY["meals"][meal].values() for i in ids}
    assert len(bodies) == len({push.dish_key(DAY["dishes"][i]["name"]) for i in ids})  # breakfast's Yumurta is not asked
    # Turkish lower case, as the app's nameKey: "Ispanak" is "ıspanak".
    tag = push.favorite_tag("ıspanak graten")
    b = by_tag[tag]
    assert b["filters"] == [{"field": "tag", "key": tag, "relation": "exists"}]
    assert "included_segments" not in b  # filters alone: never the whole audience
    assert b["contents"] == {"en": "Ispanak Graten: bugün öğle yemeğinde."}
    # A dish at both meals is one push naming both.
    day = json.loads(json.dumps(DAY))
    day["meals"]["dinner"]["standard"].append("75")
    [profiterol] = [x for x in push.favorite_payloads(day, ["lunch", "dinner"], "2026-12-07") if "Profiterol" in x["contents"]["en"]]
    assert profiterol["contents"]["en"] == "Profiterol: bugün öğle ve akşam yemeğinde."


def barbunya_day(date="2026-12-08"):
    # 2026-12-08 lunch as the cafeteria wrote it: one dish, two spellings, two ids.
    return {"date": date, "origin": "yemekhane",
            "meals": {"lunch": {"standard": ["354"], "vegan": ["217"]}},
            "dishes": {"354": {"name": "Zy.Barbunya", "category": "side"},
                       "217": {"name": "Zy. Barbunya", "category": "side"}}}


def test_a_favorite_hears_of_its_dish_under_any_spelling():
    # The app stores a favorite under the spelling it was shown and tags the
    # phone with that, so a "Zeytinyağlı Barbunya" favorite set in 2024 must
    # still hear of a "Zy.Barbunya" day, in one push, not one per spelling.
    names = ["Zeytinyağlı Barbunya", "Zy.Barbunya", "Barbunya", "Zy. Barbunya Pilaki"]
    [body] = push.favorite_payloads(barbunya_day(), ["lunch"], "2026-12-08", names)
    tags = sorted(push.favorite_tag(k) for k in ("zy.barbunya", "zy. barbunya", "zeytinyağlı barbunya"))
    assert body["filters"] == [
        {"field": "tag", "key": tags[0], "relation": "exists"},
        {"operator": "OR"},
        {"field": "tag", "key": tags[1], "relation": "exists"},
        {"operator": "OR"},
        {"field": "tag", "key": tags[2], "relation": "exists"},
    ]
    # Plain Barbunya (with meat) and Barbunya Pilaki are other dishes.
    assert push.favorite_tag("barbunya") not in str(body["filters"])
    assert body["contents"] == {"en": "Zy.Barbunya: bugün öğle yemeğinde."}
    # The label, and so the idempotency key, is the one a single spelling had before.
    assert body["name"] == f"favorite 2026-12-08 {push.favorite_tag('zy.barbunya')}"


def test_a_favorite_alert_names_the_dish_as_the_app_does_and_keeps_its_tags():
    # Phones store the menu's spellings, so the tags stay theirs; the text is
    # the name the app showed when the dish was starred.
    names = ["Zeytinyağlı Barbunya", "Zy.Barbunya"]
    [plain] = push.favorite_payloads(barbunya_day(), ["lunch"], "2026-12-08", names)
    catalog = {"dishes": {"354": {"name": "Zy.Barbunya", "display_name": "Zeytinyağlı Barbunya"}}, "aliases": {"217": "354"}}
    [body] = push.favorite_payloads(barbunya_day(), ["lunch"], "2026-12-08", names, catalog=catalog)
    assert body["contents"] == {"en": "Zeytinyağlı Barbunya: bugün öğle yemeğinde."}
    assert (body["filters"], body["name"], body["idempotency_key"]) == (plain["filters"], plain["name"], plain["idempotency_key"])


def test_a_favorite_hears_of_every_name_in_its_dish_group():
    # job/dish_groups.json judges "Zy. Mantar Yemeği" the same dish as
    # "Zy. Mantar"; a phone that starred the first must hear of the second.
    day = barbunya_day()
    day["dishes"] = {"354": {"name": "Zy. Mantar", "category": "side"}}
    day["meals"] = {"lunch": {"standard": ["354"]}}
    [body] = push.favorite_payloads(day, ["lunch"], "2026-12-08", ["Zy. Mantar Yemeği", "Mantar Yemeği"])
    assert push.favorite_tag("zy. mantar yemeği") in str(body["filters"])
    # The hot Mantar Yemeği is another dish (the groups file's "apart").
    assert push.favorite_tag("mantar yemeği") not in str(body["filters"])


def test_favorites_follow_the_names_the_catalog_joined(tmp_path, monkeypatch, capsys):
    # A name first served after the groups were written is joined to a group
    # by the catalog build and published in dishes.json "keys"; the push
    # joins it too, so the favorite set under the old spelling hears of it.
    write_day(tmp_path, barbunya_day("2026-12-08"), "2026-12-08")
    old = barbunya_day("2024-06-03")
    old["dishes"] = {"9": {"name": "Zeytinyağlı Barbunyaa", "category": "side"}}
    old["meals"] = {"lunch": {"standard": ["9"]}}
    (tmp_path / "days/2024").mkdir()
    (tmp_path / "days/2024/2024-06-03.json").write_text(json.dumps(old), encoding="utf-8")
    monkeypatch.delenv("ONESIGNAL_REST_API_KEY", raising=False)
    tag = push.favorite_tag("zeytinyağlı barbunyaa")
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-08", "--meals", "lunch", "--favorites"]) == 0
    assert tag not in capsys.readouterr().out
    keys = {"zeytinyağlı barbunyaa": "zeytinyağlı barbunya"}
    (tmp_path / "dishes.json").write_text(json.dumps({"dishes": {}, "aliases": {}, "keys": keys}), encoding="utf-8")
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-08", "--meals", "lunch", "--favorites"]) == 0
    assert tag in capsys.readouterr().out


def test_favorites_mode_reads_every_spelling_from_the_day_files(tmp_path, monkeypatch, capsys):
    write_day(tmp_path, barbunya_day("2026-12-08"), "2026-12-08")
    old = barbunya_day("2024-06-03")
    old["dishes"] = {"9": {"name": "Zeytinyağlı Barbunya", "category": "side"}}
    old["meals"] = {"lunch": {"standard": ["9"]}}
    (tmp_path / "days/2024").mkdir()
    (tmp_path / "days/2024/2024-06-03.json").write_text(json.dumps(old), encoding="utf-8")
    monkeypatch.delenv("ONESIGNAL_REST_API_KEY", raising=False)
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-08", "--meals", "lunch", "--favorites"]) == 0
    assert push.favorite_tag("zeytinyağlı barbunya") in capsys.readouterr().out


def test_favorites_mode_cannot_post_yet(tmp_path, monkeypatch, capsys):
    write_day(tmp_path)
    monkeypatch.setattr(push.urllib.request, "urlopen", lambda *a, **k: pytest.fail("no request expected"))
    with pytest.raises(SystemExit):
        push.main(["--data", str(tmp_path), "--date", "2026-12-07", "--favorites", "--post"])
    monkeypatch.delenv("ONESIGNAL_REST_API_KEY", raising=False)
    assert push.main(["--data", str(tmp_path), "--date", "2026-12-07", "--favorites"]) == 0
    assert '"relation": "exists"' in capsys.readouterr().out
