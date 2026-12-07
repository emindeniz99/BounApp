// The webhook handler. Telegram POSTs each update with the setWebhook
// secret_token in X-Telegram-Bot-Api-Secret-Token; the bot answers commands
// with sendMessage and ignores every other update.
//
// Logs carry the command and the chat type only: never a token, a chat id,
// a name or the text someone sent.
import {
  addDays,
  cinemaReply,
  HELP,
  istanbulDate,
  menuReply,
  UNAVAILABLE,
  type Cinema,
  type Day,
  type Meal,
} from "./format.ts"

export interface Env {
  TELEGRAM_BOT_TOKEN: string
  TELEGRAM_WEBHOOK_SECRET: string
}

/** What the handler takes from the runtime, so tests can pass fakes. */
export interface IO {
  fetch: typeof fetch
  cache: Cache | null
  waitUntil: (p: Promise<unknown>) => void
  now: () => Date
  log: (line: string) => void
}

export const API = "https://boun.app/api/v2/"
export const CACHE_SECONDS = 600

type Command = "bugun" | "yarin" | "aksam" | "sinema" | "help"
// A Map, so "/constructor" finds nothing rather than Object.prototype's.
const COMMANDS = new Map<string, Command>([
  ["bugun", "bugun"],
  ["today", "bugun"],
  ["yarin", "yarin"],
  ["tomorrow", "yarin"],
  ["aksam", "aksam"],
  ["sinema", "sinema"],
  ["help", "help"],
])

type Update = { message?: { text?: string; chat?: { id?: number | string; type?: string } } }

export async function handle(request: Request, env: Env, io: IO): Promise<Response> {
  if (!env.TELEGRAM_WEBHOOK_SECRET || !env.TELEGRAM_BOT_TOKEN) {
    io.log("not configured: set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET")
    return new Response("not configured", { status: 500 })
  }
  const given = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? ""
  if (!(await sameSecret(given, env.TELEGRAM_WEBHOOK_SECRET))) return new Response("unauthorized", { status: 401 })
  if (request.method !== "POST") return new Response("method not allowed", { status: 405 })

  let update: Update | null
  try {
    update = (await request.json()) as Update | null
  } catch {
    return new Response("ok")
  }
  const chat = update?.message?.chat
  const command = parseCommand(update?.message?.text)
  if (command === null || chat?.id === undefined) return new Response("ok")

  const name = COMMANDS.get(command) ?? "help"
  io.log(JSON.stringify({ command: name, chat_type: chat.type ?? "unknown" }))
  let text: string
  try {
    text = await reply(name, io)
  } catch (e) {
    io.log(`data: ${e instanceof Error ? e.message : "error"}`)
    text = UNAVAILABLE
  }
  await send(env.TELEGRAM_BOT_TOKEN, chat.id, text, io)
  // 200 even when sendMessage failed: Telegram would resend the update and
  // the bot would answer it twice once Telegram is back.
  return new Response("ok")
}

/** The command a message starts with, lowercased and without "@botname"; null for other text.
 * Accepts the Turkish spelling people type by hand: /bugün, /yarın, /akşam. */
export function parseCommand(text: string | undefined): string | null {
  const m = text?.match(/^\/([\p{L}\p{N}_]+)(@\w+)?(\s|$)/u)
  if (!m) return null
  const ascii: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" }
  return m[1]!.toLocaleLowerCase("tr").replace(/[çğıöşü]/g, (c) => ascii[c]!)
}

async function reply(command: Command, io: IO): Promise<string> {
  const today = istanbulDate(io.now())
  const menu = async (date: string, meals: Meal[]) => menuReply(date, await getJson<Day>(dayPath(date), io), meals)
  switch (command) {
    case "bugun":
      return menu(today, ["lunch", "dinner"])
    case "yarin":
      return menu(addDays(today, 1), ["lunch", "dinner"])
    case "aksam":
      return menu(today, ["dinner"])
    case "sinema": {
      const last = addDays(today, 6)
      const months = [...new Set([today.slice(0, 7), last.slice(0, 7)])]
      const files = await Promise.all(months.map((m) => getJson<Cinema>(`cinema/${m}.json`, io)))
      return cinemaReply(files.flatMap((f) => f?.screenings ?? []), today, last)
    }
    case "help":
      return HELP
  }
}

export const dayPath = (date: string) => `days/${date.slice(0, 4)}/${date}.json`

/** A file under /api/v2, or null when it does not exist (a day without a menu).
 * Answers, 404s included, are kept in the Workers cache for CACHE_SECONDS,
 * under a host nobody visits (bot-cache.boun.app has no DNS record), so the
 * copies are never served to the site's visitors. */
export async function getJson<T>(path: string, io: IO): Promise<T | null> {
  const key = new Request(`https://bot-cache.boun.app/api/v2/${path}`)
  let res = (await io.cache?.match(key)) ?? null
  if (!res) {
    const live = await io.fetch(API + path)
    if (!live.ok && live.status !== 404) throw new Error(`${path}: HTTP ${live.status}`)
    res = new Response(await live.text(), {
      status: live.status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": `max-age=${CACHE_SECONDS}` },
    })
    if (io.cache) io.waitUntil(io.cache.put(key, res.clone()))
  }
  return res.status === 404 ? null : ((await res.json()) as T)
}

async function send(token: string, chatId: number | string, text: string, io: IO): Promise<void> {
  try {
    const res = await io.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } }),
    })
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string }
    if (!body.ok) io.log(`sendMessage: ${body.description ?? `HTTP ${res.status}`}`)
  } catch (e) {
    io.log(`sendMessage: could not reach Telegram (${e instanceof Error ? e.name : "error"})`)
  }
}

/** Constant-time comparison: both sides are hashed first, so neither the
 * time nor an early length check tells a caller how much of a guess matched. */
export async function sameSecret(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [a, b] = await Promise.all(
    [given, expected].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))),
  )
  let diff = 0
  for (let i = 0; i < a!.length; i++) diff |= a![i]! ^ b![i]!
  return diff === 0
}
