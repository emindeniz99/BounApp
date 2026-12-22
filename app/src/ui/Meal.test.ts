// A meal's list view marks the dishes the student starred, as the photo tiles
// do: a student scanning the list for a favorite must not have to switch to
// photos to find it, and the photo view marks the same dishes. Rendered to HTML with the real day file of 2026-12-08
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

async function render(lang: "tr" | "en", favorites: string[], mealView: "list" | "photos" = "list", day = DAY): Promise<string> {
  vi.resetModules()
  const files: Record<string, string> = { "/api/v2/days/2026/2026-12-08.json": day }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(files[url] ?? "", { status: files[url] ? 200 : 404 })))
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ lang, favorites, mealView }), setItem: () => {} })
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

/** The row of the dish shown as `name`: its open button, from its start to the row's tray button. */
function row(html: string, name: string, lang: "tr" | "en"): string {
  const tray = html.indexOf(`aria-label="${lang === "tr" ? "Tepsiye ekle" : "Add to tray"}: ${name}"`)
  expect(tray, `no row for ${name}`).toBeGreaterThan(-1)
  const start = html.lastIndexOf("<button", html.lastIndexOf("<button", tray) - 1)
  return html.slice(start, tray)
}

test("a starred dish's row carries the heart, an unstarred dish's row does not", async () => {
  const html = await render("tr", ["Mercimek Köfte"])
  expect(row(html, "Mercimek Köfte", "tr")).toMatch(/<svg[^>]*role="img"[^>]*aria-label="Favorilerde"/)
  // after the leaf, held to the name's last word: as a mark of its own it sat
  // alone on a line under a long name at 390px
  expect(row(html, "Mercimek Köfte", "tr")).toMatch(/<span class="white-space_nowrap">Köfte<svg[^>]*lucide-leaf.*?<\/svg><svg[^>]*aria-label="Favorilerde"/)
  expect(row(html, "Mahluta Çorba", "tr")).not.toContain("Favorilerde")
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
  expect(row(html, "Zy.Dolma", "en")).toMatch(/>Vegan: <\/span>/)
  expect(row(html, "Zy.Dolma", "en")).toMatch(/aria-label="In favorites"/)
  expect(row(html, "Etli Karışık Dolma", "en")).not.toContain("In favorites")
})

test("the photo view marks a favorite on a tile's sub row, as the list does", async () => {
  // The tile's last row is the vegan dish served in place of the standard one.
  // A student who starred it and switched to photos lost the heart there, so
  // the two views disagreed on the same dish.
  const favorites = ["Zy. Dolma", "Mercimek Köfte"]
  const photos = await render("en", favorites, "photos")
  expect(row(photos, "Zy.Dolma", "en")).toMatch(/>Vegan: <\/span>/) // the sub row, not a tile of its own
  expect(row(photos, "Zy.Dolma", "en")).toMatch(/<span class="white-space_nowrap">Zy\.Dolma<svg[^>]*role="img"[^>]*aria-label="In favorites"/)
  expect(row(photos, "Etli Karışık Dolma", "en")).not.toContain("In favorites")
  // Every heart the list shows, the tiles show, and no more.
  const hearts = (html: string) => html.match(/aria-label="In favorites"/g)?.length ?? 0
  expect(hearts(photos)).toBe(2)
  expect(hearts(photos)).toBe(hearts(await render("en", favorites, "list")))
})

test("a dish with an unknown category, or none, is listed with a plain icon and the others stay", async () => {
  // Such a dish threw while it was drawn, so the whole day read "Bağlantı yok".
  const day = JSON.parse(DAY)
  const [first, second] = day.meals.lunch.standard
  day.dishes[first].category = "dessert"
  delete day.dishes[second].category
  const list = await render("tr", [], "list", JSON.stringify(day))
  for (const id of [first, second]) expect(row(list, day.dishes[id].name, "tr")).toContain("lucide-utensils ")
  for (const view of ["list", "photos"] as const) {
    const html = await render("tr", [], view, JSON.stringify(day))
    expect(html.match(/aria-label="Tepsiye ekle: /g)?.length).toBe((await render("tr", [], view)).match(/aria-label="Tepsiye ekle: /g)?.length)
    expect(html).not.toContain("undefined")
  }
})

test("a meal without a menu offers no filter and no photo view, which would change nothing", async () => {
  const day = JSON.parse(DAY)
  delete day.meals.lunch
  const html = await render("tr", [], "list", JSON.stringify(day))
  expect(html).toContain("Bu gün için menü yok")
  for (const label of ["Filtre", "Fotoğraflı göster"]) {
    expect(html).not.toContain(label)
    expect(await render("tr", [])).toContain(label)
  }
})
