// A closed meal names two or three dishes instead of its list, so the rule
// decides what a student learns about a meal without opening it. Naming a
// staple wastes the line (every breakfast has eggs and olives); naming a
// salad over the dessert, or a drink, hides what makes the meal worth
// coming for. The table at the end is every meal of the last 13 weeks of
// the data branch, read as the app reads it (fixtures/highlight-days.json,
// written by scripts/highlights.ts); after a rule change, read the diff of
// fixtures/highlights.txt and accept it with `pnpm test -u`. Dishes are
// grouped by job/dish_groups.json, as the app groups them once all.json is in.
import { readFileSync } from "node:fs"
import { beforeAll, describe, expect, test } from "vitest"
import { type Days, expand, groupKeys, table } from "../../scripts/highlightTable"
import { type Category, type Day, learnDishKeys } from "./api"
import { addDays } from "./dates"
import { breakfastHighlight, classOf, extraClass, historyOf, mealHighlight } from "./highlights"
import { mealView } from "./meal"

// Days whose dish ids are their names, so a test reads as the menu does.
const history = (days: Record<string, Partial<Record<"breakfast" | "lunch" | "dinner", string[]>>>) =>
  historyOf(Object.fromEntries(Object.entries(days).map(([date, meals]) => [date, Object.fromEntries(Object.entries(meals).map(([m, ids]) => [m, { standard: ids }]))])), (_, id) => id)
const items = (names: string[]) => names.map((name) => ({ id: name, name }))
const DATE = "2026-12-08"
beforeAll(() => learnDishKeys(groupKeys()))
/** n breakfasts on the n days before DATE, each with eggs, and each named dish on the first `served[dish]` of them. */
const breakfasts = (n: number, served: Record<string, number> = {}) =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [addDays(DATE, -1 - i), { breakfast: ["Yumurta", ...Object.entries(served).flatMap(([dish, k]) => (i < k ? [dish] : []))] }]),
  )

describe("breakfast", () => {
  test("a dish on 80% of the recent breakfasts is a staple and never named; one on fewer is", () => {
    // Simit on 8 of 10 breakfasts is what any morning has; on 7 of 10 it still says something
    expect(breakfastHighlight(items(["Yumurta", "Simit"]), history(breakfasts(10, { Simit: 8 })), DATE)).toEqual([])
    expect(breakfastHighlight(items(["Yumurta", "Simit"]), history(breakfasts(10, { Simit: 7 })), DATE)).toEqual(["Simit"])
  })

  test("with under a week of breakfasts before the date nothing counts as usual yet", () => {
    expect(breakfastHighlight(items(["Simit"]), history(breakfasts(6, { Simit: 6 })), DATE)).toEqual(["Simit"])
  })

  test("the window is the 8 weeks before the date: older days and the date itself do not count", () => {
    const old = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [addDays(DATE, -60 - i), { breakfast: ["Simit"] }]))
    const later = { [DATE]: { breakfast: ["Simit"] }, [addDays(DATE, 1)]: { breakfast: ["Simit"] } }
    const h = history({ ...breakfasts(10), ...old, ...later })
    expect(breakfastHighlight(items(["Yumurta", "Simit"]), h, DATE)).toEqual(["Simit"])
  })

  test("hot dishes, pastries and sweets before soup, rarer first, at most three", () => {
    const h = history(breakfasts(10, { Menemen: 4, Kek: 1, Simit: 2 }))
    expect(breakfastHighlight(items(["Çorba", "Simit", "Menemen", "Kek", "Pişi"]), h, DATE)).toEqual(["Pişi", "Kek", "Simit"])
  })

  test("a tie keeps the menu's order", () => {
    const h = history(breakfasts(10))
    expect(breakfastHighlight(items(["Tahin Helva", "Kek", "Menemen"]), h, DATE)).toEqual(["Tahin Helva", "Kek", "Menemen"])
    expect(breakfastHighlight(items(["Kek", "Tahin Helva"]), h, DATE)).toEqual(["Kek", "Tahin Helva"])
  })

  test("cheese, olives, greens, spreads, eggs and cereal are never named: nothing beats a list of staples", () => {
    const plain = ["Yumurta", "Siyah Zeytin", "Mısır Gevreği+Süt", "Beyaz Peynir", "Bal", "Domates"]
    expect(breakfastHighlight(items(plain), history(breakfasts(10)), DATE)).toEqual([])
  })

  test("an item the class table does not know comes after the known good ones, by rarity", () => {
    const h = history(breakfasts(10))
    expect(breakfastHighlight(items(["Sucuklu Yumurta", "Çorba", "Simit"]), h, DATE)).toEqual(["Simit", "Çorba", "Sucuklu Yumurta"])
  })

  test("spellings dishKey joins are one dish: Çorbası on most days makes Çorba a staple", () => {
    expect(classOf("Çorbası")).toBe("soup")
    expect(breakfastHighlight(items(["Çorba", "Kek"]), history(breakfasts(10, { "Çorbası": 9 })), DATE)).toEqual(["Kek"])
  })

  test("the class table finds a dish by its group: one line per dish holds every spelling the groups join", () => {
    // the table lists Dereotlu Poğaça, Biber Kızartması and Labne once each
    expect(classOf("Dere Otlu Poğaça")).toBe("pastry")
    expect(classOf("Biber Kızartma")).toBe("hot")
    expect(classOf("Labne Peynir")).toBe("plain")
    expect(breakfastHighlight(items(["Labne Peynir", "Biber Kızartma"]), history(breakfasts(10)), DATE)).toEqual(["Biber Kızartma"])
    // The groups arrive with all.json, after this module loads, and may key a
    // dish by another of its names: the table must still find it.
    learnDishKeys({ simit: "susamlı simit" })
    try {
      expect(classOf("Simit")).toBe("pastry")
      expect(classOf("Susamlı Simit")).toBe("pastry")
    } finally {
      learnDishKeys(groupKeys())
    }
  })
})

