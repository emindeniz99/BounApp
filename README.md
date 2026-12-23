# boun.app

[boun.app](https://boun.app) shows what the Boğaziçi University cafeteria
serves today, with every menu since 2019. It also has the SineBU film
program, university events, the academic calendar, the campus shuttle, İETT's
59RK and 59HS, meal prices and Ramadan hours. The site is in Turkish and
English and opens offline once visited. It needs iOS 15.4, Chrome 108,
Firefox 121 or newer.

It is a student project. The university does not run it.

## Parts

| Path | What it is |
|---|---|
| `job/` | Python that reads the university's public pages and writes JSON files |
| `data` branch | What the job wrote: a file per day, per film month, and so on. Only the job commits there |
| `app/` | The site: React, Vite, Panda CSS |
| `notify/` | A Cloudflare Worker that posts the menu to Telegram and as a web push. Not deployed yet (December 2026) |
| `api/` | The documentation page of the open data, [boun.app/api](https://boun.app/api/) |
| `index.html`, `2019/`, `legacy/`, most root files | The older pages. `/2019/` still works; `index.html` is published only if the app does not build |

## How the data flows

1. `data.yml` runs `job/run.py` twice a day. Each source is read on its own,
   so one site that times out does not stop the others, and its earlier data
   stays.
2. The run commits what changed to the `data` branch. `status.json` says
   which sources worked; [boun.app/status](https://boun.app/status/) shows it.
   After three failed runs in a row, `job/health.py` opens an issue.
3. `pages.yml` publishes `master` and the `data` branch as one site: the data
   under `/api/v2/`, the files made from it (`all.json`, RSS, calendars, CSV,
   `openapi.json`), and the app over the root. It runs after each data run and
   each push to `master`.
4. The app reads `/api/v2/` in the browser. Nothing is computed for "today"
   at build time, because a scheduled run can be hours late.

## Run and test

Each block starts in the repository's root.

### Job (Python 3.13)

```sh
python3.13 -m venv ../boun-venv
../boun-venv/bin/pip install --require-hashes --only-binary :all: --no-deps -r job/requirements-test.txt
../boun-venv/bin/python -m pytest -q job/tests
```

The tests use saved pages and need no network. To run the job itself, give it
a checkout of the `data` branch. This reads the live university sites and
changes files in `../boun-data`; it commits nothing.

```sh
git fetch origin data
git worktree add --detach ../boun-data origin/data
../boun-venv/bin/python -m job.run --data ../boun-data
```

### App (Node 24)

```sh
cd app
npm install --global "pnpm@$(node -p 'require("./package.json").packageManager.split("@")[1]')"
pnpm install --frozen-lockfile
pnpm dev               # the app with the live data of boun.app
pnpm test
pnpm run lint:design   # checks DESIGN.md
pnpm run build         # also checks the types
pnpm run test:browser  # the build in Chromium; CI also runs WebKit and Firefox
```

### Notify (Node 24, and pnpm as above)

```sh
cd notify
pnpm install --frozen-lockfile
pnpm test
pnpm exec wrangler deploy --dry-run   # bundles the Worker, uploads nothing
```

### Old pages

Needs Playwright with Chromium where Node can find it.

```sh
node tests/legacy/shim-2019.js     # /2019/
node tests/legacy/shim-2019.js /   # the classic front page
```

## Open data

Everything the site shows is at `https://boun.app/api/v2/` as JSON, with RSS,
iCalendar and CSV copies. No key is needed. For example, one day's menu:

```sh
curl https://boun.app/api/v2/days/2026/2026-12-08.json
```

[boun.app/api](https://boun.app/api/) lists the files,
[openapi.json](https://boun.app/api/v2/openapi.json) describes them, and
[llms.txt](https://boun.app/llms.txt) is the short guide for language models.

## Where the documentation is

- The job: the comment at the top of each file in `job/`, starting with
  `run.py`. The file formats are the JSON Schemas in `job/schema/`.
- The app's look and components: [app/DESIGN.md](app/DESIGN.md)
- The Worker and its setup: [notify/README.md](notify/README.md)
- Publishing: the comments in `.github/workflows/`
- Dated research notes with their scripts: `docs/research/`

## Licence

This repository has no licence file, so it grants no general right to reuse
the code. The menus and programs are the university's content; the
[data page](https://boun.app/api/#source) says how to name the source. Film
texts and posters are under TMDB's terms, and each dish photo has its own
licence, listed in `app/public/photos/photos.json`.
