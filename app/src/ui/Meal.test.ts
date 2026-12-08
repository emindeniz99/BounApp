// A meal's list view marks the dishes the student starred, as the photo tiles
// do: a student scanning the list for a favorite must not have to switch to
// photos to find it. Rendered to HTML with the real day file of 2026-12-08
// (lib/fixtures) behind a stubbed fetch.
import { readFileSync } from "node:fs"
import { createElement } from "react"
import { prerender } from "react-dom/static"
import { afterEach, expect, test, vi } from "vitest"

const DAY = readFileSync(new URL("../lib/fixtures/2026-12-08.json", import.meta.url), "utf8")

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules() // api.ts caches each file for the visit
})

async function render(lang: "tr" | "en", favorites: string[]): Promise<string> {
  vi.resetModules()
  const files: Record<string, string> = { "/api/v2/days/2026/2026-12-08.json": DAY }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(files[url] ?? "", { status: files[url] ? 200 : 404 })))
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ lang, favorites, mealView: "list" }), setItem: () => {} })
  // no useSyncExternalStore on the server
  vi.doMock("../lib/prefs", async (original) => {
    const prefs = await original<typeof import("../lib/prefs")>()
    return { ...prefs, usePrefs: () => prefs.getPrefs() }
  })
  vi.doMock("../lib/tray", async (original) => ({ ...(await original<typeof import("../lib/tray")>()), useTray: () => [] }))
  const { MealList } = await import("./Meal")
  const { prelude } = await prerender(createElement(MealList, { date: "2026-12-08", meal: "lunch", heading: "Öğle" }))
  return (await new Response(prelude).text()).replace(/<!-- -->/g, "")
}

/** The name line of the row that shows `name`: from the name to the end of its line. */
function nameLine(html: string, name: string): string {
  const at = html.indexOf(`${name}</span>`)
  expect(at, `no row for ${name}`).toBeGreaterThan(-1)
  // the name's span, then the marks after it, up to where the name line closes
  return html.slice(at, html.indexOf("</span></span>", at + name.length + 7))
}

test("a starred dish's row carries the heart, an unstarred dish's row does not", async () => {
  const html = await render("tr", ["Mercimek Köfte"])
  expect(nameLine(html, "Mercimek Köfte")).toMatch(/<svg[^>]*role="img"[^>]*aria-label="Favorilerde"/)
  expect(nameLine(html, "Mahluta Çorba")).not.toContain("Favorilerde")
  expect(html.match(/aria-label="Favorilerde"/g)).toHaveLength(1)
})

test("with no favorites no row carries a heart, in either language", async () => {
  expect(await render("tr", [])).not.toContain("Favorilerde")
  expect(await render("en", [])).not.toContain("In favorites")
})

test("a favorite saved under another spelling is marked on a sub row too, labelled in English", async () => {
  // The cafeteria writes "Zy.Dolma"; a favorite saved as "Zy. Dolma" is the
  // same dish (lib/favorites.ts isFavorite). Here it is the vegan dish under
  // the "Etli Karışık Dolma" it replaces, a sub row.
  const html = await render("en", ["Zy. Dolma"])
  expect(html).toContain(">Vegan: </span>Zy.Dolma</span>")
  expect(nameLine(html, "Zy.Dolma")).toMatch(/aria-label="In favorites"/)
  expect(nameLine(html, "Etli Karışık Dolma")).not.toContain("In favorites")
})
