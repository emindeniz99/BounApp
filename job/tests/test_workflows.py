"""What the site deploy (pages.yml) promises the data: nothing optional can hold it back."""

import re
from pathlib import Path

PAGES = (Path(__file__).parents[2] / ".github/workflows/pages.yml").read_text(encoding="utf-8")


def test_a_hanging_app_build_or_download_leaves_time_to_publish_the_data():
    # continue-on-error covers a step that fails, not one that hangs: npm
    # waiting on its registry would run into the job's limit, and a job that
    # is stopped publishes nothing, the menus included.
    build = PAGES.split("\n  build:\n", 1)[1].split("\n  deploy:\n", 1)[0]
    job = int(re.search(r"^    timeout-minutes: (\d+)\b", build, re.M)[1])
    steps = re.split(r"^      - ", build, flags=re.M)[1:]
    limits = {}
    for name in ("Build the app over the root", "Keep the files of earlier app builds"):
        [step] = [s for s in steps if s.startswith(f"name: {name}\n")]
        assert "continue-on-error: true" in step
        limit = re.search(r"^        timeout-minutes: (\d+)\b", step, re.M)
        assert limit, f"{name} has no limit of its own"
        limits[name] = int(limit[1])
    # The other steps took under two minutes in December 2026.
    assert sum(limits.values()) + 5 <= job
