// In Ramadan the cafeteria opens before dawn and moves dinner to its iftar
// window, and Bugün must say so; the rest of the year, or whenever the
// announcement was not read, it must keep the usual hours rather than guess.
// ramadan.json as the data job builds it from the three real announcements
// (lib/fixtures); dates are fixed, never the phone's clock.
import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import type { Ramadan, RamadanAnnouncement } from "./api"
import { serving, windows } from "./hours"
import { RAMADAN, hoursOn, inForce, isRamadan, nearAnnouncement, ramadanAnnouncement, ramadanDay, ramadanNear } from "./ramadan"

const DOC: Ramadan = JSON.parse(readFileSync(new URL("./fixtures/ramadan-2026-12-08.json", import.meta.url), "utf8"))
const at = (h: number, m = 0) => h * 60 + m
const THURSDAY = 4
const SATURDAY = 6

/** The windows Bugün uses for a campus on a date (weekday given, as Clock has it). */
function day(doc: Ramadan | null, campus: string, date: string, weekday: number) {
  const usual = windows(campus, weekday)
  return ramadanDay(usual, ramadanAnnouncement(doc, date), campus, date) ?? usual
}

describe("a Ramadan day uses the announced windows", () => {
  test("2026-03-05 04:45 at Kuzey: sahur is open, 04:30-06:30, closing in 1:45", () => {
    expect(serving(day(DOC, "kuzey", "2026-03-05", THURSDAY), at(4, 45))).toMatchObject({ state: "open", meal: "sahur", left: 105 })
  })

  test("2026-03-05 at Kuzey: the evening window 16:45-19:45 replaces dinner's 17:00-19:15", () => {
    const d = day(DOC, "kuzey", "2026-03-05", THURSDAY)
    expect(d.dinner).toEqual([at(16, 45), at(19, 45)])
    // At 16:50 the usual hours say dinner is still to come; the announcement says it is served.
    expect(serving(d, at(16, 50))).toMatchObject({ state: "open", meal: "dinner" })
    expect(serving(windows("kuzey", THURSDAY), at(16, 50))).toMatchObject({ state: "next", meal: "dinner" })
    expect(serving(d, at(19, 30))).toMatchObject({ state: "open", meal: "dinner", left: 15 })
  })

  test("the announcement names no lunch, so lunch keeps its usual window", () => {
    expect(day(DOC, "kuzey", "2026-03-05", THURSDAY).lunch).toEqual(windows("kuzey", THURSDAY).lunch)
  })

  test("weekends too: 2026 gave one window for the whole month", () => {
    expect(day(DOC, "kuzey", "2026-03-07", SATURDAY).dinner).toEqual([at(16, 45), at(19, 45)])
  })

  test("the first day has its sahur, the last day its iftar", () => {
    expect(day(DOC, "kuzey", "2026-02-19", THURSDAY).sahur).toEqual([at(4, 30), at(6, 30)])
    expect(day(DOC, "kuzey", "2026-03-19", THURSDAY).dinner).toEqual([at(16, 45), at(19, 45)])
  })

  test("each year has its own windows: 2024's iftar ran to 20:00", () => {
    expect(day(DOC, "kuzey", "2024-03-20", 3).dinner).toEqual([at(16, 45), at(20)])
    expect(day(DOC, "kuzey", "2025-03-10", 1).sahur).toEqual([at(4), at(5, 45)])
  })

  test("a lunch window the announcement gives replaces lunch's", () => {
    const a: RamadanAnnouncement = { ...DOC.announcements[0]!, hours: { ...DOC.announcements[0]!.hours!, lunch: { start: "12:00", end: "14:00" } } }
    expect(ramadanDay(windows("kuzey", THURSDAY), a, "kuzey", "2026-03-05")?.lunch).toEqual([at(12), at(14)])
  })
})

