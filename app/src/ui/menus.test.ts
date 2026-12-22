// "Bu gün için menü yok" told a student on 31 December that the cafeteria
// serves nothing on 5 January, when January's menus were only not out yet.
// A day after the last published one must say so; a day the menus passed over
// (a weekend in August) or a past day must not promise a menu.
import { describe, expect, test } from "vitest"
import type { Catalog, Category } from "../lib/api"
import { notYet } from "./menus"

const dish = (last_served: string) => ({ name: "Pilav", category: "side" as Category, last_served })
// The catalog as of 2026-12-22: December's menus are out to the 31st.
const CATALOG: Catalog = { dishes: { "1": dish("2026-12-09"), "2": dish("2026-12-31"), "3": dish("2019-04-02") } }

describe("a day without a menu", () => {
  test("after the last published day it is not published yet", () => {
    expect(notYet(CATALOG, "2027-01-01", "2026-12-31")).toBe(true)
    expect(notYet(CATALOG, "2027-01-01", "2027-01-01")).toBe(true) // the day itself, while January is still not out
  })
  test("before it, the menus are out and leave the day empty", () => {
    expect(notYet(CATALOG, "2026-12-27", "2026-12-22")).toBe(false)
  })
  test("a past day will not be published any more, even after the last menu", () => {
    expect(notYet(CATALOG, "2027-01-02", "2027-01-04")).toBe(false)
  })
  test("without a catalog nobody knows the last day, so nothing is promised", () => {
    expect(notYet(null, "2027-01-01", "2026-12-31")).toBe(false)
    expect(notYet({ dishes: {} }, "2027-01-01", "2026-12-31")).toBe(false)
  })
})
