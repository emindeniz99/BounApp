// Sends boun.app's daily menu to the Telegram channel and as a OneSignal web
// push, at 11:15 (lunch and dinner) and 16:45 (dinner) Istanbul time. The
// words come ready from https://boun.app/notify/YYYY-MM-DD.json, which the
// site deploy makes with job/notify.py; this Worker only sends them. README.md
// says why it exists and how it is deployed.

const SITE = "https://boun.app"
const CHAT = "@BounApp"

// wrangler.jsonc's crons, in UTC: Istanbul is UTC+3 all year.
export const SLOTS = {
  "15 8 * * *": "lunch,dinner", // 11:15 Istanbul
  "45 13 * * *": "dinner", // 16:45 Istanbul
}

/** The slot a cron sends; throws for a cron this Worker does not know. */
export function slotOf(cron) {
  const slot = SLOTS[cron]
  if (!slot) throw new Error(`unknown cron ${JSON.stringify(cron)}`)
  return slot
}

/** The Istanbul date (YYYY-MM-DD) at a time in milliseconds. */
export function istanbulDate(ms) {
  return new Date(ms + 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** A file of the site's notify/ folder, or null when it is not there. */
async function siteFile(name, fetch) {
  const res = await fetch(`${SITE}/notify/${name}.json`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`notify/${name}.json: HTTP ${res.status}`)
  return res.json()
}

/** Why a day has no file, from index.json; throws when it should have one, as the deploy can fail to make them. */
async function whyNoFile(date, fetch) {
  const index = await siteFile("index", fetch)
  if (!index) throw new Error("notify/index.json is missing: the last deploy made no notify files")
  if (date > index.last) return `no menu published after ${index.last}`
  if (date < index.first || index.no_menu.includes(date)) return "no menu that day"
  throw new Error(`notify/${date}.json is missing, and notify/index.json lists no day without a menu there`)
}

async function sendTelegram(token, text, fetch) {
  let res
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: CHAT, text, disable_web_page_preview: true }),
    })
  } catch (e) {
    // The error may quote the URL, and the URL holds the token.
    throw new Error(`could not reach Telegram (${e?.name ?? "error"})`)
  }
  const reply = await res.json().catch(() => ({}))
  if (!res.ok || !reply.ok) throw new Error(`HTTP ${res.status}: ${reply.description ?? "no description"}`)
  return `message ${reply.result?.message_id}`
}

async function sendPush(key, body, fetch) {
  const res = await fetch("https://api.onesignal.com/notifications?c=push", {
    method: "POST",
    headers: { Authorization: `Key ${key}`, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  })
  const reply = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(reply.errors ?? "no errors given")}`)
  // HTTP 200 with no id: valid, but no subscriber got it (job/push.py's send).
  if (!reply.id) throw new Error(`not sent: ${JSON.stringify(reply.errors ?? "no subscriber matched")}`)
  return `notification ${reply.id}`
}

/**
 * Send one cron's slot. Telegram and OneSignal are tried apart; throws after both when either failed.
 * noRetry is called before anything is sent: Telegram has no idempotency key, so a run that Cloudflare
 * repeats because the push failed would post the menu to the channel a second time.
 */
export async function run({ cron, scheduledTime, env, noRetry = () => {}, fetch = globalThis.fetch, log = console }) {
  const slot = slotOf(cron)
  const date = istanbulDate(scheduledTime)
  const day = await siteFile(date, fetch)
  const entry = day?.slots?.[slot]
  if (!entry) {
    log.log(`${date} ${slot}: ${day ? "no menu for these meals" : await whyNoFile(date, fetch)}, sending nothing`)
    return
  }

  const secrets = [env.TELEGRAM_BOT_TOKEN, env.ONESIGNAL_REST_API_KEY].filter(Boolean)
  const hide = (text) => secrets.reduce((t, s) => t.split(s).join("***"), String(text))
  const jobs = {
    telegram: env.TELEGRAM_BOT_TOKEN
      ? () => sendTelegram(env.TELEGRAM_BOT_TOKEN, entry.telegram, fetch)
      : () => Promise.reject(new Error("TELEGRAM_BOT_TOKEN is not set")),
  }
  // The push waits for its key until the old AWS Lambda is off, so nothing sends twice.
  if (env.ONESIGNAL_REST_API_KEY && entry.onesignal) {
    jobs.onesignal = () => sendPush(env.ONESIGNAL_REST_API_KEY, entry.onesignal, fetch)
  }

  noRetry()
  const failed = []
  await Promise.all(
    Object.entries(jobs).map(async ([name, send]) => {
      try {
        log.log(`${date} ${slot} ${name}: ${hide(await send())}`)
      } catch (e) {
        failed.push(name)
        log.error(`${date} ${slot} ${name} failed: ${hide(e?.message ?? e)}`)
      }
    }),
  )
  if (failed.length) throw new Error(`${date} ${slot}: ${failed.sort().join(" and ")} failed`)
}

export default {
  async scheduled(controller, env) {
    await run({ cron: controller.cron, scheduledTime: controller.scheduledTime, env, noRetry: () => controller.noRetry() })
  },
}
