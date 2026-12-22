// Kampüs's cafeteria hours table must say what Bugün says. In Ramadan the
// cafeteria opens before dawn and moves dinner to its iftar window, so a
// student reading the table must see the sahur row and the announced evening
// window, with the announcement as their source; outside Ramadan, or when no
// announcement was read, the usual table must stand rather than a guess.
// Rendered to HTML with the job's ramadan.json (lib/fixtures, 2026-12-08)
// behind a stubbed fetch, at fixed dates, never the phone's clock.
import { readFileSync } from "node:fs"
import { createElement } from "react"
import { prerender } from "react-dom/static"
import { afterEach, expect, test, vi } from "vitest"
import type { Day, Ramadan } from "../lib/api"
import type { Clock } from "../lib/dates"

const DOC = readFileSync(new URL("../lib/fixtures/ramadan-2026-12-08.json", import.meta.url), "utf8")
const at = (date: string, h: number, m = 0): Clock => ({ date, weekday: new Date(`${date}T12:00:00Z`).getUTCDay(), minute: h * 60 + m })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules() // api.ts caches each file for the visit
})

// Every day has every menu, unless a test says otherwise.
const MEALS: Day["meals"] = { breakfast: { standard: ["1"] }, lunch: { standard: ["1"] }, dinner: { standard: ["1"] } }

type Rendered = { html: string; rows: string[][]; fetched: string[] }

async function render(now: Clock, { lang = "tr", campus = "kuzey", ramadan = DOC, meals = MEALS }: { lang?: "tr" | "en"; campus?: string; ramadan?: string | null; meals?: Day["meals"] } = {}): Promise<Rendered> {
  vi.resetModules() // a test may render twice
  const fetched: string[] = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.startsWith("/api/v2/days/")) return Response.json({ meals })
      fetched.push(url)
      return url === "/api/v2/ramadan.json" && ramadan !== null ? new Response(ramadan) : new Response("", { status: 404 })
    }),
  )
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ lang, campus }), setItem: () => {} })
  vi.doMock("../lib/prefs", async (original) => {
    const prefs = await original<typeof import("../lib/prefs")>()
    return { ...prefs, usePrefs: () => prefs.getPrefs() } // no useSyncExternalStore on the server
  })
  vi.doMock("../lib/useNow", () => ({ useNow: () => now }))
  const { Hours } = await import("./Campus")
  const { prelude } = await prerender(createElement(Hours))
  const html = (await new Response(prelude).text()).replace(/<!-- -->/g, "")
  // Each table row as its cells' text: the meal, then the weekday and the weekend windows.
  const text = (cell: string) => cell.replace(/<[^>]+>/g, "")
  const rows = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((r) => [...r[1]!.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map((c) => text(c[1]!)))
  return { html, rows, fetched }
}

const USUAL_KUZEY = [
  ["Öğün", "Hafta içiBugün", "Hafta sonu"],
  ["Kahvaltı", "07:30–09:30", "08:30–10:00"],
  ["Öğle", "11:30–14:30", "12:00–13:45"],
  ["Akşam", "17:00–19:15", "17:30–19:30"],
]

test("2026-03-05, a Ramadan Thursday: sahur and the announced iftar window, from the announcement", async () => {
  const { html, rows } = await render(at("2026-03-05", 17, 30))
  expect(rows).toEqual([
    ["Öğün", "Hafta içiBugün", "Hafta sonu"],
    ["Sahur", "04:30–06:30", "04:30–06:30"],
    ["Kahvaltı", "07:30–09:30", "08:30–10:00"],
    ["Öğle", "11:30–14:30", "12:00–13:45"], // the announcement gives no lunch window
    ["İftar ve akşam", "16:45–19:45", "16:45–19:45"],
  ])
  expect(html).toContain("Şimdi: İftar ve akşam, 19:45&#x27;te kapanıyor")
  expect(html).toContain('href="https://yemekhane.bogazici.edu.tr/tr/announcements/ramazan-ayi-yemekhane-ve-kiosk-bufe-hizmet-sa/6734"')
  expect(html).toContain("Ramazan saatleri: 17 Şubat 2026 tarihli duyuru")
})

test("at 16:50 the status follows the announcement: the usual hours would still call dinner next", async () => {
  expect((await render(at("2026-03-05", 16, 50))).html).toContain("Şimdi: İftar ve akşam, 19:45&#x27;te kapanıyor")
  expect((await render(at("2026-03-26", 16, 50))).html).toContain("Sonra: Akşam, 17:00&#x27;de başlıyor")
})

test("in English the rows read Suhoor and Iftar and dinner", async () => {
  const { html, rows } = await render(at("2026-03-05", 4, 45), { lang: "en" })
  expect(rows.map((r) => r[0])).toEqual(["Meal", "Suhoor", "Breakfast", "Lunch", "Iftar and dinner"])
  expect(html).toContain("Now: Suhoor, closes at 06:30")
  expect(html).toContain("Ramadan hours: Announcement of 17 February 2026, in Turkish")
})

