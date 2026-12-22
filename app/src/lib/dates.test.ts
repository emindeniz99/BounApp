// The menu and the hours belong to Istanbul's day. A phone set to another
// time zone, or a visit just after midnight UTC, must still get Istanbul's
// date, or the app shows yesterday's lunch.
import { expect, test } from "vitest"
import { addDays, dateRange, dayMonthYear, daysBetween, istanbul, minutesBetween, monthYear } from "./dates"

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

test("a date range names the month once, and the years only when it crosses one", () => {
  const range = (start: string, end: string, lang: "tr" | "en") => dateRange(start, end, lang)
  expect(range("2026-12-13", "2026-12-22", "tr")).toBe("13 – 22 Aralık")
  expect(range("2026-12-11", "2026-12-11", "en")).toBe("11 December")
  expect(range("2026-12-22", "2027-01-03", "tr")).toBe("22 Aralık 2026 – 3 Ocak 2027")
})

test("a past date can carry its year, as a list of them spans years", () => {
  const range = (start: string, end: string, lang: "tr" | "en") => dateRange(start, end, lang, true)
  // The coming dates and the past ones stand in one list: Intl closed the dash up only when it gave the year.
  expect(range("2025-12-13", "2025-12-22", "tr")).toBe("13 – 22 Aralık 2025")
  expect(range("2025-12-13", "2025-12-22", "en")).toBe("13 – 22 December 2025")
  expect(range("2025-12-11", "2025-12-11", "en")).toBe("11 December 2025")
})

test("minutes between two Istanbul readings cross midnight", () => {
  // The data ran at 23:50 and the student looks at 00:20 the next day: half an hour, not a day.
  expect(minutesBetween({ date: "2026-12-06", weekday: 0, minute: 23 * 60 + 50 }, { date: "2026-12-07", weekday: 1, minute: 20 })).toBe(30)
})
