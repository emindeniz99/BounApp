// The single list replaces the Standart / Vegan / Paket tabs, so it must say
// exactly what the tabs said: which dish the vegan menu serves instead of
// which, and which dishes it shares. Getting a pair wrong tells a vegan to
// eat the wrong plate; marking a dish shared in the SUBSTITUTE format claims
// something the university never published. The days are real day files
// from the data branch (fixtures/), unedited.
import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import type { Day } from "./api"
import { type Item, type Line, core, formatOf, leading, linesOf, mealView, pairAlternatives } from "./meal"

const fixture = (date: string): Day => JSON.parse(readFileSync(new URL(`fixtures/${date}.json`, import.meta.url), "utf8"))
const dec7 = fixture("2026-12-07")
const nov1 = fixture("2026-11-01")
const mar12 = fixture("2025-03-12")
const dec8 = fixture("2026-12-08")
const names = (d: Day, lines: Line[]) =>
  lines.map((l) => [`${d.dishes[l.main.id]!.name}${l.main.missing ? " (missing)" : ""}${l.main.alone ? " (alone)" : ""}`, l.sub && d.dishes[l.sub.id]!.name])
const pairsOf = (d: Day, meal: "lunch" | "dinner") =>
  mealView(d, meal)
    .rows.filter((r) => r.alt)
    .map((r) => [d.dishes[r.id]!.name, d.dishes[r.alt!]!.name])

describe("pairAlternatives", () => {
  const dish = (id: string, category: Item["category"], name: string): Item => ({ id, category, name })

  test("pairs dishes whose names differ only in what they are made with", () => {
    const { pairs, reasons, unpaired } = pairAlternatives(
      [dish("s1", "main", "Etli Bezelye Yemeği"), dish("s2", "side", "Arpa Şehriye Pilavı")],
      [dish("a2", "side", "Arpa Şehriyeli Pirinç Pilavı"), dish("a1", "main", "Etsiz Bezelye")],
    )
    expect(Object.fromEntries(pairs)).toEqual({ s1: "a1", s2: "a2" })
    expect(reasons.get("s1")).toBe("core")
    expect(unpaired).toEqual([])
  })

  test("the one main course each menu has to itself is the swap, whatever its name", () => {
    const { pairs, reasons } = pairAlternatives([dish("s", "main", "Tavuk Tikka")], [dish("a", "main", "Mücver")])
    expect(Object.fromEntries(pairs)).toEqual({ s: "a" })
    expect(reasons.get("s")).toBe("main")
  })

  test("two mains on one side: only a name match pairs, the rest stays apart", () => {
    // 2025-08-10 lunch: Pizza and Karışık Kızartma, vegetarian Karnabahar Graten
    const { pairs, unpaired } = pairAlternatives([dish("p", "main", "Pizza"), dish("k", "main", "Karışık Kızartma")], [dish("g", "main", "Karnabahar Graten")])
    expect(pairs.size).toBe(0)
    expect(unpaired).toEqual(["g"])
  })

  test("a dessert is not replaced by a stew because both are the last extra left", () => {
    const { pairs, unpaired } = pairAlternatives([dish("p", "extra", "Profiterol")], [dish("i", "extra", "Ispanak Yemeği")])
    expect(pairs.size).toBe(0)
    expect(unpaired).toEqual(["i"])
  })

  test("never across categories, and never one standard dish twice", () => {
    const { pairs, unpaired } = pairAlternatives(
      [dish("s", "main", "Etli Nohut")],
      [dish("a", "main", "Nohut Yemeği"), dish("b", "main", "Etsiz Nohut"), dish("c", "side", "Nohut Pilavı")],
    )
    expect(Object.fromEntries(pairs)).toEqual({ s: "a" })
    expect(unpaired).toEqual(["b", "c"])
  })
})

describe("core", () => {
  test("drops the words for what a dish is made with, and reads Zy. and Zeytinyağlı as one", () => {
    expect(core("Etli Karışık Dolma")).toEqual(["karışık", "dolma"])
    expect(core("Zy.Dolma")).toEqual(["dolma"])
    expect(core("Zeytinyağlı Dolma")).toEqual(["dolma"])
    expect(core("Kuru Fasülye Yemeği")).toEqual(core("Etli Kuru Fasulye"))
  })
})

describe("formatOf", () => {
  const namesOf = (d: Day, ids: string[]) => ids.map((id) => d.dishes[id]!.name)
  test("a second list that repeats a standard dish is FULL, one that does not is SUBSTITUTE", () => {
    const m = dec7.meals.lunch!
    expect(formatOf(namesOf(dec7, m.standard!), namesOf(dec7, m.vegan!))).toBe("full")
    expect(formatOf(namesOf(nov1, nov1.meals.dinner!.standard!), namesOf(nov1, nov1.meals.dinner!.vegan!))).toBe("substitute")
    expect(formatOf(namesOf(mar12, mar12.meals.lunch!.standard!), namesOf(mar12, mar12.meals.lunch!.vegetarian!))).toBe("substitute")
  })

  test("the same dish under another id still counts as repeated", () => {
    expect(formatOf(["Zy.Barbunya", "Kol Böreği"], ["Zy. Barbunya"])).toBe("full")
  })
})