test("2026-03-25, after Ramadan: the usual table, and ramadan.json is never fetched", async () => {
  const { html, rows, fetched } = await render(at("2026-03-25", 17, 30))
  expect(rows).toEqual(USUAL_KUZEY)
  expect(html).toContain("Şimdi: Akşam, 19:15&#x27;te kapanıyor")
  expect(html).not.toContain("tarihli duyuru")
  expect(fetched).toEqual([])
})

test("a Ramadan without an announcement (2027 until one is published) keeps the usual hours", async () => {
  const { html, rows, fetched } = await render(at("2027-02-10", 17, 30))
  expect(fetched).toEqual(["/api/v2/ramadan.json"])
  expect(rows).toEqual(USUAL_KUZEY)
  expect(html).not.toContain("tarihli duyuru")
  // and says so: a student who knows the hours move in Ramadan must not take the table for this year's
  expect(html).toContain("Ramazan saatleri henüz duyurulmadı; olağan saatler gösteriliyor")
  expect((await render(at("2027-02-10", 17, 30), { lang: "en" })).html).toContain("Ramadan hours are not announced yet; showing the usual hours")
})

test("the note is only for a Ramadan without an announcement", async () => {
  expect((await render(at("2026-03-05", 17, 30))).html).not.toContain("henüz duyurulmadı") // announced
  expect((await render(at("2027-02-05", 17, 30))).html).not.toContain("henüz duyurulmadı") // three days before
  expect((await render(at("2027-02-07", 17, 30))).html).toContain("henüz duyurulmadı") // the eve: tonight's sahur is the question
})

test("no ramadan.json yet (404) keeps the usual hours", async () => {
  const { html, rows } = await render(at("2026-03-05", 17, 30), { ramadan: null })
  expect(rows).toEqual(USUAL_KUZEY)
  expect(html).not.toContain("henüz duyurulmadı") // without the file nobody knows
})

test("an announcement the job could not read: its link and a note, the usual hours kept", async () => {
  const doc: Ramadan = JSON.parse(DOC)
  const { hours: _, ...unread } = { ...doc.announcements[0]!, problem: "a line of no known shape" }
  const { html, rows } = await render(at("2026-03-05", 17, 30), { ramadan: JSON.stringify({ ...doc, announcements: [unread] }) })
  expect(rows).toEqual(USUAL_KUZEY)
  expect(html).toContain("Ramazan saatleri duyuruda; okunamadığı için olağan saatler gösteriliyor.")
  expect(html).toContain("Ramazan saatleri: 17 Şubat 2026 tarihli duyuru")
})

test("Hisar serves lunch only, so the announcement that names no campus leaves its table alone", async () => {
  const { html, rows } = await render(at("2026-03-05", 12, 0), { campus: "hisar" })
  expect(rows.map((r) => r[0])).toEqual(["Öğün", "Kahvaltı", "Öğle", "Akşam"])
  expect(rows[2]).toEqual(["Öğle", "11:30–14:30", "Servis yok"])
  expect(html).not.toContain("tarihli duyuru")
})

test("the evening before the first fast: once dinner is over the table turns to tomorrow's sahur", async () => {
  const during = await render(at("2026-02-18", 18, 0))
  expect(during.rows).toEqual(USUAL_KUZEY) // dinner is still the usual one tonight
  const after = await render(at("2026-02-18", 20, 0))
  expect(after.rows[0]).toEqual(["Öğün", "Hafta içiYarın", "Hafta sonu"])
  expect(after.rows[1]).toEqual(["Sahur", "04:30–06:30", "04:30–06:30"])
  expect(after.html).toContain("Bugünkü servis bitti")
  expect(after.html).toContain("Ramazan saatleri: 17 Şubat 2026 tarihli duyuru")
})

test("the evening is when the day's last service closes: the table turns at dinner's end, not before", async () => {
  // Bugün turns to tomorrow by the same rule; a fixed clock hour would show
  // tomorrow's hours while tonight's dinner is still being served.
  const last = await render(at("2026-02-18", 19, 14))
  expect(last.rows[0]).toEqual(["Öğün", "Hafta içiBugün", "Hafta sonu"])
  expect(last.rows.map((r) => r[0])).not.toContain("Sahur")
  const closed = await render(at("2026-02-18", 19, 15))
  expect(closed.rows[0]).toEqual(["Öğün", "Hafta içiYarın", "Hafta sonu"])
  expect(closed.rows[1]).toEqual(["Sahur", "04:30–06:30", "04:30–06:30"])
})

test("two days before the first fast the evening keeps today's usual table: only the eve looks ahead", async () => {
  // The next service then is the usual breakfast, so a sahur row would send a student out before dawn for nothing.
  const { html, rows, fetched } = await render(at("2026-02-17", 20, 0))
  expect(rows).toEqual(USUAL_KUZEY)
  expect(html).not.toContain("Yarın")
  expect(html).not.toContain("Ramazan saatleri")
  expect(fetched).toEqual([])
})

test("a meal without a menu: the status line does not call it served, as on Bugün", async () => {
  const { html, rows } = await render(at("2026-08-18", 17, 30), { meals: { lunch: { standard: ["1"] } } })
  expect(html).toContain("Akşam menüsü yayımlanmadı")
  expect(html).not.toContain("Şimdi")
  expect(rows).toEqual(USUAL_KUZEY) // the usual hours are still the usual hours
})
