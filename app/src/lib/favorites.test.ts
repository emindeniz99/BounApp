// The favorites list answers "when can I eat it again?". It must find a dish
// by the name the dish sheet stored, across the ids the cafeteria gave it,
// and must not call a day already past the next one.
import { describe, expect, test } from "vitest"
import type { All } from "./api"
import { favoriteDishes, nameKey } from "./favorites"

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
