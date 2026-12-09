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


# dishes.json for DAY, trimmed: the display names the app shows. 36 is listed
# under a newer id, as a renumbered dish is.
CATALOG = {
    "dishes": {
        "1400": {"name": "Süzme Mercimek Çorba", "display_name": "Süzme Mercimek Çorbası"},
        "70": {"name": "Tavuk Suyu Çorba", "display_name": "Tavuk Suyu Çorbası"},
        "569": {"name": "Kırmızı Lahana Salata", "display_name": "Kırmızı Lahana Salatası"},
        "1318": {"name": "Et Haşlama", "display_name": "Et Haşlama"},
    },
    "aliases": {"36": "1400"},
}


def test_the_post_names_each_dish_as_the_app_does():
    # The menu writes "Süzme Mercimek Çorba"; the app shows the dish group's
    # "Süzme Mercimek Çorbası", and the channel must read the same. A dish the
    # catalog does not list keeps the menu's name.
    assert telegram.message(DAY, ["lunch", "dinner"], CATALOG) == (
        "ÖĞLE\n"
        "Süzme Mercimek Çorbası\n"
        "Et Haşlama (Alternatif: Ispanak Graten)\n"
        "Nohutlu Pirinç Pilavı, Domates Soslu Makarna\n"
        "Profiterol, Portakallı Gazoz, Mercimekli Kuskus Salatası\n"
        "\n"
        "AKŞAM\n"
        "Tavuk Suyu Çorbası\n"
        "Izgara Köfte (Alternatif: Pırasa Yemeği)\n"
        "Patlıcanlı Pirinç Pilavı, Zerdeçallı Makarna\n"
        "Kola, Kırmızı Lahana Salatası, Hayrabolu Tatlısı"
    )


def test_a_vegan_main_spelled_another_way_is_the_same_dish_and_no_alternative():
    # 2026-12-08: the vegan menu lists the standard main under a second id
    # and spelling; by display name they are one dish.
    day = json.loads(json.dumps(DAY))
    day["dishes"]["2318"] = {"name": "Et Haslama", "category": "main"}
    day["meals"]["lunch"]["vegan"] = ["2318"]
    catalog = {"dishes": CATALOG["dishes"], "aliases": {"2318": "1318"}}
    assert "Alternatif" not in telegram.meal_text(day, "lunch", catalog)
    assert "Alternatif: Et Haslama" in telegram.meal_text(day, "lunch")


def test_the_post_reads_the_display_names_from_dishes_json(tmp_path, capsys, monkeypatch):
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    (tmp_path / "days/2026").mkdir(parents=True)
    (tmp_path / "days/2026/2026-12-07.json").write_text(json.dumps(DAY), encoding="utf-8")
    telegram.main(["--data", str(tmp_path), "--date", "2026-12-07"])
    out = capsys.readouterr()
    assert "Süzme Mercimek Çorba\n" in out.out and "dishes.json is missing" in out.err
    (tmp_path / "dishes.json").write_text(json.dumps(CATALOG), encoding="utf-8")
    telegram.main(["--data", str(tmp_path), "--date", "2026-12-07"])
    assert "Süzme Mercimek Çorbası\n" in capsys.readouterr().out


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


# announcements.json of a day when the job had already run before: one
# announcement first seen today, one yesterday, and a backlog entry.
ANNOUNCEMENTS = {
    "source": "https://yemekhane.bogazici.edu.tr/tr/site/announcements",
    "announcements": [
        {
            "id": "9002",
            "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/hisar-kampus-yemekhanesi/9002",
            "title": "Hisar Kampüs Yemekhanesi",
            "date": "2026-12-07",
            "body": "8 Aralık Salı günü Hisar Kampüs Yemekhanesi kullanıma kapalı olacaktır.",
            "first_seen": "2026-12-07",
        },
        {
            "id": "9001",
            "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/menu-anketi/9001",
            "title": "Menü Anketi",
            "date": "2026-12-06",
            "body": "",
            "first_seen": "2026-12-07",
        },
        {
            "id": "9000",
            "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/yemek-tadim-etkinligi/9000",
            "title": "Yemek Tadım Etkinliği",
            "date": "2026-12-05",
            "body": "Tadım etkinliği.",
            "first_seen": "2026-12-06",
        },
        {
            "id": "8981",
            "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/guney-kampus-kiosk-bufe-paket-yemek-hizmeti/8981",
            "title": "Güney Kampüs Kiosk Büfe Paket Yemek Hizmeti",
            "date": "2026-11-13",
            "body": "Paket yemek hizmetine başlamıştır.",
            "first_seen": "2026-12-07",
        },
    ],
}


