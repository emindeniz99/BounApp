// The menu and the hours belong to Istanbul's day. A phone set to another
// time zone, or a visit just after midnight UTC, must still get Istanbul's
// date, or the app shows yesterday's lunch.
import { expect, test } from "vitest"
import { addDays, dayMonthYear, daysBetween, istanbul, monthYear } from "./dates"

test("22:30 UTC is already the next day in Istanbul, at 01:30", () => {
  expect(istanbul(new Date("2026-12-07T22:30:00Z"))).toEqual({ date: "2026-12-08", weekday: 2, minute: 90 })
})

test("09:40 UTC is 12:40 in Istanbul on the same day", () => {
  expect(istanbul(new Date("2026-12-07T09:40:00Z"))).toEqual({ date: "2026-12-07", weekday: 1, minute: 760 })
})

test("day arithmetic crosses months and years", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
  expect(addDays("2026-03-01", -1)).toBe("2026-02-28")
  expect(daysBetween("2026-12-07", "2026-12-13")).toBe(6)
})

test("a month is read on its own day, whatever the phone's time zone", () => {
  // Read as local midnight, 2025-09-01 would be August west of UTC.
  expect(monthYear("2025-09-01", "tr")).toBe("Eylül 2025")
  expect(monthYear("2025-09-01", "en")).toBe("September 2025")
  expect(dayMonthYear("2019-01-01", "tr")).toBe("1 Ocak 2019")
})
