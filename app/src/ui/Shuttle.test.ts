// Bugün's shuttle card for a student who picked a route. The ring between
// Güney Meydan and Etiler Kapı runs every 5 minutes and so has no departure
// times: the card found no next bus and vanished, as if the choice were lost.
// Rendered to HTML with a stubbed fetch, at a fixed time.
import { createElement } from "react"
import { prerender } from "react-dom/static"
import { afterEach, expect, test, vi } from "vitest"
import type { Shuttle } from "../lib/api"

const text = (tr: string, en: string) => ({ tr, en })
const stops: Shuttle["routes"][number]["stops"] = [{ role: "departure", name: text("Güney Meydan", "South Square") }]
const DATA: Shuttle = {
  source: "https://mekik.bogazici.edu.tr",
  read_on: "2026-12-07",
  routes: [
    // as the university's page writes route 1: two spans, without saying which day each is for
    {
      id: 1, name: text("Güney Meydan Kalkışlı", "South Square Departure"), url: text("https://a", "https://b"), stops, departures: [],
      rings: [
        { start: "08:30", end: "19:00", every_minutes: 5, text: text("08:30 ile 19:00 arası her 5 dakikada bir", "Every 5 minutes between 08:30 and 19:00") },
        { start: "08:30", end: "17:00", every_minutes: 5, text: text("08:30 ile 17:00 arası her 5 dakikada bir", "Every 5 minutes between 08:30 and 17:00") },
      ],
    },
    { id: 3, name: text("Hisar Yönü", "Hisar Direction"), url: text("https://a", "https://b"), stops, departures: [{ time: "12:20" }] },
  ],
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules() // api.ts caches each file for the visit
})

async function render(shuttleRoute: number | null, minute: number, lang: "tr" | "en" = "tr"): Promise<string> {
  vi.resetModules()
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(DATA)))
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ lang, shuttleRoute }), setItem: () => {} })
  vi.doMock("../lib/prefs", async (original) => {
    const prefs = await original<typeof import("../lib/prefs")>()
    return { ...prefs, usePrefs: () => prefs.getPrefs() } // no useSyncExternalStore on the server
  })
  vi.doMock("../lib/useNow", () => ({ useNow: () => ({ date: "2026-12-22", weekday: 2, minute }) }))
  const { NextShuttle } = await import("./Shuttle")
  const { prelude } = await prerender(createElement(NextShuttle))
  return (await new Response(prelude).text()).replace(/<!-- -->/g, "")
}

test("a ring says how often it runs, in the university's words", async () => {
  const html = await render(1, 12 * 60)
  expect(html).toContain("08:30 ile 19:00 arası her 5 dakikada bir")
  expect(html).toContain("08:30 ile 17:00 arası her 5 dakikada bir") // both spans: the page does not say which day each is for
  expect(html).toContain("Güney Meydan")
  expect(await render(1, 12 * 60, "en")).toContain("Every 5 minutes between 08:30 and 19:00")
})

test("a route with times still shows its next bus, and nothing after the last", async () => {
  expect(await render(3, 12 * 60)).toContain("20 dk sonra")
  expect(await render(3, 13 * 60)).toBe("")
})

test("nothing before a route is picked", async () => {
  expect(await render(null, 12 * 60)).toBe("")
})
