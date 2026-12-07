# boun.app Telegram bot

A Cloudflare Worker that answers people who message the bot:

| Command | Reply |
|---|---|
| `/bugun`, `/today` | today's lunch and dinner |
| `/yarin`, `/tomorrow` | tomorrow's lunch and dinner |
| `/aksam` | tonight's dinner |
| `/sinema` | SineBU screenings from today through the next six days |
| `/help`, `/start`, any other command | the command list |

Dates are Istanbul dates. A menu reply starts with the day ("7 Aralık
Pazartesi") and then shows the meals in the format of the channel posts at
t.me/BounApp (`job/telegram.py`); `test/format.test.ts` runs the Python
code on the same days and compares the two outputs. The bot also accepts
the spellings `/bugün`, `/yarın` and `/akşam`, and `/bugun@BotName` in groups.

The Worker reads the public files under `https://boun.app/api/v2/`
(`days/<yyyy>/<date>.json`, `cinema/<yyyy-mm>.json`) and keeps each answer,
404s included, in the Workers cache for 10 minutes. It ignores updates that
are not a command (plain text, stickers, edits, channel posts) and answers
them with 200.

GitHub Actions cannot receive Telegram's webhook, so this part runs on
Cloudflare. The daily channel posts stay in `job/telegram.py` and
`.github/workflows/telegram.yml`.

## Secrets and logs

The Worker needs two secrets, set with `wrangler secret put` and never
committed:

- `TELEGRAM_BOT_TOKEN`: the token from @BotFather.
- `TELEGRAM_WEBHOOK_SECRET`: a random string you choose. You give it to
  `setWebhook` as `secret_token`, and Telegram sends it back in the
  `X-Telegram-Bot-Api-Secret-Token` header. The Worker compares it in
  constant time and answers 401 to any request without it.

The Worker logs one line per command, `{"command":"bugun","chat_type":"private"}`,
and Telegram's error description when `sendMessage` fails. It does not log
chat ids, names, message text or tokens. `wrangler.toml` turns Workers Logs
on and traces off, because a trace would store the `sendMessage` URL, and
that URL holds the token.

## Deploy

You need a Cloudflare account that holds the `boun.app` zone. `wrangler.toml`
serves the Worker at `https://bot.boun.app/` as a custom domain: `wrangler
deploy` creates the DNS record and the certificate. The Workers cache works
on a custom domain. To use another hostname, change `routes` in
`wrangler.toml` and the URL in step 6.

Run these in `bot/`:

1. Install the pinned tools and log in:

   ```sh
   mise install
   pnpm install --frozen-lockfile
   pnpm exec wrangler login
   ```

2. Make a webhook secret (Telegram allows `A-Z`, `a-z`, `0-9`, `_` and `-`,
   up to 256 characters) and keep it for steps 3 and 6:

   ```sh
   openssl rand -hex 32
   ```

3. Store both secrets. Wrangler prompts for each value, so they stay out of
   your shell history. On the first run it asks whether to create the
   `boun-app-bot` Worker; answer yes.

   ```sh
   pnpm exec wrangler secret put TELEGRAM_BOT_TOKEN
   pnpm exec wrangler secret put TELEGRAM_WEBHOOK_SECRET
   ```

4. Deploy:

   ```sh
   pnpm exec wrangler deploy
   ```

5. Check that the Worker refuses a request without the secret:

   ```sh
   curl -i https://bot.boun.app/   # 401 unauthorized
   ```

6. Point Telegram at the Worker. `read -rs` keeps the token and secret out
   of the history and off the screen:

   ```sh
   read -rs TOKEN    # paste the bot token, press Enter
   read -rs SECRET   # paste the webhook secret from step 2
   curl -s "https://api.telegram.org/bot$TOKEN/setWebhook" \
     --data-urlencode "url=https://bot.boun.app/" \
     --data-urlencode "secret_token=$SECRET" \
     --data-urlencode 'allowed_updates=["message"]' \
     --data-urlencode "drop_pending_updates=true"
   ```

7. Register the command list that Telegram shows in the `/` menu, in Turkish
   and, for English-language Telegram apps, in English:

   ```sh
   curl -s "https://api.telegram.org/bot$TOKEN/setMyCommands" \
     -H 'content-type: application/json' \
     -d '{"commands":[
       {"command":"bugun","description":"Bugünün öğle ve akşam menüsü"},
       {"command":"yarin","description":"Yarının menüsü"},
       {"command":"aksam","description":"Bu akşamın menüsü"},
       {"command":"sinema","description":"Önümüzdeki 7 günün SineBU gösterimleri"},
       {"command":"help","description":"Komutlar"}]}'
   curl -s "https://api.telegram.org/bot$TOKEN/setMyCommands" \
     -H 'content-type: application/json' \
     -d '{"language_code":"en","commands":[
       {"command":"today","description":"Today'"'"'s lunch and dinner"},
       {"command":"tomorrow","description":"Tomorrow'"'"'s menu"},
       {"command":"aksam","description":"Tonight'"'"'s dinner"},
       {"command":"sinema","description":"SineBU screenings this week"},
       {"command":"help","description":"Commands"}]}'
   unset TOKEN SECRET
   ```

8. Send `/bugun` to the bot. `pnpm exec wrangler tail` shows the log lines
   live, and `getWebhookInfo` shows Telegram's last delivery error, if any.

To stop the bot, call `deleteWebhook` with the token, then run
`pnpm exec wrangler delete`.

## The same bot as the channel, or a second one

One token can do both jobs: `job/telegram.py` calls `getMe`,
`getChatMember` and `sendMessage`, and none of those conflicts with a
webhook. Only `getUpdates` stops working once a webhook is set, and the
job does not use it.

- **Same bot.** People see one name in the channel and in their chats, and
  you manage one token. The token then lives in two places, the GitHub
  `telegram` environment and the Worker's secrets, and whoever gets it from
  either can post to t.me/BounApp.
- **Second bot.** Make it with @BotFather and do not add it to the channel.
  A leaked Worker token can then answer chats but cannot post to the
  channel. People see two bot names.

The second bot keeps a Cloudflare mistake away from the channel. Pick the
same bot if one name matters more to you.

## Develop

Node and pnpm versions come from `.tool-versions` and `package.json`.

```sh
pnpm test            # vitest; needs python3 for the comparison with job/telegram.py
pnpm run typecheck
pnpm run build       # wrangler deploy --dry-run: bundles the Worker, uploads nothing
```

The tests replace `fetch` and the cache with fakes, so they make no network
requests. `.github/workflows/bot.yml` runs all three on changes to `bot/`.
It has no deploy job.
