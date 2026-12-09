"""The notify files: the Worker sends exactly what a manual run would, and nothing on a day without a menu."""

import json

from job import notify, push, telegram
from job.tests.test_telegram import CATALOG, DAY


def write(tmp_path, day, date="2026-12-07", catalog=CATALOG):
    (tmp_path / "days/2026").mkdir(parents=True, exist_ok=True)
    (tmp_path / f"days/2026/{date}.json").write_text(json.dumps(day), encoding="utf-8")
    (tmp_path / "dishes.json").write_text(json.dumps(catalog), encoding="utf-8")


def test_the_worker_posts_what_the_channel_post_would_be(tmp_path):
    # The Worker only sends: if the file's text drifted from telegram.py's,
    # the channel would read a menu no Python test checks.
    write(tmp_path, DAY)
    notify.main(tmp_path, tmp_path / "out")
    doc = json.loads((tmp_path / "out/2026-12-07.json").read_text(encoding="utf-8"))
    assert doc["date"] == "2026-12-07"
    assert set(doc["slots"]) == {"lunch,dinner", "dinner"}
    for slot in doc["slots"]:
        meals = slot.split(",")
        assert doc["slots"][slot]["telegram"] == telegram.message(DAY, meals, CATALOG)
    # The display names come from dishes.json, as in the app.
    assert doc["slots"]["lunch,dinner"]["telegram"].startswith("ÖĞLE\nSüzme Mercimek Çorbası\n")
    assert doc["slots"]["dinner"]["telegram"].startswith("AKŞAM\n")


def test_the_push_is_push_py_s_body_with_its_idempotency_key():
    # The same key as a manual push.yml run that day: whichever sends second,
    # OneSignal drops it, so subscribers never get the menu twice.
    doc = notify.document(DAY, "2026-12-07", CATALOG)
    for slot, entry in doc["slots"].items():
        [body] = push.menu_payloads(DAY, slot.split(","), "2026-12-07", push.SEGMENT, CATALOG)
        assert entry["onesignal"] == body
    keys = {entry["onesignal"]["idempotency_key"] for entry in doc["slots"].values()}
    assert len(keys) == 2  # the 16:45 dinner push is not taken for a repeat of the 11:15 one


def test_a_meal_with_no_menu_has_no_slot(tmp_path):
    # A day with lunch only (a Saturday, say): 11:15 posts lunch, 16:45 posts nothing.
    day = json.loads(json.dumps(DAY))
    del day["meals"]["dinner"]
    doc = notify.document(day, "2026-12-12", CATALOG)
    assert set(doc["slots"]) == {"lunch,dinner"}
    assert "AKŞAM" not in doc["slots"]["lunch,dinner"]["telegram"]
    assert doc["slots"]["lunch,dinner"]["onesignal"]["headings"] == {"en": "Öğle"}


def test_a_day_without_lunch_or_dinner_has_no_file(tmp_path):
    # The Worker gets a 404 and sends nothing, as the old poster stayed silent.
    write(tmp_path, {"meals": {"breakfast": {"standard": ["870"]}}, "dishes": DAY["dishes"]}, "2026-11-15")
    write(tmp_path, DAY, "2026-12-07")
    notify.main(tmp_path, tmp_path / "out")
    assert sorted(p.name for p in (tmp_path / "out").iterdir()) == ["2026-12-07.json"]
