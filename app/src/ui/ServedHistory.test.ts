// The dish sheet repeats its yearly bars as a table only screen readers get.
// A browser never makes a table narrower than its content, so a 1px width on
// the table itself does not hide its size: SineBU's history page scrolled
// sideways for it. The box around the table has to do the hiding.
import { createElement } from "react"
import { prerender } from "react-dom/static"
import { afterEach, expect, test, vi } from "vitest"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

test("the yearly bars' table is hidden by a box around it, not by its own width", async () => {
  const days = { "2025-12-02": { lunch: { standard: ["1"] } }, "2026-12-02": { lunch: { standard: ["1"] } } }
  const all = { dishes: { "1": { name: "Alaca Çorba", category: "soup" } }, days, screenings: [] }
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(all)))
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} })
  vi.doMock("../lib/prefs", async (original) => {
    const prefs = await original<typeof import("../lib/prefs")>()
    return { ...prefs, usePrefs: () => prefs.getPrefs() } // no useSyncExternalStore on the server
  })
  vi.doMock("../lib/useNow", () => ({ useNow: () => ({ date: "2026-12-22", weekday: 2, minute: 720 }) }))
  const { ServedHistory } = await import("./ServedHistory")
  const { prelude } = await prerender(createElement(ServedHistory, { id: "1" }))
  expect(await new Response(prelude).text()).toMatch(/<div class="[^"]*\bw_1px\b[^"]*"><table><caption>/)
})
