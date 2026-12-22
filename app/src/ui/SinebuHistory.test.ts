// The history page repeats its chart as a table only screen readers get. A
// browser never makes a table narrower than its content, so a table hidden by
// a 1px width of its own still took its full width and the page scrolled 127px
// sideways on a 390px phone. The box around it has to do the hiding.
import { createElement } from "react"
import { prerender } from "react-dom/static"
import { afterEach, expect, test, vi } from "vitest"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

test("the chart's table is hidden by a box around it, not by its own width", async () => {
  const all = { dishes: {}, days: {}, screenings: [{ date: "2026-12-02", time: "19:00", title: "Kefaret" }] }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (url === "/api/v2/all.json" ? Response.json(all) : new Response("", { status: 404 }))))
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} })
  vi.doMock("../lib/prefs", async (original) => {
    const prefs = await original<typeof import("../lib/prefs")>()
    return { ...prefs, usePrefs: () => prefs.getPrefs() } // no useSyncExternalStore on the server
  })
  vi.doMock("../lib/useNow", () => ({ useNow: () => ({ date: "2026-12-22", weekday: 2, minute: 720 }) }))
  const { MemoryRouter } = await import("react-router")
  const { SinebuHistory } = await import("./SinebuHistory")
  const { prelude } = await prerender(createElement(MemoryRouter, null, createElement(SinebuHistory)))
  const html = await new Response(prelude).text()
  expect(html).toMatch(/<div class="[^"]*\bw_1px\b[^"]*"><table><caption>/)
})
