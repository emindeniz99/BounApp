// The single list replaces the Standart / Vegan / Paket tabs, so it must say
// exactly what the tabs said: which dish the vegan menu serves instead of
// which, and which dishes it shares. Getting a pair wrong tells a vegan to
// eat the wrong plate; marking a dish shared in the SUBSTITUTE format claims
// something the university never published. The days are real day files
// from the data branch (fixtures/), unedited.
import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import type { Day } from "./api"
import { type Line, formatOf, leading, linesOf, mealView, pairAlternatives } from "./meal"

const fixture = (date: string): Day => JSON.parse(readFileSync(new URL(`fixtures/${date}.json`, import.meta.url), "utf8"))
const dec7 = fixture("2026-12-07")
const nov1 = fixture("2026-11-01")
const mar12 = fixture("2025-03-12")
const names = (d: Day, lines: Line[]) =>
  lines.map((l) => [l.main && `${d.dishes[l.main.id]!.name}${l.main.missing ? " (missing)" : ""}`, l.sub && d.dishes[l.sub.id]!.name])

describe("pairAlternatives", () => {
  test("pairs by category in list order, and keeps an alternative with no partner", () => {
    const { pairs, leftovers } = pairAlternatives(
      [
        { id: "s-main", category: "main" },
        { id: "s-side1", category: "side" },
        { id: "s-side2", category: "side" },
      ],
      [
        { id: "a-side", category: "side" },
        { id: "a-main", category: "main" },
        { id: "a-soup", category: "soup" },
      ],
    )
    expect(Object.fromEntries(pairs)).toEqual({ "s-main": "a-main", "s-side1": "a-side" })
    expect(leftovers).toEqual(["a-soup"])
  })

  test("two alternatives of one category take two different dishes, never the same one twice", () => {
    const { pairs } = pairAlternatives(
      [
        { id: "s1", category: "side" },
        { id: "s2", category: "side" },
      ],
      [
        { id: "a1", category: "side" },
        { id: "a2", category: "side" },
      ],
    )
    expect(Object.fromEntries(pairs)).toEqual({ s1: "a1", s2: "a2" })
  })
})

describe("formatOf", () => {
  test("a second list that repeats a standard dish is FULL, one that does not is SUBSTITUTE", () => {
    const m = dec7.meals.lunch!
    expect(formatOf(m.standard!, m.vegan!)).toBe("full")
    expect(formatOf(nov1.meals.dinner!.standard!, nov1.meals.dinner!.vegan!)).toBe("substitute")
    expect(formatOf(mar12.meals.lunch!.standard!, mar12.meals.lunch!.vegetarian!)).toBe("substitute")
  })
})

describe("mealView, 2026-12-07 lunch (FULL)", () => {
  const view = mealView(dec7, "lunch")

  test("the vegan main sits under the meat main, the vegan extra under the standard extra", () => {
    expect(view.kind).toBe("vegan")
    expect(view.format).toBe("full")
    expect(view.rows.filter((r) => r.alt).map((r) => [dec7.dishes[r.id]!.name, dec7.dishes[r.alt!]!.name])).toEqual([
      ["Et Haşlama", "Ispanak Graten"],
      ["Profiterol", "Ispanak Yemeği"],
    ])
    expect(view.leftovers).toEqual([])
  })

  test("shared dishes appear once, marked as on both menus", () => {
    expect(view.rows.map((r) => r.id)).toEqual(["36", "1318", "119", "611", "75", "427", "1357"])
    expect(view.rows.filter((r) => r.onAlt).map((r) => r.id)).toEqual(["36", "119", "611", "427", "1357"])
  })

  test("take-away stays out of the list", () => {
    expect(view.takeaway.map((id) => dec7.dishes[id]!.name)).toEqual(["Tavuk Döner Dürüm", "Ayran", "Kuruyemiş", "Profiterol"])
    expect(view.rows.map((r) => r.id)).not.toContain("1920")
  })
})

