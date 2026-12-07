import { describe, expect, test } from "vitest"
import { type All, learnDishKeys } from "./api"
import { around, breakfastOn, fold, onThisDay, perYear, search, servedOn, top } from "./stats"

const all: All = {
  dishes: {
    "1": { name: "Saray Çorba", name_en: "Saray Soup (chicken and yogurt)", category: "soup", first_served: "2019-01-05", last_served: "2026-12-09", times_served: 3 },
    "36": { name: "Süzme Mercimek Çorba", name_en: "Strained Lentil Soup", category: "soup", first_served: "2019-04-01", last_served: "2026-12-07", times_served: 131 },
    "1318": { name: "Et Haşlama", name_en: "Boiled Meat", category: "main", first_served: "2025-09-19", last_served: "2026-12-07", times_served: 2 },
    "60": { name: "İmam Bayıldı", name_en: "İmam Bayıldı (aubergine in olive oil)", category: "main", first_served: "2025-01-01", last_served: "2025-01-01", times_served: 1 },
    "50": { name: "İskender", category: "main", first_served: "2024-12-07", last_served: "2024-12-07", times_served: 1 },
    "870": { name: "Siyah Zeytin", category: "extra", first_served: "2026-10-27", last_served: "2026-12-08", times_served: 40 },
  },
  days: {
    "2019-01-05": { lunch: { standard: ["1"] } },
    "2024-12-07": { lunch: { standard: ["36", "50"] }, dinner: { standard: ["36"] } },
    "2025-12-07": { lunch: { standard: ["1318", "36"], vegan: ["36"] } },
    "2026-12-07": { breakfast: { standard: ["870"] }, lunch: { standard: ["36", "1318"] } },
    "2026-12-08": { breakfast: { standard: ["870"] } },
    "2026-12-09": { lunch: { standard: ["1"] } },
  },
  screenings: [],
}

describe("search", () => {
  test("finds a dish by its display name, its menu spelling and any spelling of its group", () => {
    learnDishKeys({ "zeytinyağlı mantar yemeği": "zeytinyağlı mantar" })
    const mushrooms: All = { ...all, dishes: { "7": { name: "Zy.Mantar", display_name: "Zeytinyağlı Mantar", category: "side", times_served: 40 } } }
    expect(search(mushrooms, "zeytinyağlı man")).toEqual(["7"]) // the display name
    expect(search(mushrooms, "zy.man")).toEqual(["7"]) // the menu's abbreviation, by spelling key
    expect(search(mushrooms, "Zy. Mantar Yemeği")).toEqual(["7"]) // another spelling in its group
    expect(search(mushrooms, "mantar yemeği")).toEqual([]) // the hot Mantar Yemeği is another dish
    learnDishKeys({})
  })

  test("finds a dish typed without Turkish letters", () => {
    expect(search(all, "corba")).toEqual(["36", "1"]) // the more served first
    expect(search(all, "iskender")).toEqual(["50"])
    expect(fold("  SÜZME   Mercimek ")).toBe("suzme mercimek")
  })

  test("puts a match at a word's start before a more served one inside a word", () => {
    // "im" starts "İmam Bayıldı" (served once) and sits inside "Mercimek" (served 131 times).
    expect(search(all, "im")).toEqual(["60", "36"])
  })

  test("finds a dish by its English name, and by its Turkish one whatever the interface language", () => {
    // An exchange student types English; the board in the cafeteria shows Turkish.
    expect(search(all, "lentil")).toEqual(["36"])
    expect(search(all, "soup")).toEqual(["36", "1"])
    expect(search(all, "mercimek")).toEqual(["36"])
  })

  test("a word that opens an English gloss counts as a word's start", () => {
    // "red" opens "(red lentil)" and sits inside "Shredded", which was served more.
    const glossed: All = {
      dishes: {
        "7": { name: "Antep Çorba", name_en: "Antep Soup (red lentil)", category: "soup", times_served: 2 },
        "8": { name: "Tavuk Tirit", name_en: "Shredded Chicken", category: "main", times_served: 50 },
      },
      days: {},
      screenings: [],
    }
    expect(search(glossed, "red")).toEqual(["7", "8"])
  })

  test("an empty query finds nothing rather than everything", () => {
    expect(search(all, "  ")).toEqual([])
    expect(search(all, " + ")).toEqual([]) // punctuation alone folds to nothing
  })

  test("finds a dish typed in a spelling the catalog merged away", () => {
    // The day's board says "Zy.Taze Fasulye" and "İç Pilavı"; the catalog keeps one
    // entry per dish, under another spelling, and must still answer what was read.
    const spelled: All = {
      dishes: {
        "293": { name: "Zy. Taze Fasulye", category: "side", times_served: 121 },
        "1935": { name: "İç Pilav", category: "side", times_served: 64 },
        "77": { name: "Etli Taze Fasulye", category: "main", times_served: 90 },
      },
      days: {},
      screenings: [],
    }
    expect(search(spelled, "zy.taze")).toEqual(["293"])
    expect(search(spelled, "Zeytinyağlı taze")).toEqual(["293"])
    expect(search(spelled, "iç pilavı")).toEqual(["1935"])
    expect(search(spelled, "taze fasulye")).toEqual(["293", "77"]) // both, the more served first
  })
})

describe("served days", () => {
  test("count a day once, however many meals and menu types served it", () => {
    expect(servedOn(all, "36")).toEqual(["2024-12-07", "2025-12-07", "2026-12-07"])
  })

  test("keep breakfast apart: it was not recorded before 2026-10", () => {
    expect(servedOn(all, "870")).toEqual([])
    expect(breakfastOn(all, "870")).toEqual(["2026-12-07", "2026-12-08"])
  })

  test("split into the last serving so far and the next one planned", () => {
    expect(around(servedOn(all, "1"), "2026-12-07")).toEqual({ last: "2019-01-05", next: "2026-12-09" })
    expect(around(servedOn(all, "36"), "2026-12-07")).toEqual({ last: "2026-12-07" })
    expect(around(servedOn(all, "1"), "2018-01-01")).toEqual({ last: undefined, next: "2019-01-05" })
  })

  test("per year shows the years with no serving as zero", () => {
    expect(perYear(servedOn(all, "1"))).toEqual([
      { year: 2019, count: 1 }, { year: 2020, count: 0 }, { year: 2021, count: 0 }, { year: 2022, count: 0 },
      { year: 2023, count: 0 }, { year: 2024, count: 0 }, { year: 2025, count: 0 }, { year: 2026, count: 1 },
    ])
  })
})

describe("top dishes", () => {
  test("count only the chosen period and category", () => {
    expect(top(all, { from: "2025-01-01", to: "2026-12-31" })).toEqual([
      { id: "1318", count: 2 }, { id: "36", count: 2 }, { id: "1", count: 1 },
    ])
    expect(top(all, { from: "2019-01-01", to: "2026-12-31", category: "main" })).toEqual([
      { id: "1318", count: 2 }, { id: "50", count: 1 },
    ])
  })

  test("leave out planned days after the period", () => {
    expect(top(all, { from: "2019-01-01", to: "2026-12-07", category: "soup" })).toEqual([
      { id: "36", count: 3 }, { id: "1", count: 1 },
    ])
  })
})

test("on this day lists the lunch soups and mains of earlier years, newest first", () => {
  expect(onThisDay(all, "2026-12-07")).toEqual([
    { date: "2025-12-07", ids: ["1318", "36"] },
    { date: "2024-12-07", ids: ["36", "50"] },
  ])
})
