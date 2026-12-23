// What Menü says when there is nothing to list, or the address asks for a day
// that does not exist. Rendered to HTML with the menus of 2026-12-08
// (lib/fixtures) behind a stubbed fetch, at fixed dates, never the phone's clock.
import { readFileSync } from "node:fs"
import { createElement } from "react"
import { prerender } from "react-dom/static"
import { afterEach, describe, expect, test, vi } from "vitest"
import type { All, Catalog, Day } from "../lib/api"
import type { Clock } from "../lib/dates"

const DAY: Day = JSON.parse(readFileSync(new URL("../lib/fixtures/2026-12-08.json", import.meta.url), "utf8"))
const dishes = Object.fromEntries(Object.entries(DAY.dishes).map(([id, d]) => [id, { ...d, last_served: "2026-12-31" }]))
const CATALOG: Catalog = { dishes }
const ALL: All = { dishes, days: { "2026-12-08": DAY.meals }, screenings: [] }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules() // api.ts caches each file for the visit
})

async function render(url: string, today: string, { lang = "tr", files = {}, favorites = [] }: { lang?: "tr" | "en"; files?: Record<string, unknown>; favorites?: string[] } = {}): Promise<string> {
  vi.resetModules() // a test may render twice
  const served: Record<string, unknown> = { "days/2026/2026-12-08.json": DAY, "dishes.json": CATALOG, "all.json": ALL, ...files }
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      const doc = served[path.replace("/api/v2/", "")]
      return doc ? Response.json(doc) : new Response("", { status: 404 })
    }),
  )
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ lang, favorites }), setItem: () => {} })
  vi.doMock("../lib/prefs", async (original) => {
    const prefs = await original<typeof import("../lib/prefs")>()
    return { ...prefs, usePrefs: () => prefs.getPrefs() } // no useSyncExternalStore on the server
  })
  vi.doMock("../lib/tray", async (original) => ({ ...(await original<typeof import("../lib/tray")>()), useTray: () => [] }))
  const now: Clock = { date: today, weekday: new Date(`${today}T12:00:00Z`).getUTCDay(), minute: 12 * 60 }
  vi.doMock("../lib/useNow", () => ({ useNow: () => now }))
  const { MemoryRouter } = await import("react-router")
  const { Menu } = await import("./Menu")
  const { prelude } = await prerender(createElement(MemoryRouter, { initialEntries: [url] }, createElement(Menu)))
  return (await new Response(prelude).text()).replace(/<!-- -->/g, "")
}

describe("a day without a menu", () => {
  test("after the last published day: not published yet, in either language", async () => {
    const html = await render("/menu/?date=2027-01-05", "2026-12-31")
    expect(html).toContain("Henüz yayımlanmadı")
    expect(html).not.toContain("Bu gün için menü yok")
    expect(await render("/menu/?date=2027-01-05", "2026-12-31", { lang: "en" })).toContain("Not published yet")
  })
  test("a past day has none, and none is promised", async () => {
    const html = await render("/menu/?date=2026-08-22", "2026-12-22")
    expect(html).toContain("Bu gün için menü yok")
    expect(html).not.toContain("Henüz yayımlanmadı")
  })
})

describe("the day's dishes by the names the app shows", () => {
  const [id, dish] = Object.entries(DAY.dishes).find(([, d]) => d.category === "soup")!
  const named = { dishes: { [id]: { ...dish, display_name: "Adı Düzeltilmiş Çorba" } } }

  // On a slow phone the whole catalog is what the menu used to wait for.
  test("from the day's own file, without the whole catalog", async () => {
    expect(await render("/menu/", "2026-12-08", { files: { "dishes/2026/2026-12-08.json": named } })).toContain("Adı Düzeltilmiş Çorba")
    expect(fetch).not.toHaveBeenCalledWith("/api/v2/dishes.json")
  })
  // A deploy can miss that file (pages.yml), and a phone offline may hold only the catalog.
  test("from the whole catalog when the day has no such file", async () => {
    expect(await render("/menu/", "2026-12-08", { files: { "dishes.json": named } })).toContain("Adı Düzeltilmiş Çorba")
  })
})

