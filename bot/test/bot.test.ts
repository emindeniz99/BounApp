// The webhook end to end, with fakes for boun.app, Telegram and the Workers
// cache: no network.
import { existsSync, readFileSync } from "node:fs"
import { beforeEach, describe, expect, test } from "vitest"
import { CACHE_SECONDS, handle, parseCommand, sameSecret, type Env, type IO } from "../src/bot.ts"
import { HELP, UNAVAILABLE } from "../src/format.ts"

const TOKEN = "123456:TEST-token-not-real"
const SECRET = "test-webhook-secret"
const ENV: Env = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_WEBHOOK_SECRET: SECRET }
// 2026-12-07 12:00 in Istanbul
const MONDAY_NOON = new Date("2026-12-07T09:00:00Z")

type Sent = { url: string; body: { chat_id: number; text: string; link_preview_options?: unknown } }
let sent: Sent[]
let dataRequests: string[]
let logs: string[]
let cached: Map<string, Response>
let dataStatus: number | null // force boun.app to answer with this status
let telegramReply: { ok: boolean; description?: string }

function io(now = MONDAY_NOON): IO {
  const waits: Promise<unknown>[] = []
  return {
    now: () => now,
    log: (line) => logs.push(line),
    waitUntil: (p) => void waits.push(p),
    cache: {
      match: async (req: Request) => cached.get(req.url)?.clone(),
      put: async (req: Request, res: Response) => void cached.set(req.url, res),
    } as unknown as Cache,
    fetch: async (input, init) => {
      const url = String(input)
      if (url.startsWith("https://api.telegram.org/")) {
        sent.push({ url, body: JSON.parse(String(init?.body)) })
        return Response.json(telegramReply, { status: telegramReply.ok ? 200 : 400 })
      }
      const path = url.replace("https://boun.app/api/v2/", "")
      if (path === url) throw new Error(`unexpected fetch: ${url}`)
      dataRequests.push(path)
      if (dataStatus) return new Response("error", { status: dataStatus })
      const file = new URL(`fixtures/${path}`, import.meta.url)
      return existsSync(file) ? new Response(readFileSync(file)) : new Response("not found", { status: 404 })
    },
  }
}

function update(text: string, chatType = "private") {
  return { update_id: 1, message: { message_id: 5, text, chat: { id: 4242, type: chatType, first_name: "Ayşe" }, from: { id: 4242, first_name: "Ayşe" } } }
}

function post(body: unknown, secret: string | null = SECRET, method = "POST") {
  const headers: Record<string, string> = { "content-type": "application/json" }
  if (secret !== null) headers["X-Telegram-Bot-Api-Secret-Token"] = secret
  return new Request("https://bot.boun.app/", { method, headers, body: method === "POST" ? JSON.stringify(body) : undefined })
}

