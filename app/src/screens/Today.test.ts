// The card at the top of Bugün is what a student acts on: "Şimdi, Akşam, 1 sa
// 45 dk kaldı" sends them to the cafeteria. On 18 August 2026 it said so while
// no dinner was on the menu, from the fixed hours alone. It may count down
// only to a meal that has a menu, and must not call the cafeteria closed
// either: a missing menu does not prove that. Rendered to HTML with a stubbed
// fetch, at fixed dates, never the phone's clock.
import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { prerender } from "react-dom/static"
import { afterEach, describe, expect, test, vi } from "vitest"
import type { Clock } from "../lib/dates"
import type { Meal } from "../lib/hours"

const at = (date: string, h: number, m = 0): Clock => ({ date, weekday: new Date(`${date}T12:00:00Z`).getUTCDay(), minute: h * 60 + m })
const dishes = { "1": { name: "Alaca Çorba", category: "soup", last_served: "2026-12-31" } }
const menu = (...meals: Meal[]) => ({ meals: Object.fromEntries(meals.map((m) => [m, { standard: ["1"] }])), dishes })
const RAMADAN = JSON.parse(readFileSync(new URL("../lib/fixtures/ramadan-2026-12-08.json", import.meta.url), "utf8"))
const ALL_DAY = menu("breakfast", "lunch", "dinner")

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules() // api.ts caches each file for the visit
})

/** The clock and the stored choices, and the stores React cannot subscribe to on the server. */
function stubPhone(now: Clock, chosen: object = {}) {
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(chosen), setItem: () => {} })
  vi.doMock("../lib/prefs", async (original) => {
    const prefs = await original<typeof import("../lib/prefs")>()
    return { ...prefs, usePrefs: () => prefs.getPrefs() } // no useSyncExternalStore on the server
  })
  vi.doMock("../lib/tray", async (original) => ({ ...(await original<typeof import("../lib/tray")>()), useTray: () => [] }))
  vi.doMock("../lib/useNow", () => ({ useNow: () => now }))
}

type Options = { lang?: "tr" | "en"; prefs?: object; files?: Record<string, unknown> }

/** The text of the hero, and the meals listed under it. days: the day files there are, or no connection. */
async function render(now: Clock, days: Record<string, unknown> | "offline", { lang = "tr", prefs: chosen = {}, files = {} }: Options = {}) {
  vi.resetModules() // a test may render twice
  const served: Record<string, unknown> = { "dishes.json": { dishes }, "all.json": { dishes, days: {}, screenings: [] }, ...files }
  for (const [date, doc] of Object.entries(days)) served[`days/${date.slice(0, 4)}/${date}.json`] = { date, ...(doc as object) }
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (days === "offline") throw new TypeError("Failed to fetch")
      const doc = served[path.replace("/api/v2/", "")]
      return doc ? Response.json(doc) : new Response("", { status: 404 })
    }),
  )
  stubPhone(now, { lang, ...chosen })
  const { MemoryRouter } = await import("react-router")
  const { Today } = await import("./Today")
  const { prelude } = await prerender(createElement(MemoryRouter, null, createElement(Today)))
  const html = (await new Response(prelude).text()).replace(/<!-- -->/g, "").replaceAll("&#x27;", "'")
  const lines = (part: string) => part.replace(/<[^>]+>/g, "\n").split("\n").filter(Boolean)
  return {
    html,
    hero: lines(/<section.*?<\/section>/.exec(html)![0]),
    // each meal's heading button: closed ones carry their hours and what the fold says
    meals: [...html.matchAll(/<h2[^>]*><button[^>]*aria-expanded="(true|false)"[^>]*>(.*?)<\/button><\/h2>/g)].map((m) => [m[1] === "true" ? "open" : "closed", ...lines(m[2]!)].join(" | ")),
  }
}