def test_only_announcements_first_seen_today_are_posted_oldest_first():
    # Yesterday's run posted 9000. 8981 is from the job's first run, which saw
    # the site's backlog: the channel must not get dozens of old notices.
    posted = telegram.announcements_to_post(ANNOUNCEMENTS, "2026-12-07")
    assert [a["id"] for a in posted] == ["9001", "9002"]
    assert telegram.announcements_to_post(ANNOUNCEMENTS, "2026-12-08") == []
    assert telegram.announcements_to_post(None, "2026-12-07") == []


def test_an_announcement_post_has_its_title_text_and_link():
    a = ANNOUNCEMENTS["announcements"][0]
    assert telegram.announcement_text(a) == (
        "DUYURU\n"
        "Hisar Kampüs Yemekhanesi\n"
        "\n"
        "8 Aralık Salı günü Hisar Kampüs Yemekhanesi kullanıma kapalı olacaktır.\n"
        "\n"
        "https://yemekhane.bogazici.edu.tr/tr/announcements/hisar-kampus-yemekhanesi/9002"
    )
    # A picture-only announcement has no text: the title and the link.
    assert telegram.announcement_text(ANNOUNCEMENTS["announcements"][1]) == (
        "DUYURU\nMenü Anketi\n\nhttps://yemekhane.bogazici.edu.tr/tr/announcements/menu-anketi/9001"
    )


def test_announcements_mode_sends_one_message_each_and_no_menu(tmp_path, monkeypatch):
    (tmp_path / "days/2026").mkdir(parents=True)
    (tmp_path / "days/2026/2026-12-07.json").write_text(json.dumps(DAY), encoding="utf-8")
    (tmp_path / "announcements.json").write_text(json.dumps(ANNOUNCEMENTS), encoding="utf-8")
    sent = []

    def fake(token, method, params):
        if method == "sendMessage":
            sent.append(params["text"])
        return {"id": 1, "username": "bot"} if method == "getMe" else {"status": "administrator"}

    monkeypatch.setattr(telegram, "call", fake)
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    args = ["--data", str(tmp_path), "--date", "2026-12-07", "--announcements"]
    assert telegram.main(args) == 0
    assert sent == []  # without --post nothing is sent
    assert telegram.main([*args, "--post"]) == 0
    assert [t.split("\n")[1] for t in sent] == ["Menü Anketi", "Hisar Kampüs Yemekhanesi"]
    assert not any("ÖĞLE" in t or "AKŞAM" in t for t in sent)


def test_announcements_mode_without_the_file_sends_nothing(tmp_path, monkeypatch):
    # The data branch has no announcements.json until the job first writes one.
    replies = {"getMe": {"id": 1, "username": "bot"}, "getChatMember": {"status": "administrator"}}
    monkeypatch.setattr(telegram, "call", lambda token, method, params: replies[method])  # KeyError on sendMessage
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    assert telegram.main(["--data", str(tmp_path), "--date", "2026-12-07", "--announcements", "--post"]) == 0


def _late_run_setup(tmp_path, monkeypatch, hour, minute):
    (tmp_path / "days/2026").mkdir(parents=True)
    (tmp_path / "days/2026/2026-12-07.json").write_text(json.dumps(DAY), encoding="utf-8")
    calls = []

    def fake(token, method, params):
        calls.append(method)
        return {"id": 1, "username": "bot"} if method == "getMe" else {"status": "administrator"}

    monkeypatch.setattr(telegram, "call", fake)
    monkeypatch.setattr(telegram, "now", lambda: telegram.datetime.datetime(2026, 12, 7, hour, minute, tzinfo=telegram.ISTANBUL))
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    return calls


def test_a_scheduled_run_github_starts_late_posts_nothing(tmp_path, monkeypatch, capsys):
    # GitHub started the 11:15 run at 23:22 on 2026-12-08: a lunch menu at
    # night is noise in subscribers' chats, so the run sends nothing.
    calls = _late_run_setup(tmp_path, monkeypatch, 23, 22)
    args = ["--data", str(tmp_path), "--window", "11:00-13:30", "--post"]
    assert telegram.main(args) == 0
    assert "sendMessage" not in calls
    assert "too late" in capsys.readouterr().out


def test_a_night_run_does_not_post_the_next_days_dinner(tmp_path, monkeypatch):
    # The 16:45 run started at 03:20 and posted the new day's dinner.
    calls = _late_run_setup(tmp_path, monkeypatch, 3, 20)
    assert telegram.main(["--data", str(tmp_path), "--meals", "dinner", "--window", "16:30-19:30", "--post"]) == 0
    assert calls == []


def test_a_run_inside_its_window_posts(tmp_path, monkeypatch):
    calls = _late_run_setup(tmp_path, monkeypatch, 11, 17)
    assert telegram.main(["--data", str(tmp_path), "--window", "11:00-13:30", "--post"]) == 0
    assert calls[-1] == "sendMessage"
