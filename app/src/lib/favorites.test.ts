// The favorites list answers "when can I eat it again?". It must find a dish
// by the name the dish sheet stored, across the ids the cafeteria gave it,
// and must not call a day already past the next one.
import { readFileSync } from "node:fs"
import { beforeAll, describe, expect, test } from "vitest"
import { type All, learnDishKeys } from "./api"
import { dishKey, favoriteDishes, isFavorite, nameKey, spellingKey, withoutDish } from "./favorites"

// The same file job/tests/test_dishes.py reads: the data job merges its
// catalog by dish_key, so a rule that drifts here splits or joins dishes
// differently in the app than in the data.
type Keys = {
  vectors: { name: string; nameKey: string; spellingKey: string; dishKey: string }[]
  sameDish: { dishKey: string; names: string[] }[]
  differentDishes: [string, string][]
}
const KEYS: Keys = JSON.parse(readFileSync(new URL("../../../job/tests/fixtures/dish_keys.json", import.meta.url), "utf8"))

// The dish groups as dishes.json publishes them ("keys", job/dishes.py build):
// every spelling of a group -> the spelling key of its first name, where the two differ.
type Groups = { groups: { names: string[] }[]; apart: { names: [string, string] }[] }
const GROUPS: Groups = JSON.parse(readFileSync(new URL("../../../job/dish_groups.json", import.meta.url), "utf8"))
const published = Object.fromEntries(
  GROUPS.groups.flatMap(({ names }) => {
    const key = spellingKey(names[0]!)
    return names.map((n) => [spellingKey(n), key] as const).filter(([k]) => k !== key)
  }),
)
beforeAll(() => learnDishKeys(published))

const TODAY = "2026-12-07"

const all: All = {
  dishes: {
    "36": { name: "Süzme Mercimek Çorba", category: "soup", times_served: 131 },
    "1318": { name: "Et  Haşlama", category: "main", times_served: 2 },
    "60": { name: "İmam Bayıldı", category: "main", times_served: 1 },
    "870": { name: "Siyah Zeytin", category: "extra", times_served: 40 },
    // the same dish under a second id, as after the 2026-10 renumbering
    "9001": { name: "İmam bayıldı", category: "main", times_served: 4 },
  },
  days: {
    "2025-01-01": { lunch: { standard: ["60"] } },
    "2026-11-20": { dinner: { standard: ["9001"] } },
    "2026-12-01": { lunch: { standard: ["36"] } },
    [TODAY]: { lunch: { standard: ["36"] } },
    "2026-12-09": { breakfast: { standard: ["870"] }, lunch: { standard: ["1318"] } },
    "2026-12-15": { dinner: { standard: ["9001"] } },
  },
  screenings: [],
}

const keys = (names: string[]) => names.map(nameKey)

describe("favoriteDishes", () => {
  test("finds a dish by the key the dish sheet stores, whatever its case and spacing", () => {
    const [f] = favoriteDishes(all, keys(["et haşlama"]), TODAY)
    expect(f).toMatchObject({ id: "1318", next: "2026-12-09", today: false })
  })

  test("a dish served today says so, and its last serving is the one before today", () => {
    const [f] = favoriteDishes(all, keys(["Süzme Mercimek Çorba"]), TODAY)
    expect(f).toMatchObject({ today: true, last: "2026-12-01", next: undefined })
  })

  test("merges the days of every id with the name and opens the one served most", () => {
    const [f] = favoriteDishes(all, keys(["İmam Bayıldı"]), TODAY)
    expect(f).toMatchObject({ id: "9001", last: "2026-11-20", next: "2026-12-15" })
  })

  test("counts breakfast, so an olive favorite shows its next breakfast", () => {
    const [f] = favoriteDishes(all, keys(["Siyah Zeytin"]), TODAY)
    expect(f?.next).toBe("2026-12-09")
  })

  test("a name no dish has stays in the list without an id, so it can be removed", () => {
    const [f] = favoriteDishes(all, ["artık olmayan yemek"], TODAY)
    expect(f).toEqual({ key: "artık olmayan yemek", id: undefined, today: false, next: undefined, last: undefined })
  })

  test("today's dishes first, then the soonest next serving, then those with none ahead", () => {
    const order = favoriteDishes(all, keys(["Artık Yok", "İmam Bayıldı", "Et Haşlama", "Süzme Mercimek Çorba"]), TODAY).map((f) => f.key)
    expect(order).toEqual(keys(["Süzme Mercimek Çorba", "Et Haşlama", "İmam Bayıldı", "Artık Yok"]))
  })
})

