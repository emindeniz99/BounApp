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

async function render(url: string, today: string, { lang = "tr", files = {} }: { lang?: "tr" | "en"; files?: Record<string, unknown> } = {}): Promise<string> {
  vi.resetModules() // a test may render twice
  const served: Record<string, unknown> = { "days/2026/2026-12-08.json": DAY, "dishes.json": CATALOG, "all.json": ALL, ...files }
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      const doc = served[path.replace("/api/v2/", "")]
      return doc ? Response.json(doc) : new Response("", { status: 404 })
    }),
  )
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ lang }), setItem: () => {} })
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
