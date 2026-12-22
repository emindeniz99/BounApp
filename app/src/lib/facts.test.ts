// What the app says about a dish of a day: the day's own list first, since a
// dish can be cooked by two recipes, and the catalog where the day has none.
// The dishes and lists are copied from the published data (December 2026).
import { expect, test } from "vitest"
import type { Catalog, Day, Dish } from "./api"
import { facts, sheetDish } from "./meal"

const day = (dish: Dish): Day => ({ date: "2026-12-06", origin: "yemekhane", meals: { lunch: { standard: ["1"] } }, dishes: { "1": dish } })
const cat = (ingredients: string[], allergens?: string[]): Catalog => ({ dishes: { "9": { name: "x", category: "main", ingredients, allergens } }, aliases: { "1": "9" } })

test("allergens come from the day's own list, not from the catalog's other recipe", () => {
  // Patates Graten of 2026-11-16 lists egg; the catalog's latest list does not
  const d = day({ name: "Patates Graten", category: "main", ingredients: ["Patates", "Süt", "Kaşar", "Un", "Yumurta"] })
  expect(facts(d, cat(["Patates", "Süt", "Kaşar", "Un"], ["gluten", "milk"]), "1")!.allergens).toEqual(["gluten", "eggs", "milk"])
})

test("a day's list counts where the catalog has none", () => {
  const d = day({ name: "Kremalı Makarna", category: "side", ingredients: ["Makarna", "Süt", "Un"] })
  expect(facts(d, cat([]), "1")).toMatchObject({ ingredients: ["Makarna", "Süt", "Un"], allergens: ["gluten", "milk"] })
})

test("a day without a list, or with an empty one, takes the catalog's", () => {
  for (const ingredients of [undefined, []]) {
    const f = facts(day({ name: "Tavuklu Sebze Sote", category: "main", ingredients }), cat(["Tavuk But", "Soya Sosu"]), "1")!
    expect(f).toMatchObject({ ingredients: ["Tavuk But", "Soya Sosu"], allergens: ["gluten", "soy"] })
  }
})

test("a dish nobody listed has the hints its name gives", () => {
  expect(facts(day({ name: "Ton Balıklı Salata", category: "extra" }), { dishes: {} }, "1")!.allergens).toEqual(["fish"])
})

test("the sheet shows the catalog's list for a day that has an empty one", () => {
  // Tavuklu Sebze Sote of 2026-12-27: the sheet said the university had not
  // written its ingredients, while the catalog lists them
  const d = day({ name: "Tavuklu Sebze Sote", category: "main", ingredients: [], kcal: 310 })
  expect(sheetDish(d, cat(["Tavuk But", "Soya Sosu"]), "1")).toMatchObject({ name: "Tavuklu Sebze Sote", kcal: 310, ingredients: ["Tavuk But", "Soya Sosu"] })
  expect(sheetDish(d, { dishes: {} }, "1")!.ingredients).toBeUndefined()
  expect(sheetDish(d, { dishes: {} }, "2")).toBeNull()
})

test("the sheet shows the day's own list where it has one", () => {
  const d = day({ name: "Patates Graten", category: "main", ingredients: ["Patates", "Yumurta"] })
  expect(sheetDish(d, cat(["Patates", "Süt"]), "1")!.ingredients).toEqual(["Patates", "Yumurta"])
})