describe("mealView, 2026-12-07 dinner (FULL, dishes only the standard menu has)", () => {
  const view = mealView(dec7, "dinner")

  test("Pırasa Yemeği replaces Izgara Köfte; the chicken soup and the dessert have no vegan counterpart", () => {
    expect(names(dec7, linesOf(view, false))).toEqual([
      ["Tavuk Suyu Çorba", null],
      ["Izgara Köfte", "Pırasa Yemeği"],
      ["Patlıcanlı Pirinç Pilavı", null],
      ["Zerdeçallı Makarna", null],
      ["Kola", null],
      ["Kırmızı Lahana Salata", null],
      ["Hayrabolu Tatlısı", null],
    ])
  })

  test("for a vegan, the vegan dish leads and what the vegan menu leaves out is marked missing", () => {
    expect(names(dec7, linesOf(view, true))).toEqual([
      ["Tavuk Suyu Çorba (missing)", null],
      ["Pırasa Yemeği", "Izgara Köfte"],
      ["Patlıcanlı Pirinç Pilavı", null],
      ["Zerdeçallı Makarna", null],
      ["Kola", null],
      ["Kırmızı Lahana Salata", null],
      ["Hayrabolu Tatlısı (missing)", null],
    ])
    expect(leading(view, true)).toEqual(["58", "367", "778", "378", "569"])
  })
})

describe("mealView, 2026-11-01 dinner (SUBSTITUTE)", () => {
  const view = mealView(nov1, "dinner")

  test("the one vegan dish replaces the meat main, and nothing else is marked shared", () => {
    expect(view.format).toBe("substitute")
    expect(view.rows.filter((r) => r.alt).map((r) => [nov1.dishes[r.id]!.name, nov1.dishes[r.alt!]!.name])).toEqual([["Etli Bezelye Yemeği", "Etsiz Bezelye"]])
    expect(view.rows.some((r) => r.onAlt)).toBe(false)
  })

  test("for a vegan nothing is dimmed: the list does not say what else the vegan plate has", () => {
    const lines = linesOf(view, true)
    expect(lines.some((l) => l.main?.missing)).toBe(false)
    expect(names(nov1, lines)[1]).toEqual(["Etsiz Bezelye", "Etli Bezelye Yemeği"])
  })
})

describe("mealView, 2025-03-12 (vegetarian, before the vegan menu)", () => {
  test("the vegetarian main replaces the meat main, as SUBSTITUTE", () => {
    const view = mealView(mar12, "dinner")
    expect(view.kind).toBe("vegetarian")
    expect(view.format).toBe("substitute")
    expect(names(mar12, linesOf(view, false))[1]).toEqual(["Etli Nohut", "Nohut Yemeği"])
    expect(view.takeaway).toEqual([])
  })
})

describe("mealView, breakfast", () => {
  test("has only the standard list, unchanged", () => {
    const view = mealView(dec7, "breakfast")
    expect(view.kind).toBeNull()
    expect(linesOf(view, true).map((l) => l.main?.id)).toEqual(dec7.meals.breakfast!.standard)
  })
})

describe("leftovers", () => {
  // A vegan soup on a day whose standard soup is shared: nothing to replace.
  const day: Day = {
    date: "2026-12-09",
    origin: "test",
    meals: { lunch: { standard: ["s", "m"], vegan: ["s", "vm", "vs"] } },
    dishes: {
      s: { name: "Mercimek Çorba", category: "soup" },
      m: { name: "Et Sote", category: "main" },
      vm: { name: "Sebze Sote", category: "main" },
      vs: { name: "Ezogelin Çorba", category: "soup" },
    },
  }

  test("an alternative with no dish to replace goes last, under the meal, with the leaf", () => {
    const view = mealView(day, "lunch")
    expect(view.leftovers).toEqual(["vs"])
    expect(linesOf(view, false).at(-1)).toEqual({ main: null, sub: { id: "vs", side: "alt", missing: false } })
    expect(linesOf(view, true).at(-1)).toEqual({ main: { id: "vs", side: "alt", missing: false }, sub: null })
  })
})