async function command(text: string, now?: Date, chatType?: string): Promise<string> {
  const res = await handle(post(update(text, chatType)), ENV, io(now))
  expect(res.status).toBe(200)
  expect(sent).toHaveLength(1)
  expect(sent[0]!.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`)
  expect(sent[0]!.body.chat_id).toBe(4242)
  return sent[0]!.body.text
}

beforeEach(() => {
  sent = []
  dataRequests = []
  logs = []
  cached = new Map()
  dataStatus = null
  telegramReply = { ok: true }
})

describe("only Telegram can talk to the bot", () => {
  test("a wrong secret gets 401 and no reply, and reads no data", async () => {
    const res = await handle(post(update("/bugun"), "wrong-secret"), ENV, io())
    expect(res.status).toBe(401)
    expect(sent).toEqual([])
    expect(dataRequests).toEqual([])
  })

  test("a missing secret header gets 401", async () => {
    expect((await handle(post(update("/bugun"), null), ENV, io())).status).toBe(401)
    expect((await handle(post(null, null, "GET"), ENV, io())).status).toBe(401)
    expect(sent).toEqual([])
  })

  test("an unset webhook secret refuses everything instead of accepting an empty header", async () => {
    const res = await handle(post(update("/bugun"), ""), { ...ENV, TELEGRAM_WEBHOOK_SECRET: "" }, io())
    expect(res.status).toBe(500)
    expect(sent).toEqual([])
  })

  test("the comparison checks the whole secret", async () => {
    expect(await sameSecret(SECRET, SECRET)).toBe(true)
    expect(await sameSecret(SECRET.slice(0, -1), SECRET)).toBe(false)
    expect(await sameSecret(`${SECRET}x`, SECRET)).toBe(false)
    expect(await sameSecret("", SECRET)).toBe(false)
  })
})

describe("commands", () => {
  const MONDAY_MENU =
    "7 Aralık Pazartesi\n\n" +
    "ÖĞLE\nSüzme Mercimek Çorba\nEt Haşlama (Alternatif: Ispanak Graten)\nNohutlu Pirinç Pilavı, Domates Soslu Makarna\nProfiterol, Portakallı Gazoz, Mercimekli Kuskus Salatası\n\n" +
    "AKŞAM\nTavuk Suyu Çorba\nIzgara Köfte (Alternatif: Pırasa Yemeği)\nPatlıcanlı Pirinç Pilavı, Zerdeçallı Makarna\nKola, Kırmızı Lahana Salata, Hayrabolu Tatlısı"

  test("/bugun sends today's lunch and dinner as the channel posts them", async () => {
    expect(await command("/bugun")).toBe(MONDAY_MENU)
    expect(dataRequests).toEqual(["days/2026/2026-12-07.json"])
    expect(sent[0]!.body.link_preview_options).toEqual({ is_disabled: true })
  })

  test("/today is the same command, and so are /bugün and /bugun@BotName", async () => {
    for (const text of ["/today", "/bugün", "/bugun@BounAppBot", "/BUGUN extra words"]) {
      sent = []
      expect(await command(text)).toBe(MONDAY_MENU)
    }
  })

  test("/yarin and /tomorrow send the next Istanbul day", async () => {
    expect(await command("/yarin")).toMatch(/^8 Aralık Salı\n\nÖĞLE\n/)
    expect(dataRequests).toEqual(["days/2026/2026-12-08.json"])
    sent = []
    // 00:30 on Tuesday in Istanbul is still Monday in UTC: tomorrow is Wednesday.
    expect(await command("/tomorrow", new Date("2026-12-07T21:30:00Z"))).toBe("9 Aralık Çarşamba: menü yok.")
    expect(dataRequests.at(-1)).toBe("days/2026/2026-12-09.json")
  })

  test("/aksam sends tonight's dinner only", async () => {
    const text = await command("/aksam")
    expect(text).toMatch(/^7 Aralık Pazartesi\n\nAKŞAM\nTavuk Suyu Çorba\n/)
    expect(text).not.toContain("ÖĞLE")
  })

  test("/sinema lists the next seven days of SineBU screenings", async () => {
    const text = await command("/sinema")
    expect(text.split("\n\n")[0]).toBe("SİNEMA")
    expect(text).toContain("7 Aralık Pazartesi\n")
    expect(text).toContain("13 Aralık Pazar\n")
    expect(text).not.toContain("6 Aralık") // yesterday
    expect(text).not.toContain("14 Aralık") // a week from today
    expect(dataRequests).toEqual(["cinema/2026-12.json"])
  })

  test("/sinema at the end of the month reads both months", async () => {
    const text = await command("/sinema", new Date("2026-12-28T09:00:00Z"))
    expect(dataRequests.sort()).toEqual(["cinema/2026-12.json", "cinema/2027-01.json"])
    expect(text).toBe("SİNEMA\nÖnümüzdeki 7 günde SineBU gösterimi yok.") // neither file lists that week
  })

  test("a day without a menu says so", async () => {
    // No file for 2026-12-12 among the fixtures: boun.app answers 404.
    expect(await command("/bugun", new Date("2026-12-12T09:00:00Z"))).toBe("12 Aralık Cumartesi: menü yok.")
  })

  test("unknown commands, /start and /help get the help", async () => {
    for (const text of ["/start", "/help", "/kalori", "/yardim", "/constructor", "/__proto__"]) {
      sent = []
      expect(await command(text)).toBe(HELP)
    }
    expect(dataRequests).toEqual([])
  })

  test("the help lists every command", () => {
    for (const c of ["/bugun", "/yarin", "/aksam", "/sinema", "/help", "/today", "/tomorrow"]) expect(HELP).toContain(c)
  })
})

describe("everything else is ignored with 200", () => {
  test.each([
    ["plain text", update("bugün ne var?")],
    ["a sticker", { update_id: 2, message: { message_id: 6, chat: { id: 4242, type: "private" }, sticker: {} } }],
    ["an edited message", { update_id: 3, edited_message: update("/bugun").message }],
    ["a channel post", { update_id: 4, channel_post: { message_id: 7, text: "/bugun", chat: { id: -100, type: "channel" } } }],
    ["a member update", { update_id: 5, my_chat_member: {} }],
    ["a JSON null", null],
  ])("%s", async (_, body) => {
    const res = await handle(post(body), ENV, io())
    expect(res.status).toBe(200)
    expect(sent).toEqual([])
    expect(dataRequests).toEqual([])
  })

  test("a body that is not JSON", async () => {
    const req = new Request("https://bot.boun.app/", { method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: "{" })
    expect((await handle(req, ENV, io())).status).toBe(200)
    expect(sent).toEqual([])
  })
})

describe("data and failures", () => {
  test("boun.app answers are cached for 10 minutes, 404s too", async () => {
    await command("/bugun")
    sent = []
    await command("/today")
    expect(dataRequests).toEqual(["days/2026/2026-12-07.json"]) // the second came from the cache
    const stored = [...cached.values()][0]!
    expect(stored.headers.get("cache-control")).toBe(`max-age=${CACHE_SECONDS}`)
    expect(CACHE_SECONDS).toBe(600)

    sent = []
    const saturday = new Date("2026-12-12T09:00:00Z")
    await command("/bugun", saturday)
    sent = []
    await command("/bugun", saturday)
    expect(dataRequests.filter((p) => p.endsWith("2026-12-12.json"))).toHaveLength(1)
  })

  test("the cache key is not a boun.app URL, so the site never serves the bot's copies", async () => {
    await command("/bugun")
    expect([...cached.keys()]).toEqual(["https://bot-cache.boun.app/api/v2/days/2026/2026-12-07.json"])
  })

  test("when boun.app fails the user is told, nothing is cached, and Telegram gets 200", async () => {
    dataStatus = 503
    expect(await command("/bugun")).toBe(UNAVAILABLE)
    expect(cached.size).toBe(0)
    expect(logs).toContain("data: days/2026/2026-12-07.json: HTTP 503")
  })

  test("a failed sendMessage is logged with Telegram's description, never the token", async () => {
    telegramReply = { ok: false, description: "Forbidden: bot was blocked by the user" }
    const res = await handle(post(update("/help")), ENV, io())
    expect(res.status).toBe(200) // a retry from Telegram would only fail again
    expect(logs).toContain("sendMessage: Forbidden: bot was blocked by the user")
    expect(logs.join("\n")).not.toContain(TOKEN)
  })

  test("logs hold the command and chat type, not the chat or what was written", async () => {
    await command("/kalori 555 1234 my number", undefined, "group")
    expect(logs).toEqual([JSON.stringify({ command: "help", chat_type: "group" })])
    const all = logs.join("\n")
    for (const secret of ["4242", "Ayşe", "555", "kalori", TOKEN, SECRET]) expect(all).not.toContain(secret)
  })
})

test("parseCommand", () => {
  expect(parseCommand("/Yarın")).toBe("yarin")
  expect(parseCommand("/akşam@BounAppBot")).toBe("aksam")
  expect(parseCommand("/sinema\nsomething")).toBe("sinema")
  expect(parseCommand("bugun")).toBeNull()
  expect(parseCommand("/bugunler")).toBe("bugunler") // a different, unknown command: help
  expect(parseCommand(undefined)).toBeNull()
})

test("the entry module exports the handler only", async () => {
  // workerd treats each named export of wrangler.toml's "main" as an
  // entrypoint and refuses to start on a constant ("Incorrect type for map
  // entry 'API'"), which wrangler's dry run does not catch.
  const entry = await import("../src/index.ts")
  expect(Object.keys(entry)).toEqual(["default"])
  expect(typeof entry.default.fetch).toBe("function")
})