describe("a date in the address that does not exist opens today", () => {
  test.each(["2026-13-01", "2026-02-30", "2026-00-10", "yarın"])("%s", async (date) => {
    const html = await render(`/menu/?date=${encodeURIComponent(date)}`, "2026-12-08")
    expect(html).toContain("8 Aralık Salı</h2>")
    expect(html).toContain('value="2026-12-08"') // the date picker
    expect(html).not.toContain("Invalid Date")
  })
  test("a leap day does exist", async () => {
    expect(await render("/menu/?date=2024-02-29", "2026-12-08")).toContain("29 Şubat 2024</h2>")
  })
})

describe("the most served dishes", () => {
  const pressed = (html: string) => [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])

  test("before the year's first menu the list opens on every year, not on an empty one", async () => {
    const html = await render("/menu/?view=dishes", "2027-01-01")
    expect(pressed(html)).toContain("2019'dan beri".replace("'", "&#x27;"))
    expect(html).toMatch(/<ol[^>]*><li/)
  })
  test("once the year has a menu, on this year", async () => {
    const html = await render("/menu/?view=dishes", "2026-12-08")
    expect(pressed(html)).toContain("Bu yıl")
    expect(html).toMatch(/<ol[^>]*><li/)
  })
  test("a category with nothing yet this year says so instead of an empty card", async () => {
    // one soup on 1 January, and the list opens on main courses
    const soup = Object.entries(dishes).find(([, d]) => d.category === "soup")![0]
    const html = await render("/menu/?view=dishes", "2027-01-01", { files: { "all.json": { ...ALL, days: { ...ALL.days, "2027-01-01": { lunch: { standard: [soup] } } } } } })
    expect(pressed(html)).toContain("Bu yıl")
    expect(html).toContain("Bu yıl henüz çıkan yok")
    expect(html).not.toMatch(/<ol/)
  })
})

test("every group of toggles in the dish view has a name: without one a screen reader only says \"group\"", async () => {
  const names = (html: string) => [...html.matchAll(/<div[^>]*role="group"[^>]*>/g)].map((m) => /aria-label="([^"]*)"/.exec(m[0])?.[1])
  expect(names(await render("/menu/?view=dishes", "2026-12-08"))).toEqual(["Görünüm", "Dönem", "Yemek türü"])
  expect(names(await render("/menu/?view=dishes", "2026-12-08", { lang: "en" }))).toEqual(["View", "Period", "Kind of dish"])
})

describe("a favorite in the day strip", () => {
  // The favorites exist so a student sees when a dish comes back; the strip showed 14 days and said nothing.
  /** The strip's day whose button is named `label`. */
  const dayButton = (html: string, label: string) => new RegExp(`<button[^>]*aria-label="[^"]*${label}"[^>]*>.*?</button>`).exec(html)![0]
  // "Zy.Dolma" is on 8 December's lunch only; the favorite is kept under another spelling of it.
  const files = { "all.json": { ...ALL, days: { ...ALL.days, "2026-12-09": { lunch: { standard: [] } } } } }

  test("marks the day it is served, and tells a screen reader after the date", async () => {
    const html = await render("/menu/", "2026-12-07", { favorites: ["zy. dolma"], files })
    const marked = dayButton(html, "8 Aralık Salı")
    expect(marked).toMatch(/<svg[^>]*id="favorite-2026-12-08"[^>]*aria-label="Menüde favoriniz var"/)
    expect(marked).toContain('aria-describedby="favorite-2026-12-08"')
    expect(html.match(/Menüde favoriniz var/g)).toHaveLength(1)
    expect(await render("/menu/", "2026-12-07", { favorites: ["zy. dolma"], files, lang: "en" })).toContain("A favorite is on the menu")
  })
  test("without favorites no day is marked and the strip does not ask for all.json", async () => {
    const html = await render("/menu/", "2026-12-07", { files })
    expect(html).not.toContain("Menüde favoriniz var")
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).not.toContain("/api/v2/all.json") // 7 December has no file here, so nothing else does
  })
})
