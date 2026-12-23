# notify: the daily menu on Telegram and as a web push

A Cloudflare Worker that sends boun.app's menu at the times the channel has
always posted it, Istanbul time:

| Cron (UTC)    | Istanbul | Meals          |
|---------------|----------|----------------|
| `15 8 * * *`  | 11:15    | lunch, dinner  |
| `45 13 * * *` | 16:45    | dinner         |

Istanbul is UTC+3 all year, so the crons never move.

It replaces the GitHub schedule in `telegram.yml`. GitHub starts a scheduled
run when it has capacity, not at its cron time: on 2026-12-08 the 11:15 run
started at 23:22 and the 16:45 run at 03:20 the next night. Cloudflare's cron
triggers run on time.

## What it does

The Worker does not format anything. The site deploy (`pages.yml`) runs
`job/notify.py` over the published data and serves one file per day with a
menu at `https://boun.app/notify/YYYY-MM-DD.json`:

```json
{
 "date": "2026-12-09",
 "slots": {
  "lunch,dinner": {"telegram": "ÖĞLE\n...", "onesignal": {"app_id": "...", "idempotency_key": "..."}},
  "dinner": {"telegram": "AKŞAM\n...", "onesignal": {"...": "..."}}
 }
}
```

The text is what `job/telegram.py` posts and the body is what `job/push.py`
sends, made by the same functions. The files cover every day the data has,
so the coming weeks are ready before a data run is late.

On each cron the Worker:

1. takes the Istanbul date of the scheduled time and the slot of the cron;
2. fetches that day's file. A missing slot means no menu for those meals: it
   logs that and sends nothing. On a 404 it reads `/notify/index.json`
   (`first`, `last` and the `no_menu` dates between them): on a day without a
   menu, or after the last one published, it logs which and sends nothing;
   any other missing file, or a missing index, is a deploy that did not make
   the files, and the run fails;
3. posts the `telegram` text to `@BounApp` (`sendMessage`, link previews off)
   with `TELEGRAM_BOT_TOKEN`;
4. sends the `onesignal` body to OneSignal's Create message API with
   `ONESIGNAL_REST_API_KEY`. Without that secret it skips the push. The body
   has `job/push.py`'s idempotency key, so OneSignal drops a second send of
   the same day and meals, from a manual `push.yml` run for example.

Telegram and OneSignal are tried separately: one failing does not stop the
other. A failure is logged, and the run then throws so Cloudflare's dashboard
shows it as failed. Before it sends anything the run tells Cloudflare not to
retry it (`controller.noRetry()`): Telegram has no idempotency key, so a retry
after a failed push would post the menu twice. A run that could not fetch the
day's file has sent nothing and may be retried. Logs never contain a secret or the Telegram URL, which
holds the token. Run logs are kept in the dashboard under the Worker's Logs.
Cloudflare's tracing stays off in `wrangler.jsonc`: it records the full URL of
every request a Worker makes, so it would keep the token.

## Deploy

`.github/workflows/notify.yml` runs the tests and `wrangler deploy --dry-run`
on every push and pull request that touches `notify/`. On a push to master it
then runs `wrangler deploy` in the GitHub environment `cloudflare`.

The Worker's secrets are not part of the deploy. Cloudflare's Wrangler
configuration docs say: "Wrangler will not delete your secrets (encrypted
environment variables) unless you run `wrangler secret delete <key>`."
(<https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth>).
The crons, by contrast, come from `wrangler.jsonc`: a deploy replaces any
trigger changed in the dashboard.

## One-time setup (owner)

1. In the Cloudflare dashboard, open the **Account API tokens** page
   (<https://dash.cloudflare.com/?to=/:account/api-tokens>) and select **Create
   Token**. Under **Permission policies**, open the **Custom** dropdown and
   select **Edit Cloudflare Workers**. Limit it to this account; if the form
   asks for a zone, choose boun.app alone (the Worker has no route, so it uses
   none). Steps as in
   <https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/>.
2. In GitHub, Settings > Environments, open `cloudflare`, or create it. GitHub
   makes it by itself when the deploy job first runs, open to every branch, so
   check its rule either way: under **Deployment branches and tags** choose
   **Selected branches and tags** and add only `master`. Then add two environment
   secrets: `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID`
   (see <https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/>).
3. Deploy: in GitHub, Actions > notify, open the latest run on master and
   select **Re-run failed jobs**. The deploy job fails on every such run until
   step 2 is done. GitHub re-runs a run for 30 days; after that, any merge that
   changes `notify/` deploys. The Worker `boun-app-notify` then appears under
   Workers & Pages. It has no public URL. A new cron can take 15 minutes to
   start, and a time that passes before then is missed.
4. In the Worker's Settings > Variables and Secrets, select **Add**, choose the
   type **Secret**, name it `TELEGRAM_BOT_TOKEN`, paste the token of the bot that
   posts to the channel, and select **Deploy**: without that last click nothing
   is saved. GitHub does not show the copy `telegram.yml` uses; @BotFather does
   (`/mybots`, the bot, API Token). Until the secret is set, each run with a menu
   fails with "TELEGRAM_BOT_TOKEN is not set".
5. Add the secret `ONESIGNAL_REST_API_KEY` (OneSignal's App API key) the same way, only
   after confirming the old AWS Lambda no longer sends, so subscribers do not
   get two pushes. Until then the Worker sends no push.
6. Check the crons. The dashboard lists them under the Worker's Settings >
   Triggers > Cron Triggers, and Settings > Trigger Events > View events
   shows the latest runs, with their logs under Logs. To run one by hand,
   locally:

   ```sh
   pnpm install
   pnpm exec wrangler dev
   # the 16:45 cron, as if it fired now
   curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=45+13+*+*+*"
   # the 11:15 cron of 2026-12-09 (time is the scheduled time in epoch ms)
   curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=15+8+*+*+*&time=1796804100000"
   ```

   Locally the Worker reads the live file from boun.app. With no secrets it
   logs that there is no menu or fails on the missing Telegram token, and
   sends nothing. A `.dev.vars` file with the real token would post to the channel.

## Develop

Node 24 and pnpm 12 (`.tool-versions`, `packageManager`). `pnpm test` runs
the tests with `node --test`. The Worker has no runtime dependencies;
wrangler is a pinned dev dependency.