describe("mealView, 2026-12-07 lunch (FULL)", () => {
  const view = mealView(dec7, "lunch")

  test("the vegan main sits under the meat main; the vegan spinach stew does not replace the dessert", () => {
    expect(view.kind).toBe("vegan")
    expect(view.format).toBe("full")
    expect(pairsOf(dec7, "lunch")).toEqual([["Et Haşlama", "Ispanak Graten"]])
  })

  test("shared dishes appear once, marked as on both menus; the vegan-only extra is a row of its own, after the extras", () => {
    expect(view.rows.map((r) => [r.id, r.side])).toEqual([
      ["36", "both"],
      ["1318", "standard"],
      ["119", "both"],
      ["611", "both"],
      ["75", "standard"],
      ["427", "both"],
      ["1357", "both"],
      ["228", "alt"],
    ])
  })

  test("for a vegan, the dessert the vegan menu leaves out is dimmed, and the stew is on the plate", () => {
    expect(names(dec7, linesOf(view, true)).slice(4)).toEqual([
      ["Profiterol (missing)", null],
      ["Portakallı Gazoz", null],
      ["Mercimekli Kuskus Salatası", null],
      ["Ispanak Yemeği (alone)", null],
    ])
    // a glance names the student's own menu: the stew only for a vegan
    expect(leading(view, false)).not.toContain("228")
    expect(leading(view, true)).toContain("228")
  })

  test("take-away stays out of the list", () => {
    expect(view.takeaway.map((id) => dec7.dishes[id]!.name)).toEqual(["Tavuk Döner Dürüm", "Ayran", "Kuruyemiş", "Profiterol"])
    expect(view.rows.map((r) => r.id)).not.toContain("1920")
  })
})

// The owner's report: the app showed "Kol Böreği, Vegan: Zy.Barbunya" and a
// second Zy.Barbunya row, because the vegan menu lists that dish as 217 and
// the standard one as 354.
describe("mealView, 2026-12-08 (one dish under two ids)", () => {
  const view = mealView(dec8, "lunch")

  test("Zy.Barbunya is one shared row, under the standard menu's id, with the vegan id beside it", () => {
    const barbunya = view.rows.filter((r) => dec8.dishes[r.id]!.name === "Zy.Barbunya")
    expect(barbunya).toEqual([{ id: "354", side: "both", twin: "217" }])
    expect(view.rows.some((r) => r.id === "217" || r.alt === "217")).toBe(false)
  })

  test("Etli Karışık Dolma is replaced by Zy.Dolma; Kol Böreği and Meyve are simply not on the vegan menu", () => {
    expect(pairsOf(dec8, "lunch")).toEqual([["Etli Karışık Dolma", "Zy.Dolma"]])
    expect(names(dec8, linesOf(view, false))).toEqual([
      ["Mahluta Çorba", null],
      ["Etli Karışık Dolma", "Zy.Dolma"],
      ["Kol Böreği", null],
      ["Zy.Barbunya", null],
      ["Mercimek Köfte", null],
      ["Limonata", null],
      ["Meyve", null],
    ])
    expect(names(dec8, linesOf(view, true))).toEqual([
      ["Mahluta Çorba", null],
      ["Zy.Dolma", "Etli Karışık Dolma"],
      ["Kol Böreği (missing)", null],
      ["Zy.Barbunya", null],
      ["Mercimek Köfte", null],
      ["Limonata", null],
      ["Meyve (missing)", null],
    ])
  })

  test("the shared row carries the vegan id, for the ingredient check against the vegan menu's own entry", () => {
    expect(linesOf(view, true)[3]!.main).toEqual({ id: "354", side: "both", missing: false, twin: "217" })
  })

  test("dinner: the one meat main and the one vegan main are the swap; the pasta and the tarator have none", () => {
    expect(pairsOf(dec8, "dinner")).toEqual([["Tavuk Tikka", "Mücver"]])
    expect(mealView(dec8, "dinner").rows.some((r) => r.side === "alt")).toBe(false)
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
    expect(view.rows.some((r) => r.side !== "standard")).toBe(false)
  })

  test("for a vegan nothing is dimmed: the list does not say what else the vegan plate has", () => {
    const lines = linesOf(view, true)
    expect(lines.some((l) => l.main.missing)).toBe(false)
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
    expect(linesOf(view, true).map((l) => l.main.id)).toEqual(dec7.meals.breakfast!.standard)
  })
})

describe("a second-menu dish with nothing to replace", () => {
  // A vegan soup on a day whose standard soup is shared: nothing to replace.
  const day: Day = {
    date: "2026-12-09",
    origin: "test",
    meals: { lunch: { standard: ["s", "m", "x"], vegan: ["s", "vm", "vs", "x"] } },
    dishes: {
      s: { name: "Mercimek Çorba", category: "soup" },
      m: { name: "Et Sote", category: "main" },
      x: { name: "Ayran", category: "extra" },
      vm: { name: "Sebze Sote", category: "main" },
      vs: { name: "Ezogelin Çorba", category: "soup" },
    },
  }

  test("is a row of its own, after the dishes of its category, the same whichever menu leads", () => {
    const view = mealView(day, "lunch")
    expect(view.rows.map((r) => r.id)).toEqual(["s", "vs", "m", "x"])
    const alone = { main: { id: "vs", side: "alt", missing: false, alone: true }, sub: null }
    expect(linesOf(view, false)[1]).toEqual(alone)
    expect(linesOf(view, true)[1]).toEqual(alone)
  })

  test("in SUBSTITUTE format too, when it matches no standard dish by name or as the main course", () => {
    // 2026-11-29 lunch: the vegan list is Zy.Dolma and Börülce Yemeği
    const sub: Day = {
      ...day,
      meals: { lunch: { standard: ["s", "m", "x"], vegan: ["vm", "b"] } },
      dishes: { ...day.dishes, b: { name: "Börülce Yemeği", category: "extra" } },
    }
    const view = mealView(sub, "lunch")
    expect(view.format).toBe("substitute")
    expect(view.rows).toEqual([
      { id: "s", side: "standard" },
      { id: "m", side: "standard", alt: "vm" },
      { id: "x", side: "standard" },
      { id: "b", side: "alt" },
    ])
  })
})
