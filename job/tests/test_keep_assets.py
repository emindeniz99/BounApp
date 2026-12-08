"""job/keep_assets.py: a page loaded before a deploy must still find its files after it.

Each deploy replaces the whole site. Without the files of earlier builds, a
page from before the deploy (GitHub Pages lets a browser reuse one for 10
minutes) or a tab opened before it gets 404s for its scripts and the app
never starts. These tests run deploys one after another against a fake live
site, as GitHub Pages serves them.
"""

import functools
import http.server
import json
import shutil
import threading

import pytest

from job import keep_assets

ORIGIN = "https://boun.app"


class Live:
    """The published site's assets/ as the next deploy downloads them."""

    def __init__(self):
        self.files = {}
        self.down = set()  # names whose download fails
        self.asked = []  # what the latest deploy asked for

    def fetch(self, url, dest, headers=()):
        name = url.removeprefix(ORIGIN + "/assets/")
        self.asked.append(name)
        if name in self.down or name not in self.files:
            return "HTTP 404"
        dest.write_bytes(self.files[name])
        return None


def deploy(tmp_path, live, build, generations=keep_assets.GENERATIONS):
    """Publish a site whose app build is `build` (names), as pages.yml does; the live site becomes it."""
    site = tmp_path / "site"
    shutil.rmtree(site, ignore_errors=True)
    (site / "assets").mkdir(parents=True)
    for name in build:
        (site / "assets" / name).write_bytes(f"bytes of {name}".encode())
    live.asked = []
    assert keep_assets.main(site, ORIGIN, fetch=live.fetch, generations=generations) == 0
    live.files = {p.name: p.read_bytes() for p in (site / "assets").iterdir()}
    return json.loads(live.files["kept.json"])["builds"]


def app(n):
    """The files of the n-th app build: its own entry and stylesheet, and a font every build shares."""
    return [f"index-build{n:03d}.js", f"index-build{n:03d}.css", "inter-latin-Ab_c-123.woff2"]


def test_a_page_from_the_previous_build_finds_its_files_after_a_deploy(tmp_path):
    live = Live()
    deploy(tmp_path, live, app(1))
    deploy(tmp_path, live, app(2))
    for name in app(1) + app(2):
        assert live.files[name] == f"bytes of {name}".encode()


def test_the_first_deploy_finds_no_list_and_still_publishes(tmp_path, capsys):
    builds = deploy(tmp_path, Live(), app(1))
    assert builds == [{"id": keep_assets.build_id(app(1)), "files": sorted(app(1))}]
    assert "::warning::no list of earlier builds" in capsys.readouterr().out


def test_only_the_latest_builds_are_kept_so_the_site_does_not_grow_forever(tmp_path):
    live = Live()
    for n in range(1, 6):
        builds = deploy(tmp_path, live, app(n), generations=3)
    assert [b["id"] for b in builds] == [keep_assets.build_id(app(n)) for n in (5, 4, 3)]
    assert {"index-build003.js", "index-build004.js", "index-build005.js"} <= set(live.files)
    assert not {"index-build001.js", "index-build002.js"} & set(live.files)
    # the shared font is one file, whichever builds name it
    assert "inter-latin-Ab_c-123.woff2" in live.files


def test_a_file_every_kept_build_shares_is_not_downloaded(tmp_path):
    live = Live()
    deploy(tmp_path, live, app(1))
    deploy(tmp_path, live, app(2))
    assert sorted(live.asked) == ["index-build001.css", "index-build001.js", "kept.json"]


# The data jobs deploy many times a day without changing the app. If each of
# those deploys counted as a build, a busy day would push out the build a
# phone's open tab still runs.
def test_deploys_that_bring_only_data_do_not_use_up_generations(tmp_path):
    live = Live()
    deploy(tmp_path, live, app(1), generations=3)
    deploy(tmp_path, live, app(2), generations=3)
    for _ in range(10):
        builds = deploy(tmp_path, live, app(2), generations=3)
    assert [b["id"] for b in builds] == [keep_assets.build_id(app(n)) for n in (2, 1)]
    assert "index-build001.js" in live.files