describe("a meal without a menu", () => {
  test("dinner time, only lunch published: the card says so and names the next menu", async () => {
    const { hero, meals } = await render(at("2026-08-18", 17, 30), { "2026-08-18": menu("lunch"), "2026-08-19": menu("lunch") })
    expect(hero).toEqual(["Akşam menüsü yayımlanmadı", "Olağan saatler: akşam 17:00–19:15", "Sıradaki menü: yarın öğle, 11:30"])
    expect(meals).toEqual(["closed | Yarın · Kahvaltı | 07:30–09:30 | Bu gün için menü yok", "open | Yarın · Öğle", "closed | Yarın · Akşam | 17:00–19:15 | Bu gün için menü yok"])
  })
  test("in English too, and never as closed: the calendar's holidays mostly had a menu", async () => {
    const { hero, html } = await render(at("2026-08-18", 17, 30), { "2026-08-18": menu("lunch"), "2026-08-19": menu("lunch") }, { lang: "en" })
    expect(hero).toEqual(["No dinner menu published", "Usual hours: dinner 17:00–19:15", "Next menu: lunch tomorrow, 11:30"])
    expect(html).not.toMatch(/closed|Now/)
  })
  test("breakfast comes from its own feed: without it the card points to today's lunch", async () => {
    const { hero, meals } = await render(at("2026-12-22", 8), { "2026-12-22": menu("lunch", "dinner") })
    expect(hero).toEqual(["Kahvaltı menüsü yayımlanmadı", "Olağan saatler: kahvaltı 07:30–09:30", "Sıradaki menü: öğle, 11:30"])
    expect(meals[1]).toBe("open | Sonra · Öğle")
  })
  test("before it starts, no countdown to it either", async () => {
    const { hero } = await render(at("2026-08-18", 15), { "2026-08-18": menu("lunch"), "2026-08-19": menu("lunch") })
    expect(hero[0]).toBe("Akşam menüsü yayımlanmadı")
  })
  test("tomorrow without a menu too: today's list stays, and no meal is promised", async () => {
    const { hero, meals } = await render(at("2026-08-21", 17, 30), { "2026-08-21": menu("lunch") })
    expect(hero).toEqual(["Akşam menüsü yayımlanmadı", "Olağan saatler: akşam 17:00–19:15", "Yarın için menü yok"])
    expect(meals[1]).toBe("closed | Öğle | 11:30–14:30 | Alaca Çorba")
  })
})

describe("a day without a menu", () => {
  test("a weekend the menus pass over: no menu for today, and the list turns to tomorrow's", async () => {
    const { hero, meals } = await render(at("2026-08-23", 12, 30), { "2026-08-24": menu("lunch") })
    expect(hero).toEqual(["Bugün için menü yok", "Sıradaki menü: yarın öğle, 11:30"])
    expect(meals[1]).toBe("open | Yarın · Öğle")
  })
  test("1 January 2027 before January's menus are out: not published yet, and no lunch being served", async () => {
    const { hero, meals } = await render(at("2027-01-01", 12, 30), {})
    expect(hero).toEqual(["Bugünün menüsü henüz yayımlanmadı", "Olağan saatler: öğle 11:30–14:30"])
    expect(meals).toEqual([])
  })
})

describe("after the last meal", () => {
  test("31 December: tomorrow's first meal is not below when tomorrow's menu is not out", async () => {
    const { hero, meals } = await render(at("2026-12-31", 21, 30), { "2026-12-31": ALL_DAY })
    expect(hero).toEqual(["Bugünkü servis bitti", "Yarının menüsü henüz yayımlanmadı"])
    expect(meals).toEqual([])
  })
  test("tomorrow with every menu: as before", async () => {
    const { hero, meals } = await render(at("2026-12-22", 21, 30), { "2026-12-22": ALL_DAY, "2026-12-23": ALL_DAY })
    expect(hero).toEqual(["Bugünkü servis bitti", "Yarının ilk öğünü aşağıda."])
    expect(meals[0]).toBe("open | Yarın · Kahvaltı")
  })
  test("tomorrow starts with lunch: named, since breakfast is the day's first meal", async () => {
    const { hero } = await render(at("2026-08-18", 20), { "2026-08-18": menu("lunch"), "2026-08-19": menu("lunch") })
    expect(hero).toEqual(["Bugünkü servis bitti", "Sıradaki menü: yarın öğle, 11:30"])
  })
  test("Hisar on a Friday serves nothing tomorrow, so nothing is promised below", async () => {
    const { hero, meals } = await render(at("2026-12-25", 15), { "2026-12-25": ALL_DAY, "2026-12-26": ALL_DAY }, { prefs: { campus: "hisar" } })
    expect(hero).toEqual(["Bugünkü servis bitti"])
    expect(meals).toEqual([])
  })
  test("Hisar on a Saturday serves nothing today or tomorrow, so nothing is below", async () => {
    const { hero, meals } = await render(at("2026-12-26", 12), { "2026-12-26": ALL_DAY, "2026-12-27": ALL_DAY }, { prefs: { campus: "hisar" } })
    expect(hero).toEqual(["Bu kampüste bugün servis yok"])
    expect(meals).toEqual([])
  })
})

test("offline nobody knows the menu, so the usual hours stand", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {}) // the list's failed read, which Load shows as its note
  const { hero } = await render(at("2026-08-18", 17, 30), "offline")
  expect(hero.slice(0, 3)).toEqual(["Şimdi", "17:00–19:15", "Akşam"])
  errors.mockRestore()
})

