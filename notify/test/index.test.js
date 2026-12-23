// The Worker sends each slot once, at its time, to the right day, and a
// failure in one channel neither hides nor stops the other.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import worker, { istanbulDate, run, slotOf } from "../src/index.js"

const TOKEN = "123456:SECRET-token"
const KEY = "os_v2_app_SECRETKEY"

// 2026-12-09 as job/notify.py writes it, the texts cut short.
const DAY = {
  date: "2026-12-09",
  slots: {
    "lunch,dinner": {
      telegram: "ÖĞLE\nBrokoli Çorba\n\nAKŞAM\nSaray Çorbası",
      onesignal: { app_id: "16a94c8d-5853-4ef9-b16e-a46f7d509fc2", idempotency_key: "dcdf15b6-23e7-588e-b09d-ca1b32d7a05d" },
    },
    dinner: {
      telegram: "AKŞAM\nSaray Çorbası",
      onesignal: { app_id: "16a94c8d-5853-4ef9-b16e-a46f7d509fc2", idempotency_key: "6720f5ec-4833-5957-8117-a178eca157a5" },
    },
  },
}

// job/notify.py's index.json: 12-06 is a day the cafeteria was closed.
const INDEX = { first: "2026-12-04", last: "2026-12-31", no_menu: ["2026-12-06"] }

// 11:15 and 16:45 Istanbul on 2026-12-09, as Cloudflare passes scheduledTime.
const MORNING = Date.parse("2026-12-09T08:15:00Z")
const AFTERNOON = Date.parse("2026-12-09T13:45:00Z")

/** A fetch that serves files and answers Telegram and OneSignal, recording every request. */
function fake({ files = { "2026-12-09": DAY, index: INDEX }, telegram = 200, onesignal = 200, down = [] } = {}) {
  const calls = []
  const fetch = async (url, init = {}) => {
    calls.push({ url, init })
    const json = (status, body) => new Response(JSON.stringify(body), { status })
    if (url.startsWith("https://boun.app/notify/")) {
      const name = url.match(/([^/]+)\.json$/)[1]
      return files[name] ? json(200, files[name]) : new Response("<html>404</html>", { status: 404 })
    }
    if (url.startsWith("https://api.telegram.org/")) {
      if (down.includes("telegram")) throw new TypeError(`fetch failed: ${url}`)
      return telegram === 200
        ? json(200, { ok: true, result: { message_id: 7 } })
        : json(telegram, { ok: false, description: "Unauthorized" })
    }
    if (url.startsWith("https://api.onesignal.com/")) {
      return onesignal === 200 ? json(200, { id: "abc" }) : json(onesignal, { errors: ["Access denied"] })
    }
    throw new Error(`unexpected request ${url}`)
  }
  return { fetch, calls }
}

function logger() {
  const lines = []
  return { lines, log: (l) => lines.push(l), error: (l) => lines.push(l) }
}

const sent = (calls, host) => calls.filter((c) => c.url.includes(host))

test("each cron sends its own slot: both meals at 11:15, dinner at 16:45", () => {
  assert.equal(slotOf("15 8 * * *"), "lunch,dinner")
  assert.equal(slotOf("45 13 * * *"), "dinner")
  // A cron added to wrangler.jsonc without a slot must fail, not send the wrong meals.
  assert.throws(() => slotOf("0 9 * * *"), /unknown cron/)
})

test("the date is Istanbul's, which turns three hours before UTC's", () => {
  assert.equal(istanbulDate(Date.parse("2026-12-08T20:59:00Z")), "2026-12-08")
  assert.equal(istanbulDate(Date.parse("2026-12-08T21:00:00Z")), "2026-12-09")
  assert.equal(istanbulDate(Date.parse("2026-12-09T13:45:00Z")), "2026-12-09")
  assert.equal(istanbulDate(Date.parse("2026-12-31T21:30:00Z")), "2027-01-01")
})

