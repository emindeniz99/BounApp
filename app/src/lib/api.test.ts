import { expect, test, vi } from "vitest"
import { type Catalog, type Day, KEEP_FAILED_MS, catalog as loadCatalog, dayDishName, dishName, entryOf, forgetFailed, load } from "./api"
import { dishKey } from "./favorites"

// An archive day names Saray Çorba by its old key; its history lives under
// the new site's number, or the sheet would say it was served once, in 2019.
const catalog: Catalog = {
  dishes: { "1": { name: "Saray Çorba", category: "soup", first_served: "2019-01-05", times_served: 46 } },
  aliases: { "legacy:corbalar/saray-corba": "1" },
}

test("an old id finds the dish under its current number", () => {
  expect(entryOf(catalog, "legacy:corbalar/saray-corba")?.times_served).toBe(46)
  expect(entryOf(catalog, "1")?.times_served).toBe(46)
})

test("a catalog written before aliases existed still answers by id", () => {
  expect(entryOf({ dishes: catalog.dishes }, "1")?.first_served).toBe("2019-01-05")
})

test("dish names follow the interface language", () => {
  const dish = { name: "Mücver", name_en: "Courgette Fritters" }
  expect(dishName(dish, "en")).toBe("Courgette Fritters")
  // Turkish shows the university's own spelling when the catalog has no cleaner one.
  expect(dishName(dish, "tr")).toBe("Mücver")
})

test("Turkish shows the dish group's name, not the menu's abbreviation", () => {
  const dish = { name: "Zy.Taze Fasulye", display_name: "Zeytinyağlı Taze Fasulye", name_en: "Green Beans in Olive Oil" }
  expect(dishName(dish, "tr")).toBe("Zeytinyağlı Taze Fasulye")
  expect(dishName(dish, "en")).toBe("Green Beans in Olive Oil")
  // Untranslated, English falls back to the clean Turkish name too.
  expect(dishName({ ...dish, name_en: undefined }, "en")).toBe("Zeytinyağlı Taze Fasulye")
})

test("a dish nobody has translated yet shows its Turkish name, never an empty row", () => {
  expect(dishName({ name: "Yeni Çorba" }, "en")).toBe("Yeni Çorba")
  expect(dishName({ name: "Yeni Çorba", name_en: "" }, "en")).toBe("Yeni Çorba")
})

test("a day file's dish finds its English name through the catalog, under any of its ids", () => {
  // Day files carry no name_en; the archive key must reach the current entry's.
  const c: Catalog = { dishes: { "1": { ...catalog.dishes["1"]!, name_en: "Saray Soup" } }, aliases: catalog.aliases }
  const fromDay = { name: "Saray Çorba" }
  expect(dishName({ ...fromDay, name_en: entryOf(c, "legacy:corbalar/saray-corba")?.name_en }, "en")).toBe("Saray Soup")
})

test("a day file's dish is shown by its catalog entry's names, whichever id and spelling the day uses", () => {
  const c: Catalog = { dishes: { "1": { ...catalog.dishes["1"]!, display_name: "Saray Çorbası", name_en: "Saray Soup" } }, aliases: catalog.aliases }
  const d: Day = { date: "2019-01-05", origin: "archive", meals: {}, dishes: { "legacy:corbalar/saray-corba": { name: "SARAY ÇORBA", category: "soup" } } }
  expect(dayDishName(d, c, "legacy:corbalar/saray-corba", "tr")).toBe("Saray Çorbası")
  expect(dayDishName(d, c, "legacy:corbalar/saray-corba", "en")).toBe("Saray Soup")
  // A dish the catalog does not have yet keeps the day's own name.
  expect(dayDishName({ ...d, dishes: { "9": { name: "Yeni Çorba", category: "soup" } } }, c, "9", "tr")).toBe("Yeni Çorba")
})

test("reading dishes.json teaches dishKey the dish groups", async () => {
  const keys = { "zeytinyağlı mantar yemeği": "zeytinyağlı mantar" }
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ dishes: {}, aliases: {}, keys }))))
  expect(dishKey("Zy. Mantar Yemeği")).toBe("zeytinyağlı mantar yemeği")
  await loadCatalog()
  expect(dishKey("Zy. Mantar Yemeği")).toBe("zeytinyağlı mantar")
  vi.unstubAllGlobals()
})

// Offline, every screen once asked for its files about 40 times a second and
// never got to "offline, try again": React renders again when a read fails,
// and load() answered with a new request instead of the failure.
test("a failed read stays failed until a retry or a moment later, so the screen can say so", async () => {
  vi.useFakeTimers()
  try {
    const fetch = vi.fn(async () => new Response("", { status: 500 }))
    vi.stubGlobal("fetch", fetch)
    const first = load("status.json")
    await expect(first).rejects.toThrow("HTTP 500")
    expect(load("status.json")).toBe(first) // React's render after the failure
    expect(fetch).toHaveBeenCalledTimes(1)

    forgetFailed() // "Try again", or the phone is back online
    const second = load("status.json")
    expect(second).not.toBe(first)
    await expect(second).rejects.toThrow("HTTP 500")
    vi.advanceTimersByTime(KEEP_FAILED_MS)
    fetch.mockResolvedValue(new Response("{}"))
    await expect(load("status.json")).resolves.toEqual({})
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