test("a meal with a menu counts down as ever", async () => {
  const { hero, meals } = await render(at("2026-12-22", 17, 30), { "2026-12-22": ALL_DAY })
  expect(hero).toEqual(["Şimdi", "17:00–19:15", "Akşam", "1 sa 45 dk kaldı", "19:15'te kapanıyor"])
  expect(meals[2]).toBe("open | Şimdi · Akşam")
})

test("in a Ramadan whose hours are not announced, the usual ones come with a note", async () => {
  const note = "Ramazan saatleri henüz duyurulmadı; olağan saatler gösteriliyor"
  const files = { "ramadan.json": RAMADAN }
  const { html, hero } = await render(at("2027-02-10", 12, 30), { "2027-02-10": ALL_DAY }, { files })
  expect(hero[2]).toBe("Öğle")
  expect(html).toContain(note)
  expect((await render(at("2026-03-05", 12, 30), { "2026-03-05": ALL_DAY }, { files })).html).not.toContain(note) // announced
})

test("during sahur the card counts down though sahur has no menu, even on a day without a file", async () => {
  const { hero } = await render(at("2026-03-05", 5), {}, { files: { "ramadan.json": RAMADAN } })
  expect(hero.slice(0, 3)).toEqual(["Şimdi", "04:30–06:30", "Sahur"])
})

test("a day's file read again in an open tab does not flash the usual hours", async () => {
  // lib/api.ts hands the new answer over settled, so the screen can draw it at once. A promise made from
  // it suspended the hero, which said "Şimdi, Akşam" for a moment every few minutes on a day without dinner.
  vi.resetModules()
  stubPhone(at("2026-08-18", 17, 30))
  vi.doMock("../lib/api", async (original) => {
    const api = await original<typeof import("../lib/api")>()
    return { ...api, day: (date: string) => api.settled({ date, ...menu("lunch") }), catalog: () => api.settled({ dishes: {} }) }
  })
  const { MemoryRouter } = await import("react-router")
  const { Today } = await import("./Today")
  // renderToString does not wait: a part that suspends stays its fallback
  const html = renderToString(createElement(MemoryRouter, null, createElement(Today)))
  vi.doUnmock("../lib/api")
  expect(html).toContain("Akşam menüsü yayımlanmadı")
  expect(html).not.toContain("kaldı")
})

// Most holidays since 2019 had a menu, so the hours stay; but Hisar closed on 23 April 2025 and the others changed.
describe("an official holiday", () => {
  const event = (title: string, start: string, end = start, more: object = {}) => ({ title, start, end, category: "İdari", url: "https://akademiktakvim.bogazici.edu.tr/", ...more })
  const on = (now: Clock, events: object[], options: Options = {}) =>
    render(now, { "2026-12-31": ALL_DAY, "2027-01-01": ALL_DAY, "2027-01-04": ALL_DAY }, { ...options, files: { "academic/2026-2027.json": { events } } }).then((r) => r.html)
  const NOTE = "saatler kampüse göre değişebilir"
  const NEW_YEAR = event("Yılbaşı (Tatil)", "2027-01-01")

  test("says that the hours may differ, with the way to the announcements, and still counts down", async () => {
    const html = await on(at("2027-01-01", 12), [NEW_YEAR])
    expect(html).toContain(`Resmî tatil: ${NOTE}`)
    expect(html).toContain('href="https://yemekhane.bogazici.edu.tr/tr/site/announcements"')
    expect(html).toContain("kaldı")
    expect(await on(at("2027-01-01", 12), [NEW_YEAR], { lang: "en" })).toContain("Public holiday: hours may differ by campus")
  })

  test("is announced the evening before, once tomorrow's meals are listed", async () => {
    expect(await on(at("2026-12-31", 12), [NEW_YEAR])).not.toContain(NOTE)
    expect(await on(at("2026-12-31", 21), [NEW_YEAR])).toContain(`Yarın resmî tatil: ${NOTE}`)
  })

  test("counts as written in the calendar: half days and whole feasts, not the breaks of the terms", async () => {
    const day = at("2027-01-04", 12)
    for (const title of ["Saat 13:00'den sonra tatil", "Arife (Saat 13:00' dan sonra tatil)", "Zafer Bayramı", "Emek ve Dayanışma Günü(Tatil)"]) expect(await on(day, [event(title, "2027-01-04")]), title).toContain(NOTE)
    expect(await on(day, [event("Kurban Bayramı (Tatil)", "2027-01-02", "2027-01-05")])).toContain(NOTE)
    for (const title of ["YADYOK Hazırlık Okulu Kış Tatili", "Bahar Tatili", "Final Sınavları"]) expect(await on(day, [event(title, "2027-01-04")]), title).not.toContain(NOTE)
    expect(await on(day, [event("Yılbaşı (Tatil)", "2027-01-04", "2027-01-04", { gone_since: "2026-12-20" })])).not.toContain(NOTE)
  })
})