def test_a_build_published_again_moves_to_the_front_once(tmp_path):
    live = Live()
    for n in (1, 2, 1):  # a revert builds the first app again
        builds = deploy(tmp_path, live, app(n), generations=3)
    assert [b["id"] for b in builds] == [keep_assets.build_id(app(n)) for n in (1, 2)]


def test_a_file_that_cannot_be_downloaded_is_skipped_and_the_rest_kept(tmp_path, capsys):
    live = Live()
    deploy(tmp_path, live, app(1))
    live.down = {"index-build001.css"}
    builds = deploy(tmp_path, live, app(2))
    out = capsys.readouterr().out
    assert "::warning::could not keep assets/index-build001.css of an earlier build: HTTP 404" in out
    assert "index-build001.js" in live.files
    assert "index-build001.css" not in live.files
    # left out of the list too: the site it was on is gone, so no later deploy can find it
    assert "index-build001.css" not in builds[1]["files"]


def test_a_live_site_that_is_down_costs_a_few_tries_not_the_deploy(tmp_path, capsys):
    live = Live()
    for n in range(1, 6):
        deploy(tmp_path, live, app(n))
    live.down = {name for name in live.files if name != "kept.json"}
    builds = deploy(tmp_path, live, app(6))
    assert len(live.asked) == 1 + keep_assets.GIVE_UP_AFTER  # the list, then the files until it gives up
    assert "::warning::3 downloads in a row failed" in capsys.readouterr().out
    assert [b["id"] for b in builds][0] == keep_assets.build_id(app(6))


@pytest.mark.parametrize("text", [
    "not json",
    '{"builds": "x"}',
    '{"builds": [{"id": "a", "files": ["../../index.html"]}]}',
    '{"builds": [{"id": "a", "files": ["kept.json"]}]}',
])
def test_a_broken_list_is_ignored_and_nothing_is_written_outside_assets(tmp_path, text, capsys):
    live = Live()
    live.files = {"kept.json": text.encode()}
    builds = deploy(tmp_path, live, app(1))
    assert builds == [{"id": keep_assets.build_id(app(1)), "files": sorted(app(1))}]
    assert live.asked == ["kept.json"]
    assert "is not a list of builds" in capsys.readouterr().out
    assert sorted(p.name for p in (tmp_path / "site").iterdir()) == ["assets"]


def test_a_deploy_without_the_app_keeps_the_earlier_builds(tmp_path):
    # pages.yml publishes the classic page when the app does not build; tabs
    # still open on the app keep loading their screens.
    live = Live()
    deploy(tmp_path, live, app(1))
    builds = deploy(tmp_path, live, [])
    assert [b["id"] for b in builds] == [keep_assets.build_id(app(1))]
    assert "index-build001.js" in live.files


class _Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture
def server(tmp_path, monkeypatch):
    root = tmp_path / "served"
    root.mkdir()
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Handler, directory=str(root)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    for var in ("NO_PROXY", "no_proxy"):
        monkeypatch.setenv(var, "127.0.0.1")
    yield root, f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()


# The download itself: only a 200 with a body becomes a file. A 404 page or
# an empty answer published under a script's name would break every page that
# loads it, worse than the 404 it replaces.
def test_curl_keeps_only_a_whole_answer(tmp_path, server):
    if shutil.which("curl") is None:
        pytest.skip("curl is not installed")
    root, base = server
    (root / "index-a.js").write_text("code")
    (root / "empty.js").write_text("")
    dest = tmp_path / "out"
    dest.mkdir()
    assert keep_assets.curl(f"{base}/index-a.js", dest / "index-a.js") is None
    assert (dest / "index-a.js").read_text() == "code"
    assert keep_assets.curl(f"{base}/missing.js", dest / "missing.js") == "HTTP 404"
    assert keep_assets.curl(f"{base}/empty.js", dest / "empty.js") == "empty"
    assert sorted(p.name for p in dest.iterdir()) == ["index-a.js"]
