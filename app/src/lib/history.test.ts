import { describe, expect, it } from "vitest"
import type { Catalog } from "./api"
import { histories, isNew, nameKey } from "./history"

// The shape dishes.json had on 2026-12-07: Saray Çorba served under an
// archive key in 2019 and under the new site's number since 2026-12.
const catalog: Catalog = {
  dishes: {
    "legacy:corbalar/saray-corba": { name: "Saray Çorba", category: "soup", first_served: "2019-01-14", last_served: "2026-09-02", times_served: 41 },
    "1": { name: "SARAY  ÇORBA", category: "soup", first_served: "2026-12-09", last_served: "2026-12-09", times_served: 1 },
    "1920": { name: "Fırın Sütlaç", category: "extra", first_served: "2026-12-07", last_served: "2026-12-07", times_served: 1 },
  },
}

describe("dish history", () => {
  const map = histories(catalog)

  it("joins a dish's archive key and its new number by name", () => {
    expect(map.get(nameKey("Saray Çorba"))).toEqual({ first: "2019-01-14", last: "2026-12-09", times: 42 })
  })

  it("does not call a dish new because the new site renumbered it", () => {
    expect(isNew(map.get(nameKey("Saray Çorba")), "2026-12-09")).toBe(false)
  })

  it("calls a dish new on the day it was first served under any id", () => {
    expect(isNew(map.get(nameKey("Fırın Sütlaç")), "2026-12-07")).toBe(true)
    expect(isNew(map.get(nameKey("Fırın Sütlaç")), "2026-12-08")).toBe(false)
  })

  it("lowers Turkish capitals the Turkish way", () => {
    // "I" lowers to "ı" in Turkish; a plain toLowerCase would make "i".
    expect(nameKey("IZGARA KÖFTE")).toBe("ızgara köfte")
  })
})
