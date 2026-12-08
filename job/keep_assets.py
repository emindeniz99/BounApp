"""Keep the files of earlier app builds in the published site.

python -m job.keep_assets <site> <origin>, where <site> is the site the
deploy is about to publish (the app built into it) and <origin> the live
site, https://boun.app. It downloads files into <site>/assets/ and writes
<site>/assets/kept.json.

Each deploy publishes a whole new site, so the files of the build before it
(assets/<name>-<hash>.js and .css, named by their content) are gone the
moment it goes live. A page that names them can still be in use: GitHub
Pages lets a browser reuse an HTML file for 10 minutes (cache-control:
max-age=600), and an open tab loads a screen's chunk only when the screen is
first opened. Such a page got 404s and the app did not start, leaving the
no-JavaScript text of index.html on screen (iPhone Safari, December 2026).

So every deploy publishes assets/kept.json: the files of the latest
GENERATIONS app builds, newest first. The next deploy reads it from the live
site, downloads the listed files its own build lacks, and writes it again
with its own build in front. Builds, not days, bound the list: a deploy that
only brings new data builds the same files as the one before it and adds no
generation, and nothing here reads the clock (job/tests/test_clock.py says
why). The app's index.html reloads once from the network when a file is
missing all the same (a tab open across more than GENERATIONS builds).

Nothing here may stop the deploy or hold back the data: a missing or broken
list (the first deploy finds none), or a file that cannot be downloaded, is a
::warning:: and the site goes out with what there is. A file that could not
be downloaded leaves the list, since the site this deploy replaces is the
only place it was.
Standard library and curl only: the deploy job installs nothing.
"""

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

GENERATIONS = 30
LIST = "kept.json"
# Vite writes assets/ flat. The names come from the live site, so anything
# else is refused rather than written somewhere under the site.
NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.-]*$")
# Consecutive failed downloads after which the live site counts as down and
# the rest are not tried: each one can take a minute of retries.
GIVE_UP_AFTER = 3


def warn(message):
    print(f"::warning::{message}")


def build_id(files):
    """The same id for the same set of files, which Vite names by their content."""
    return hashlib.sha256("\n".join(sorted(files)).encode()).hexdigest()[:16]


def parse(text):
    """The builds of a kept.json; ValueError when it is not one."""
    doc = json.loads(text)
    builds = doc.get("builds") if isinstance(doc, dict) else None
    if not isinstance(builds, list):
        raise ValueError("no builds list")
    out = []
    for b in builds:
        if not (isinstance(b, dict) and isinstance(b.get("id"), str) and isinstance(b.get("files"), list)):
            raise ValueError(f"not a build: {b!r:.80}")
        if not all(isinstance(f, str) and NAME.match(f) and f != LIST for f in b["files"]):
            raise ValueError(f"a file name that is not a plain assets/ name in build {b['id']}")
        out.append({"id": b["id"], "files": sorted(set(b["files"]))})
    return out


def select(current, previous, generations=GENERATIONS):
    """The builds to keep: this deploy's own first (unless it built no app),
    then the earlier ones, each build once, the latest `generations` in all."""
    builds = [{"id": build_id(current), "files": sorted(current)}] if current else []
    for b in previous:
        if b["id"] not in {k["id"] for k in builds}:
            builds.append(b)
    return builds[:generations]


def curl(url, dest, headers=()):
    """Download url to dest; None on a 200 with a body, else why not (dest is then absent)."""
    part = dest.with_name(dest.name + ".part")
    cmd = ["curl", "--silent", "--show-error", "--retry", "3", "--connect-timeout", "10", "--max-time", "30",
           "--output", str(part), "--write-out", "%{http_code}"]
    for h in headers:
        cmd += ["--header", h]
    result = subprocess.run([*cmd, url], capture_output=True, text=True, check=False)
    status = result.stdout.strip()
    if result.returncode != 0:
        reason = f"curl exit {result.returncode}: {result.stderr.strip()[:200]}"
    elif status != "200":
        reason = f"HTTP {status}"
    elif not part.exists() or part.stat().st_size == 0:
        reason = "empty"
    else:
        part.replace(dest)
        return None
    part.unlink(missing_ok=True)
    return reason


def main(site, origin, fetch=curl, generations=GENERATIONS):
    assets = Path(site) / "assets"
    assets.mkdir(parents=True, exist_ok=True)
    current = {p.name for p in assets.iterdir() if p.is_file() and NAME.match(p.name) and p.name != LIST}
    base = origin.rstrip("/") + "/assets/"

    previous = []
    listed = assets / LIST
    # no-cache: a list older than the live site would leave out the build it serves
    reason = fetch(base + LIST, listed, headers=("Cache-Control: no-cache",))
    if reason:
        warn(f"no list of earlier builds at {base + LIST} ({reason}); only this build's files are published")
    else:
        try:
            previous = parse(listed.read_text(encoding="utf-8"))
        except (ValueError, UnicodeDecodeError) as err:
            warn(f"{base + LIST} is not a list of builds ({err}); only this build's files are published")
        listed.unlink()

    builds = select(current, previous, generations)
    have, lost, failures = set(current), set(), 0
    for name in sorted({f for b in builds for f in b["files"]} - have):
        if failures >= GIVE_UP_AFTER:
            lost.add(name)
            continue
        reason = fetch(base + name, assets / name)
        if reason:
            warn(f"could not keep assets/{name} of an earlier build: {reason}")
            lost.add(name)
            failures += 1
        else:
            have.add(name)
            failures = 0
    if failures >= GIVE_UP_AFTER:
        warn(f"{GIVE_UP_AFTER} downloads in a row failed, so the other files of earlier builds were not tried")

    kept = [{"id": b["id"], "files": [f for f in b["files"] if f not in lost]} for b in builds]
    kept = [b for b in kept if b["files"]]
    listed.write_text(json.dumps({"builds": kept}, indent=1) + "\n", encoding="utf-8")
    added = len(have) - len(current)
    print(f"kept.json: {len(kept)} builds; {added} files of earlier builds kept, {len(lost)} lost")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
