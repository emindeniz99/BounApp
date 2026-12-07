import { expect, test } from "vitest"
import { type Catalog, dishName, entryOf } from "./api"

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
  // Turkish shows the university's own spelling, as on the cafeteria's boards.
  expect(dishName(dish, "tr")).toBe("Mücver")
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
