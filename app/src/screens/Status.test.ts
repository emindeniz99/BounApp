// What a student reads on /status/ when sources fail: names and plain words,
// never the job's exception text or a JSON key, whatever source the job adds.
// Rendered to HTML with the status.json of 2026-12-22 behind a stubbed fetch.
import { readFileSync } from "node:fs"
import { createElement } from "react"
import { prerender } from "react-dom/static"
import { afterEach, expect, test, vi } from "vitest"
import type { Status } from "../lib/api"

const LIVE = JSON.parse(readFileSync(new URL("../lib/fixtures/status-2026-12-22.json", import.meta.url), "utf8")) as Status

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function render(lang: "tr" | "en", sources: Status["sources"]): Promise<string> {
  vi.resetModules()
  vi.useFakeTimers({ now: new Date("2026-12-22T20:28:00Z"), toFake: ["Date"] })
  const doc = { ...LIVE, sources: { ...LIVE.sources, ...sources } }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(url === "/api/v2/status.json" ? JSON.stringify(doc) : "{}")))
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ lang }), setItem: () => {} })
  // no useSyncExternalStore on the server
  vi.doMock("../lib/prefs", async (original) => {
    const prefs = await original<typeof import("../lib/prefs")>()
    return { ...prefs, usePrefs: () => prefs.getPrefs() }
  })
  const { DataStatus } = await import("./Status")
  const { prelude } = await prerender(createElement(DataStatus))
  return (await new Response(prelude).text()).replace(/<!-- -->/g, "")
}

const error = "URLError: <urlopen error timed out>"

test("all well: the answer, the last update with its age, and no note", async () => {
  const html = await render("tr", {})
  expect(html).toContain("Menüler güncel<")
  expect(html).toContain("Son güncelleme 22 Aralık Salı, 20:28 (3\u00a0sa\u00a0önce)")
  expect(html).not.toContain("Önceki veriler durur")
})

test("failures are told in words, with how long, and without the error text", async () => {
  const html = await render("tr", {
    menu: { ok: false, error, failed_runs: 1, failing_since: "2026-12-22T17:28:00+00:00" },
    cinema: { ok: false, error, failed_runs: 5, failing_since: "2026-12-20T08:30:46+00:00" },
  })
  expect(html).toContain("Menüler güncel<") // one missed run does not make the menus old
  expect(html).toContain("Son denemede okunamadı · 3 saattir")
  expect(html).toContain("Okunamıyor · 2 gündür, son 5 denemede")
  expect(html).toContain("Önceki veriler durur")
  expect(html).not.toMatch(/URLError|timed out/)
})

test("a month whose menu is late does not read as a broken site", async () => {
  const html = await render("tr", { menu: { ok: false, error: "no menu days for 2027-01 or the next month", failed_runs: 4, failing_since: "2026-12-20T08:30:46+00:00" } })
  expect(html).toContain("Yeni menü henüz yayımlanmadı")
  expect(html).not.toContain("Okunamıyor")
  expect(html).not.toContain("Önceki veriler durur")
})

test("a source this build does not know shows its site, not its key", async () => {
  const html = await render("en", { new_thing: { ok: true, url: "https://kutuphane.bogazici.edu.tr/tr" }, other_thing: { ok: true } })
  expect(html).toContain("Another source (kutuphane.bogazici.edu.tr)")
  expect(html).toContain("Another source<")
  expect(html).not.toMatch(/new_thing|other_thing/)
})