test("the 11:15 run posts the file's text to the channel and its body to OneSignal", async () => {
  const { fetch, calls } = fake()
  const log = logger()
  await run({ cron: "15 8 * * *", scheduledTime: MORNING, env: { TELEGRAM_BOT_TOKEN: TOKEN, ONESIGNAL_REST_API_KEY: KEY }, fetch, log })

  assert.equal(calls[0].url, "https://boun.app/notify/2026-12-09.json")
  const [tg] = sent(calls, "api.telegram.org")
  assert.equal(tg.url, `https://api.telegram.org/bot${TOKEN}/sendMessage`)
  assert.deepEqual(JSON.parse(tg.init.body), {
    chat_id: "@BounApp",
    text: DAY.slots["lunch,dinner"].telegram,
    disable_web_page_preview: true,
  })
  const [os] = sent(calls, "api.onesignal.com")
  assert.equal(os.url, "https://api.onesignal.com/notifications?c=push")
  assert.equal(os.init.headers.Authorization, `Key ${KEY}`)
  // The body as job/push.py made it, idempotency key and all, so a manual
  // push.yml run the same day cannot send it again.
  assert.deepEqual(JSON.parse(os.init.body), DAY.slots["lunch,dinner"].onesignal)
  assert.ok(log.lines.every((l) => !l.includes("SECRET")))
})

test("the 16:45 run sends dinner only", async () => {
  const { fetch, calls } = fake()
  await run({ cron: "45 13 * * *", scheduledTime: AFTERNOON, env: { TELEGRAM_BOT_TOKEN: TOKEN }, fetch, log: logger() })
  assert.equal(JSON.parse(sent(calls, "api.telegram.org")[0].init.body).text, "AKŞAM\nSaray Çorbası")
})

const ENV = { TELEGRAM_BOT_TOKEN: TOKEN, ONESIGNAL_REST_API_KEY: KEY }
const morningOf = (date) => ({ cron: "15 8 * * *", scheduledTime: Date.parse(`${date}T08:15:00Z`), env: ENV })

test("a day without a menu sends nothing, does not fail and says why in the log", async () => {
  // As the old poster stayed silent: a day the cafeteria was closed, and one
  // after the last published menu.
  for (const [date, why] of [
    ["2026-12-06", /2026-12-06 lunch,dinner: no menu that day, sending nothing/],
    ["2027-01-01", /2027-01-01 lunch,dinner: no menu published after 2026-12-31, sending nothing/],
  ]) {
    const { fetch, calls } = fake()
    const log = logger()
    await run({ ...morningOf(date), fetch, log })
    assert.equal(sent(calls, "https://api.").length, 0)
    assert.equal(log.lines.length, 1)
    assert.match(log.lines[0], why)
  }
})

test("a day whose file the deploy did not make fails the run", async () => {
  // pages.yml publishes the site even when job/notify.py fails, and a missing
  // file then looked like a day without a menu: no post, and a green run.
  const { fetch, calls } = fake()
  await assert.rejects(run({ ...morningOf("2026-12-10"), fetch, log: logger() }), /notify\/2026-12-10\.json is missing/)
  assert.equal(sent(calls, "https://api.").length, 0)
})

test("a site without any notify files fails the run", async () => {
  const { fetch } = fake({ files: {} })
  await assert.rejects(run({ ...morningOf("2026-12-10"), fetch, log: logger() }), /notify\/index\.json is missing/)
})

test("a meal with no menu sends nothing at its time", async () => {
  const lunchOnly = { date: "2026-12-09", slots: { "lunch,dinner": DAY.slots["lunch,dinner"] } }
  const { fetch, calls } = fake({ files: { "2026-12-09": lunchOnly } })
  await run({ cron: "45 13 * * *", scheduledTime: AFTERNOON, env: { TELEGRAM_BOT_TOKEN: TOKEN, ONESIGNAL_REST_API_KEY: KEY }, fetch, log: logger() })
  assert.equal(calls.length, 1)
})

test("a file the site cannot serve fails the run rather than passing as a day without a menu", async () => {
  const fetch = async () => new Response("", { status: 503 })
  await assert.rejects(
    run({ cron: "15 8 * * *", scheduledTime: MORNING, env: { TELEGRAM_BOT_TOKEN: TOKEN }, fetch, log: logger() }),
    /HTTP 503/,
  )
})

test("without the OneSignal key the push is skipped and the channel still gets the menu", async () => {
  // The owner adds the key only once the old AWS Lambda has stopped, so
  // subscribers never get two pushes. Until then the run is not a failure.
  const { fetch, calls } = fake()
  await run({ cron: "15 8 * * *", scheduledTime: MORNING, env: { TELEGRAM_BOT_TOKEN: TOKEN }, fetch, log: logger() })
  assert.equal(sent(calls, "api.onesignal.com").length, 0)
  assert.equal(sent(calls, "api.telegram.org").length, 1)
})

