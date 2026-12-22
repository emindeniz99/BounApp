// The tray adds up one meal: a student builds lunch, and the total must not
// mix in a dish from dinner or quietly treat a dish without kcal as zero.
import { describe, expect, test, vi } from "vitest"
import { toggle, total } from "./tray"

describe("toggle", () => {
  test("adds a dish, and a second tap takes it off; an empty tray is gone", () => {
    const one = toggle({}, "2026-12-07", "lunch", "36")
    expect(one).toEqual({ "2026-12-07": { meal: "lunch", ids: ["36"] } })
    expect(toggle(one, "2026-12-07", "lunch", "36")).toEqual({})
  })

  test("a dish from another meal of the day starts that meal's tray instead of mixing them", () => {
    const lunch = toggle(toggle({}, "2026-12-07", "lunch", "36"), "2026-12-07", "lunch", "103")
    expect(toggle(lunch, "2026-12-07", "dinner", "70")).toEqual({ "2026-12-07": { meal: "dinner", ids: ["70"] } })
  })

  test("each day keeps its own tray, and only the last two weeks are kept", () => {
    let trays = {}
    for (let d = 1; d <= 20; d++) trays = toggle(trays, `2026-11-${String(d).padStart(2, "0")}`, "lunch", "36")
    expect(Object.keys(trays)).toHaveLength(14)
    expect(Object.keys(trays)[0]).toBe("2026-11-07")
  })
})

describe("total", () => {
  test("adds the kcal that are known and counts the dishes without", () => {
    expect(total([155, 410, undefined, 87])).toEqual({ count: 4, kcal: 652, unknown: 1 })
    expect(total([])).toEqual({ count: 0, kcal: 0, unknown: 0 })
  })
})

// Lunch picked in one tab must survive a tap in another.
test("two open tabs fill one tray", async () => {
  const store = new Map<string, string>()
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
  try {
    vi.resetModules()
    const one = await import("./tray")
    vi.resetModules()
    const two = await import("./tray")
    one.toggleDish("2026-12-07", "lunch", "36")
    two.toggleDish("2026-12-07", "lunch", "103")
    two.toggleDish("2026-12-08", "dinner", "70")
    one.clearTray("2026-12-08")
    expect(JSON.parse(store.get("boun.app:tray")!)).toEqual({ "2026-12-07": { meal: "lunch", ids: ["36", "103"] } })
  } finally {
    vi.unstubAllGlobals()
  }
})
