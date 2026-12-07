"""The Telegram post: same content as the channel's posts, and the token stays secret."""

import io
import json
import urllib.error

import pytest

from job import telegram

# 2026-12-07 as the data branch has it (breakfast and package menus trimmed).
DAY = {
    "meals": {
        "lunch": {
            "standard": ["36", "1318", "119", "611", "75", "427", "1357"],
            "vegan": ["36", "321", "228", "119", "611", "427", "1357"],
        },
        "dinner": {
            "standard": ["70", "337", "367", "778", "378", "569", "111"],
            "vegan": ["58", "367", "778", "378", "569"],
        },
        "breakfast": {"standard": ["870"]},
    },
    "dishes": {
        "36": {"name": "Süzme Mercimek Çorba", "category": "soup"},
        "1318": {"name": "Et Haşlama", "category": "main"},
        "119": {"name": "Nohutlu Pirinç Pilavı", "category": "side"},
        "611": {"name": "Domates Soslu Makarna", "category": "side"},
        "75": {"name": "Profiterol", "category": "extra"},
        "427": {"name": "Portakallı Gazoz", "category": "extra"},
        "1357": {"name": "Mercimekli Kuskus Salatası", "category": "extra"},
        "321": {"name": "Ispanak Graten", "category": "main"},
        "228": {"name": "Ispanak Yemeği", "category": "extra"},
        "70": {"name": "Tavuk Suyu Çorba", "category": "soup"},
        "337": {"name": "Izgara Köfte", "category": "main"},
        "367": {"name": "Patlıcanlı Pirinç Pilavı", "category": "side"},
        "778": {"name": "Zerdeçallı Makarna", "category": "side"},
        "378": {"name": "Kola", "category": "extra"},
        "569": {"name": "Kırmızı Lahana Salata", "category": "extra"},
        "111": {"name": "Hayrabolu Tatlısı", "category": "extra"},
        "58": {"name": "Pırasa Yemeği", "category": "main"},
        "870": {"name": "Yumurta", "category": "extra"},
    },
}


def test_morning_post_lists_both_meals_as_the_channel_did():
    # The old poster's 08:15 UTC post of 2026-12-07 had the same dishes in the
    # same order, written "Et Haşlama( Alternatif Ispanak Graten)".
    assert telegram.message(DAY, ["lunch", "dinner"]) == (
        "ÖĞLE\n"
        "Süzme Mercimek Çorba\n"
        "Et Haşlama (Alternatif: Ispanak Graten)\n"
        "Nohutlu Pirinç Pilavı, Domates Soslu Makarna\n"
        "Profiterol, Portakallı Gazoz, Mercimekli Kuskus Salatası\n"
        "\n"
        "AKŞAM\n"
        "Tavuk Suyu Çorba\n"
        "Izgara Köfte (Alternatif: Pırasa Yemeği)\n"
        "Patlıcanlı Pirinç Pilavı, Zerdeçallı Makarna\n"
        "Kola, Kırmızı Lahana Salata, Hayrabolu Tatlısı"
    )


def test_afternoon_post_lists_dinner_only():
    assert telegram.message(DAY, ["dinner"]).startswith("AKŞAM\nTavuk Suyu Çorba\n")


def test_a_vegan_main_that_is_also_the_standard_one_is_no_alternative():
    day = json.loads(json.dumps(DAY))
    day["meals"]["lunch"]["vegan"] = ["1318"]
    assert "Alternatif" not in telegram.meal_text(day, "lunch")


def test_a_day_without_the_meal_posts_nothing():
    # The old poster stayed silent on days with no menu (November 2026).
    day = {"meals": {"breakfast": {"standard": ["870"]}}, "dishes": DAY["dishes"]}
    assert telegram.message(day, ["lunch", "dinner"]) is None


def test_telegram_errors_never_show_the_token(monkeypatch):
    token = "123456:SECRET-token"

    def refuse(url, data=None, timeout=None):
        body = io.BytesIO(b'{"ok": false, "description": "Unauthorized"}')
        raise urllib.error.HTTPError(url, 401, "Unauthorized", {}, body)

    monkeypatch.setattr(telegram.urllib.request, "urlopen", refuse)
    with pytest.raises(RuntimeError) as e:
        telegram.call(token, "getMe", {})
    assert str(e.value) == "getMe: Unauthorized"
    assert "SECRET" not in repr(e.value) and e.value.__cause__ is None


def test_without_post_it_checks_the_bot_and_sends_nothing(tmp_path, monkeypatch, capsys):
    (tmp_path / "days/2026").mkdir(parents=True)
    (tmp_path / "days/2026/2026-12-07.json").write_text(json.dumps(DAY), encoding="utf-8")
    calls = []

    def fake(token, method, params):
        calls.append(method)
        return {"id": 1, "username": "bot"} if method == "getMe" else {"status": "administrator"}

    monkeypatch.setattr(telegram, "call", fake)
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    assert telegram.main(["--data", str(tmp_path), "--date", "2026-12-07"]) == 0
    assert calls == ["getMe", "getChatMember"]
    assert "Dry run" in capsys.readouterr().out

    assert telegram.main(["--data", str(tmp_path), "--date", "2026-12-07", "--post"]) == 0
    assert calls[-1] == "sendMessage"


def test_a_bot_that_is_not_a_channel_admin_fails_loudly(monkeypatch):
    replies = {"getMe": {"id": 1, "username": "bot"}, "getChatMember": {"status": "member"}}
    monkeypatch.setattr(telegram, "call", lambda token, method, params: replies[method])
    with pytest.raises(RuntimeError, match="cannot post"):
        telegram.check("t", "@BounApp")