test("a Telegram failure does not stop the push, and the run fails without showing the token", async () => {
  const { fetch, calls } = fake({ telegram: 401 })
  const log = logger()
  await assert.rejects(
    run({ cron: "15 8 * * *", scheduledTime: MORNING, env: { TELEGRAM_BOT_TOKEN: TOKEN, ONESIGNAL_REST_API_KEY: KEY }, fetch, log }),
    /telegram failed/,
  )
  assert.equal(sent(calls, "api.onesignal.com").length, 1)
  assert.ok(log.lines.some((l) => l.includes("telegram failed: HTTP 401: Unauthorized")))
  assert.ok(log.lines.some((l) => l.includes("onesignal: notification abc")))
  assert.ok(log.lines.every((l) => !l.includes("SECRET")))
})

test("an unreachable Telegram is logged without its URL, which holds the token", async () => {
  const { fetch } = fake({ down: ["telegram"] })
  const log = logger()
  await assert.rejects(run({ cron: "15 8 * * *", scheduledTime: MORNING, env: { TELEGRAM_BOT_TOKEN: TOKEN }, fetch, log }))
  assert.ok(log.lines.some((l) => l.includes("could not reach Telegram")))
  assert.ok(log.lines.every((l) => !l.includes("SECRET") && !l.includes("api.telegram.org")))
})

test("a OneSignal failure does not stop the channel post", async () => {
  const { fetch, calls } = fake({ onesignal: 403 })
  const log = logger()
  await assert.rejects(
    run({ cron: "15 8 * * *", scheduledTime: MORNING, env: { TELEGRAM_BOT_TOKEN: TOKEN, ONESIGNAL_REST_API_KEY: KEY }, fetch, log }),
    (e) => e.message.endsWith("onesignal failed") && !e.message.includes("telegram"),
  )
  assert.equal(sent(calls, "api.telegram.org").length, 1)
  assert.ok(log.lines.every((l) => !l.includes("SECRET")))
})

test("a run is not retried once it has begun to send, so the channel gets the menu once", async (t) => {
  // workerd reports a scheduled run as retryable unless the handler called
  // noRetry(), and a run whose push failed throws after the channel has its post.
  const { fetch, calls } = fake({ onesignal: 500 })
  t.mock.method(globalThis, "fetch", fetch)
  t.mock.method(console, "log", () => {})
  t.mock.method(console, "error", () => {})
  const sentBefore = []
  const controller = { cron: "15 8 * * *", scheduledTime: MORNING, noRetry: () => sentBefore.push(sent(calls, "api.").length) }
  await assert.rejects(worker.scheduled(controller, { TELEGRAM_BOT_TOKEN: TOKEN, ONESIGNAL_REST_API_KEY: KEY }), /onesignal failed/)
  assert.deepEqual(sentBefore, [0])
  assert.equal(sent(calls, "api.telegram.org").length, 1)
})

test("a run that could not read the day's file has sent nothing and may be retried", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("", { status: 503 }))
  const controller = { cron: "15 8 * * *", scheduledTime: MORNING, noRetry: () => assert.fail("a retry could still send the menu") }
  await assert.rejects(worker.scheduled(controller, { TELEGRAM_BOT_TOKEN: TOKEN }), /HTTP 503/)
})

test("a push OneSignal accepts but sends to no one counts as a failure", async () => {
  // job/push.py treats an empty id the same way: the menu reached nobody.
  const { fetch: base } = fake()
  const fetch = async (url, init) =>
    url.startsWith("https://api.onesignal.com/") ? new Response(JSON.stringify({ id: "", errors: ["All included players are not subscribed"] })) : base(url, init)
  await assert.rejects(
    run({ cron: "15 8 * * *", scheduledTime: MORNING, env: { TELEGRAM_BOT_TOKEN: TOKEN, ONESIGNAL_REST_API_KEY: KEY }, fetch, log: logger() }),
    /onesignal failed/,
  )
})

test("without the bot token the run fails loudly, and the push still goes", async () => {
  const { fetch, calls } = fake()
  const log = logger()
  await assert.rejects(run({ cron: "15 8 * * *", scheduledTime: MORNING, env: { ONESIGNAL_REST_API_KEY: KEY }, fetch, log }), /telegram failed/)
  assert.equal(sent(calls, "api.onesignal.com").length, 1)
  assert.ok(log.lines.some((l) => l.includes("TELEGRAM_BOT_TOKEN is not set")))
})

test("tracing stays off, as a trace records each request's full URL and Telegram's holds the token", () => {
  assert.match(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"), /"traces": \{ "enabled": false \}/)
})