describe("lunch and dinner", () => {
  const meal = (standard: [string, Category][], vegan: [string, Category][] = []): Day => ({
    date: DATE,
    origin: "test",
    meals: { lunch: { standard: standard.map(([n]) => n), ...(vegan.length ? { vegan: vegan.map(([n]) => n) } : {}) } },
    dishes: Object.fromEntries([...standard, ...vegan].map(([name, category]) => [name, { name, category }])),
  })
  /** The highlight of a day's lunch, with `served` on n of 100 earlier lunches. */
  const pick = (d: Day, served: Record<string, number> = {}, vegan = false) => {
    const days = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [addDays(DATE, -1 - i), { lunch: ["Pirinç Pilavı", ...Object.entries(served).flatMap(([name, n]) => (i < n ? [name] : []))] }]),
    )
    return mealHighlight(mealView(d, "lunch"), (id) => d.dishes[id]?.category, (id) => d.dishes[id]!.name, vegan, history(days), DATE)
  }
  const lunch = meal([
    ["Ezogelin Çorba", "soup"],
    ["Tavuk Tikka", "main"],
    ["Pirinç Pilavı", "side"],
    ["Ayran", "extra"],
    ["Mevsim Salata", "extra"],
    ["Profiterol", "extra"],
  ])

  test("the main course, a rare dessert, then the soup", () => {
    expect(pick(lunch, { Ayran: 20, "Mevsim Salata": 4, Profiterol: 3 })).toEqual(["Tavuk Tikka", "Profiterol", "Ezogelin Çorba"])
  })

  test("a dessert beats a rarer salad, and a drink is never named however new", () => {
    expect(extraClass("Profiterol")).toBe("dessert")
    expect(extraClass("Meyve Şekerpare")).toBe("dessert")
    expect(extraClass("Soğuk Çay")).toBe("never")
    expect(pick(lunch, { "Mevsim Salata": 0, Profiterol: 4 })).toEqual(["Tavuk Tikka", "Profiterol", "Ezogelin Çorba"])
    const noDessert = meal([
      ["Ezogelin Çorba", "soup"],
      ["Tavuk Tikka", "main"],
      ["Soğuk Çay", "extra"],
      ["Sezar Salata", "extra"],
    ])
    expect(pick(noDessert, { "Sezar Salata": 2 })).toEqual(["Tavuk Tikka", "Sezar Salata", "Ezogelin Çorba"])
  })

  test("a dessert served on 5% of the meals or more is not rare: the soup takes its place", () => {
    expect(pick(lunch, { Profiterol: 5, "Mevsim Salata": 6 })).toEqual(["Tavuk Tikka", "Ezogelin Çorba"])
  })

  test("two main courses and a dessert fill the line; the soup has no room", () => {
    const two = meal([
      ["Ezogelin Çorba", "soup"],
      ["Tavuk Tikka", "main"],
      ["Mücver", "main"],
      ["Profiterol", "extra"],
    ])
    expect(pick(two)).toEqual(["Tavuk Tikka", "Mücver", "Profiterol"])
  })

  test("with Vegan yiyorum on: the vegan dish, the dish it replaces, and only extras the vegan menu has", () => {
    const d = meal(
      [
        ["Ezogelin Çorba", "soup"],
        ["Tavuk Tikka", "main"],
        ["Profiterol", "extra"],
      ],
      [
        ["Ezogelin Çorba", "soup"],
        ["Mücver", "main"],
      ],
    )
    expect(pick(d, {}, false)).toEqual(["Tavuk Tikka", "Profiterol", "Ezogelin Çorba"])
    expect(pick(d, {}, true)).toEqual(["Mücver", "Tavuk Tikka", "Ezogelin Çorba"])
  })
})

describe("every meal of the last 13 weeks", () => {
  const days = expand(JSON.parse(readFileSync(new URL("fixtures/highlight-days.json", import.meta.url), "utf8")) as Days)

  test("the data: from 2025-10-03, the 52 weeks before the table, to 2026-12-31", () => {
    expect(days[0]!.date).toBe("2025-10-03")
    expect(days.at(-1)!.date).toBe("2026-12-31")
  })

  test("as reviewed", async () => {
    await expect(table(days)).toMatchFileSnapshot("fixtures/highlights.txt")
  })
})
