import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { type Catalog, type Day, FRESH_MS, KEEP_FAILED_MS, LARGE_MS, MISSING_MS, RETRY_MS, catalog as loadCatalog, dayDishName, dishName, entryOf, forgetFailed, load, onRefresh } from "./api"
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

// The heart on a dish compares groups. A day's file has only its own dishes' spellings, so opening one after
// all.json must not take the others away: a favorite under another spelling would lose its heart elsewhere.
test("a day's dishes add to the dish groups known, never replace them", async () => {
  const files: Record<string, object> = {
    "all.json": { dishes: {}, days: {}, screenings: [], keys: { "zeytinyağlı mantar yemeği": "zeytinyağlı mantar" } },
    "dishes/2026/2026-12-08.json": { dishes: {}, keys: { "ayva tatlısı": "ayva tatlı" } },
  }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(files[url.replace("/api/v2/", "")])))
  vi.resetModules() // nothing read yet
  const [{ all, dayDishes }, { dishKey }] = [await import("./api"), await import("./favorites")]
  await all()
  await dayDishes("2026-12-08")
  expect(dishKey("Ayva Tatlısı")).toBe("ayva tatlı")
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

// A tab or the home-screen app stays open for days. It once kept every
// answer until a reload: opened on 31 December, before 1 January's menu was
// out, it still said "no menu for this day" at lunch on 1 January.
describe("a file on screen gets old", () => {
  const HTTP = (status: number, body = "", headers = {}) => new Response(status === 200 ? body : "", { status, headers })
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
  const answers = (...a: Parameters<typeof HTTP>) => void fetch.mockImplementation(async () => HTTP(...a))
  const shown = vi.fn() // the screens rendering again (useNow)
  let stop: () => void
  /** What React's use() renders without suspending: undefined would be a skeleton. */
  const now = (path: string) => (load(path) as { value?: unknown }).value
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-31T21:30:00+03:00") })
    vi.stubGlobal("fetch", fetch.mockReset())
    stop = onRefresh(shown.mockReset())
  })
  afterEach(() => {
    stop()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  test("a corrected menu replaces the one shown, which stays until the answer is here", async () => {
    const path = "days/2026/2026-12-31.json"
    answers(200, '"first"')
    const first = load(path)
    expect(await first).toBe("first")
    await wait(FRESH_MS - 1)
    expect(load(path)).toBe(first)
    expect(fetch).toHaveBeenCalledTimes(1)
    await wait(1)
    answers(200, '"corrected"')
    expect(load(path)).toBe(first) // no skeleton over the menu being read
    load(path) // another part of the screen
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.lastCall![1]).toEqual({ cache: "no-cache" }) // not the browser's 10-minute copy
    await wait(0)
    expect(shown).toHaveBeenCalledTimes(1)
    expect(now(path)).toBe("corrected")
  })

  test("a refresh that fails keeps the menu, and asks again a minute later rather than at each render", async () => {
    const path = "days/2027/2027-01-02.json"
    answers(200, '"menu"')
    const first = load(path)
    await first
    await wait(FRESH_MS)
    answers(503)
    for (let i = 0; i < 5; i++) {
      expect(load(path)).toBe(first)
      await wait(1000)
    }
    expect(fetch).toHaveBeenCalledTimes(2)
    await wait(RETRY_MS)
    answers(200, '"new menu"')
    load(path)
    await wait(0)
    expect(now(path)).toBe("new menu")
  })

  test("a day without a menu is asked for again soon, without a flicker", async () => {
    const path = "days/2027/2027-01-03.json"
    answers(404)
    const first = load(path)
    expect(await first).toBeNull()
    await wait(MISSING_MS)
    expect(load(path)).toBe(first)
    await wait(0)
    expect(shown).not.toHaveBeenCalled() // still missing: nothing to show
    await wait(MISSING_MS)
    answers(200, '"menu"')
    load(path)
    await wait(0)
    expect(now(path)).toBe("menu")
  })

  test("the next day, an old 'no menu' is not claimed again before asking", async () => {
    const path = "days/2027/2027-01-01.json"
    answers(404)
    expect(await load(path)).toBeNull()
    await wait(15 * 60 * 60_000)
    answers(200, '"menu"')
    expect(await load(path)).toBe("menu")
    // and when it cannot ask, the screen says that (ui/Load.tsx)
    const other = "days/2027/2027-01-05.json"
    answers(404)
    await load(other)
    await wait(15 * 60 * 60_000)
    fetch.mockRejectedValue(new TypeError("Failed to fetch"))
    await expect(load(other)).rejects.toThrow("Failed to fetch")
  })

  test("a past day is final once read after it ended; a day read before that is not", async () => {
    answers(200, '"menu"')
    await load("days/2026/2026-12-30.json")
    await load("days/2026/2026-12-29.json")
    answers(404)
    await load("days/2026/2026-12-27.json") // a Sunday
    await wait(30 * 24 * 60 * 60_000)
    fetch.mockClear()
    for (const d of ["30", "29", "27"]) load(`days/2026/2026-12-${d}.json`)
    expect(fetch).not.toHaveBeenCalled()
  })

  test("the large files are asked for a few times a day, and one a deploy could not make is kept", async () => {
    answers(200, '{"days":{}}')
    const first = load("all.json")
    await first
    await wait(LARGE_MS - 1)
    load("all.json")
    expect(fetch).toHaveBeenCalledTimes(1)
    await wait(1)
    answers(404)
    load("all.json")
    await wait(0)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(load("all.json")).toBe(first)
  })

  test("a tab in the background asks for nothing", async () => {
    answers(200, "{}")
    await load("events.json")
    vi.stubGlobal("document", { visibilityState: "hidden" })
    await wait(24 * 60 * 60_000)
    load("events.json")
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  // sw.js answers from the phone's cache when the network does not, which on
  // a phone that just woke is common. That is not a fresh answer.
  test("the worker's offline copy is asked for again within a minute", async () => {
    const path = "days/2027/2027-01-04.json"
    answers(200, '"offline copy"', { "X-From-Cache": "1" })
    expect(await load(path)).toBe("offline copy")
    await wait(RETRY_MS)
    answers(200, '"menu"')
    load(path)
    await wait(0)
    expect(now(path)).toBe("menu")
  })
})