describe("nameKey, spellingKey and dishKey", () => {
  test.each(KEYS.vectors)("$name", ({ name, nameKey: stored, spellingKey: spelled, dishKey: dish }) => {
    expect(nameKey(name)).toBe(stored)
    expect(spellingKey(name)).toBe(spelled)
    expect(dishKey(name)).toBe(dish)
    // A favorite is stored as a name key, so folding it again must land on the same dish.
    expect(dishKey(stored)).toBe(dish)
  })

  test.each(KEYS.sameDish)("spellings of $dishKey are one dish", ({ dishKey: dish, names }) => {
    expect(new Set(names.map(dishKey))).toEqual(new Set([dish]))
  })

  test.each(KEYS.differentDishes)("%s and %s stay apart", (a, b) => {
    expect(dishKey(a)).not.toBe(dishKey(b))
  })

  test.each(GROUPS.apart.map((p) => p.names))("%s and %s, judged apart in the groups file, stay apart", (a, b) => {
    expect(dishKey(a)).not.toBe(dishKey(b))
  })

  test("joins a group's spellings only once the published groups arrive", () => {
    // A dishes.json written before the groups has no "keys": spelling rules only, as before.
    learnDishKeys({})
    expect(dishKey("Zy. Mantar Yemeği")).toBe("zeytinyağlı mantar yemeği")
    learnDishKeys(published)
    expect(dishKey("Zy. Mantar Yemeği")).toBe(dishKey("Zy.Mantar"))
    // A file without them (an older all.json) leaves the groups already learned.
    learnDishKeys(undefined)
    expect(dishKey("Zy. Mantar Yemeği")).toBe(dishKey("Zy.Mantar"))
  })

  test("a favorite saved under one spelling of a group finds the dish under another", () => {
    // job/dish_groups.json: "Tavuk Sote" and "Piliç Sote" are one dish.
    const sote: All = {
      dishes: { "77": { name: "Tavuk Sote", category: "main", times_served: 31 } },
      days: { "2026-12-10": { dinner: { standard: ["77"] } } },
      screenings: [],
    }
    expect(favoriteDishes(sote, ["piliç sote"], TODAY)[0]).toMatchObject({ id: "77", next: "2026-12-10" })
    expect(isFavorite(["piliç sote"], "Tavuk Sote")).toBe(true)
  })
})

describe("a favorite saved under one spelling", () => {
  // The catalog lists Zy.Barbunya once (job/dishes.py merges its spellings);
  // a phone may hold the favorite as it read it on any day since 2019.
  const beans: All = {
    dishes: { "354": { name: "Zy.Barbunya", category: "side", times_served: 225 } },
    days: { "2026-12-08": { lunch: { standard: ["354"] } } },
    screenings: [],
  }

  test("finds the dish under another spelling", () => {
    const [f] = favoriteDishes(beans, ["zy. barbunya"], TODAY)
    expect(f).toMatchObject({ key: "zy. barbunya", id: "354", next: "2026-12-08" })
  })

  test("is listed once when the phone holds two spellings", () => {
    expect(favoriteDishes(beans, ["zy. barbunya", "zeytinyağlı barbunya"], TODAY).map((f) => f.key)).toEqual(["zy. barbunya"])
  })

  test("fills the heart on the dish sheet, and unfavoriting drops every spelling", () => {
    const keys = ["zy. barbunya", "et haşlama", "zeytinyağlı barbunya"]
    expect(isFavorite(keys, "Zy.Barbunya")).toBe(true)
    expect(isFavorite(keys, "Barbunya")).toBe(false) // plain Barbunya is cooked with meat: another dish
    expect(withoutDish(keys, "Zy.Barbunya")).toEqual(["et haşlama"])
  })
})
