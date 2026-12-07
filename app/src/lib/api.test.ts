import { expect, test } from "vitest"
import { type Catalog, entryOf } from "./api"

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
