// The meal view is a choice the student makes once: the photo view costs
// data and shows placeholders where no photo exists yet, so the list stays
// the default, and a student who picks photos must find them again on the
// next visit, on Bugün and Menü alike.
import { afterEach, beforeEach, expect, test, vi } from "vitest"

const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  vi.resetModules() // prefs.ts reads localStorage once, when it loads: a fresh import is a fresh visit
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
})
afterEach(() => vi.unstubAllGlobals())

const visit = () => import("./prefs")

test("a first visit shows the list", async () => {
  expect((await visit()).getPrefs().mealView).toBe("list")
})

test("a phone that saved its prefs before the photo view existed still shows the list", async () => {
  store.set("boun.app:prefs", JSON.stringify({ lang: "en", vegan: true }))
  const prefs = (await visit()).getPrefs()
  expect(prefs.mealView).toBe("list")
  expect(prefs.vegan).toBe(true)
})

test("the photo view, once chosen, is there on the next visit, and so is a switch back", async () => {
  ;(await visit()).setPrefs({ mealView: "photos" })
  vi.resetModules()
  const next = await visit()
  expect(next.getPrefs().mealView).toBe("photos")
  next.setPrefs({ mealView: "list" })
  vi.resetModules()
  expect((await visit()).getPrefs().mealView).toBe("list")
})

test("choosing the view keeps the other choices", async () => {
  const first = await visit()
  first.setPrefs({ favorites: ["ezogelin çorba"], vegan: true })
  first.setPrefs({ mealView: "photos" })
  vi.resetModules()
  const prefs = (await visit()).getPrefs()
  expect(prefs.favorites).toEqual(["ezogelin çorba"])
  expect(prefs.vegan).toBe(true)
})

// A student who flips 59HS to ride from Sarıtepe every evening must find it
// flipped on the next visit, and only that line: 59RK keeps its own way.
test("an İETT direction, once chosen, stays per line on the next visit", async () => {
  expect((await visit()).getPrefs().iettFrom).toEqual({})
  ;(await visit()).setPrefs({ iettFrom: { "59HS": "SARITEPE KAMPÜSÜ" } })
  vi.resetModules()
  const prefs = (await visit()).getPrefs()
  expect(prefs.iettFrom["59HS"]).toBe("SARITEPE KAMPÜSÜ")
  expect(prefs.iettFrom["59RK"]).toBeUndefined()
})

// A student with the site in two tabs, or in a tab and on the home screen,
// once lost the favorites added in one by changing anything in the other.
test("a change in one tab keeps what another tab saved since", async () => {
  const one = await visit()
  vi.resetModules()
  const two = await visit()
  one.setPrefs({ favorites: ["ezogelin çorba"] })
  two.setPrefs({ lang: "en" })
  expect(two.getPrefs()).toMatchObject({ favorites: ["ezogelin çorba"], lang: "en" })
  expect(JSON.parse(store.get("boun.app:prefs")!)).toMatchObject({ favorites: ["ezogelin çorba"], lang: "en" })
})

test("on a phone that cannot save, the choices of this visit still add up", async () => {
  store.set("boun.app:prefs", JSON.stringify({ campus: "hisar" }))
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: () => {
      throw new DOMException("full", "QuotaExceededError")
    },
  })
  const { setPrefs, getPrefs } = await visit()
  setPrefs({ lang: "en" })
  setPrefs({ vegan: true })
  expect(getPrefs()).toMatchObject({ campus: "hisar", lang: "en", vegan: true })
})

// One bad value once left a blank page on every visit until the site's data
// was cleared, which no student would think of.
test("a value the app cannot use falls back to its default, and the others stay", async () => {
  store.set("boun.app:prefs", JSON.stringify({ favorites: null, lang: "de", filters: { noMeat: true }, iettFrom: null, campus: "hisar" }))
  const prefs = (await visit()).getPrefs()
  expect(prefs).toMatchObject({ favorites: [], lang: "tr", iettFrom: {}, campus: "hisar" })
  expect(prefs.filters).toEqual({ noMeat: true, under600: false, without: [] })
  for (const json of ["null", "7", "[]", "{"]) {
    vi.resetModules()
    store.set("boun.app:prefs", json)
    expect((await visit()).getPrefs()).toMatchObject({ favorites: [], lang: "tr", campus: "kuzey" })
  }
})