describe("otherwise the usual hours stand", () => {
  test.each([
    ["2026-02-18", "the day before the first fast"],
    ["2026-03-20", "Ramazan Bayramı"],
    ["2026-12-08", "December"],
  ])("%s, %s", (date) => {
    expect(ramadanDay(windows("kuzey", THURSDAY), ramadanAnnouncement(DOC, date), "kuzey", date)).toBeUndefined()
  })

  test("a Ramadan without an announcement: 2027 until the cafeteria publishes one", () => {
    expect(isRamadan("2027-02-10")).toBe(true)
    expect(ramadanAnnouncement(DOC, "2027-02-10")).toBeUndefined()
    expect(day(DOC, "kuzey", "2027-02-10", 3)).toEqual(windows("kuzey", 3))
  })

  test("no ramadan.json yet (404) means the usual hours", () => {
    expect(day(null, "kuzey", "2026-03-05", THURSDAY)).toEqual(windows("kuzey", THURSDAY))
  })

  test("an announcement the job could not read gives no hours, but is still the one in force (for its link)", () => {
    const unread: Ramadan = {
      ...DOC,
      announcements: [{ id: "6734", url: DOC.announcements[0]!.url, title: "Ramazan", date: "2026-02-17", ramadan: { first_day: "2026-02-19", last_day: "2026-03-19" }, problem: "a line of no known shape" }],
    }
    expect(ramadanAnnouncement(unread, "2026-03-05")?.id).toBe("6734")
    expect(day(unread, "kuzey", "2026-03-05", THURSDAY)).toEqual(windows("kuzey", THURSDAY))
  })

  test("a newer announcement for the same Ramadan replaces the older one", () => {
    const later: RamadanAnnouncement = { ...DOC.announcements[0]!, id: "6740", date: "2026-03-01", hours: { sahur: { start: "04:00", end: "06:00" }, iftar: { start: "17:00", end: "20:00" } } }
    const doc: Ramadan = { ...DOC, announcements: [later, ...DOC.announcements] }
    expect(day(doc, "kuzey", "2026-03-05", THURSDAY).sahur).toEqual([at(4), at(6)])
  })
})

describe("which campuses", () => {
  test("2025 named five campuses: Hisar, not among them, keeps lunch only", () => {
    expect(day(DOC, "hisar", "2025-03-10", 1)).toEqual(windows("hisar", 1))
    expect(day(DOC, "anadolu-hisari", "2025-03-10", 1).sahur).toEqual([at(4), at(5, 45)])
  })

  test("2026 named none: every campus that serves dinner, so not Hisar", () => {
    expect(day(DOC, "kilyos", "2026-03-05", THURSDAY).sahur).toEqual([at(4, 30), at(6, 30)])
    expect(day(DOC, "hisar", "2026-03-05", THURSDAY)).toEqual(windows("hisar", THURSDAY))
  })
})

// Bugün and Kampüs both read the hours through these, so the two screens cannot disagree.
describe("what Bugün and Kampüs share", () => {
  test("ramadan.json is needed from the evening before the first fast to the last day, and not around them", () => {
    expect(ramadanNear("2026-02-17")).toBe(false)
    expect(ramadanNear("2026-02-18")).toBe(true) // tonight's sahur comes before tomorrow's breakfast
    expect(ramadanNear("2026-03-19")).toBe(true)
    expect(ramadanNear("2026-03-20")).toBe(false)
    expect(ramadanNear("2026-12-08")).toBe(false)
  })

  test("the evening before the first fast follows tomorrow's announcement, which is not yet in force today", () => {
    const a = nearAnnouncement(DOC, "2026-02-18")
    expect(a?.id).toBe("6734")
    expect(inForce(a, "2026-02-18")).toBe(false)
    expect(inForce(a, "2026-02-19")).toBe(true)
    // So the eve itself keeps its usual dinner; only the next day has sahur.
    expect(hoursOn("kuzey", "2026-02-18", a)).toEqual(windows("kuzey", 3))
    expect(hoursOn("kuzey", "2026-02-19", a).sahur).toEqual([at(4, 30), at(6, 30)])
  })

  test("a date's own weekday picks the usual windows under the announced ones", () => {
    const a = nearAnnouncement(DOC, "2026-03-07")
    expect(hoursOn("kuzey", "2026-03-07", a)).toEqual({ ...windows("kuzey", SATURDAY), sahur: [at(4, 30), at(6, 30)], dinner: [at(16, 45), at(19, 45)] })
    expect(hoursOn("hisar", "2026-03-05", a)).toEqual(windows("hisar", THURSDAY))
  })

  test("no announcement at all: the usual hours", () => {
    expect(nearAnnouncement(null, "2026-03-05")).toBeUndefined()
    expect(hoursOn("kuzey", "2026-03-05", undefined)).toEqual(windows("kuzey", THURSDAY))
  })
})

test("the table is the data job's (job/ramadan.py)", () => {
  const py = readFileSync(new URL("../../../job/ramadan.py", import.meta.url), "utf8")
  const rows = [...py.matchAll(/^ {4}\d{4}: \("(\d{4}-\d{2}-\d{2})", "(\d{4}-\d{2}-\d{2})"\),$/gm)].map((m) => [m[1], m[2]])
  expect(rows.length).toBeGreaterThan(0)
  expect(RAMADAN).toEqual(rows)
})
