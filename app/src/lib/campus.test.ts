// The Kampüs tab tells a student how many days are left before a deadline
// and which film is on which evening. A date sorted into the wrong group
// hides a deadline still to come, or counts down to one already over.
import { describe, expect, test } from "vitest"
import type { AcademicEvent, CampusEvent } from "./api"
import { byAcademicYear, inLang, nextMonth, screeningDays, splitCalendar, upcomingEvents } from "./campus"

const TODAY = "2026-12-07"
const ev = (title: string, start: string, end = start): AcademicEvent => ({ title, start, end })

describe("splitCalendar", () => {
  const events = [
    ev("finals", "2026-12-13", "2026-12-22"),
    ev("course evaluation", "2026-11-30", "2026-12-11"),
    ev("last day of classes", "2026-12-11"),
    ev("add-drop", "2026-11-20", "2026-11-27"),
    ev("starts today", TODAY, "2026-12-25"),
    ev("registration", "2026-11-25", TODAY),
    ev("holiday", "2026-11-02"),
  ]
  const { upcoming, ongoing, past } = splitCalendar(events, TODAY)

  test("upcoming dates come soonest first, and one starting today is among them", () => {
    expect(upcoming.map((e) => e.title)).toEqual(["starts today", "last day of classes", "finals"])
  })

  test("a period that began before today and has not ended is under way, ending soonest first", () => {
    // registration ends today, so it is still open; course evaluation ends on the 11th.
    expect(ongoing.map((e) => e.title)).toEqual(["registration", "course evaluation"])
  })

  test("dates that are over come latest first, so the most recent sits on top", () => {
    expect(past.map((e) => e.title)).toEqual(["add-drop", "holiday"])
  })

  test("a long period that ended last sits above a short date that ended before it", () => {
    // academic.json keeps past dates for years; the term that just closed must not sink under its own deadlines.
    const term = ev("fall term", "2026-09-21", "2026-12-04")
    const { past } = splitCalendar([ev("add-drop", "2026-09-28", "2026-10-02"), term, ev("midterms", "2026-11-09", "2026-11-13")], TODAY)
    expect(past.map((e) => e.title)).toEqual(["fall term", "midterms", "add-drop"])
  })

  test("past dates fold by academic year, which starts in September, the latest year first", () => {
    // academic.json goes back to 2014: a dozen folds of about 150 dates, not one list of 2000.
    const past = [ev("fall registration", "2026-09-15"), ev("summer finals", "2026-08-13"), ev("spring start", "2026-02-16"), ev("fall 2025", "2025-09-22")]
    expect(byAcademicYear(past).map(({ year, events }) => [year, events.map((e) => e.title)])).toEqual([
      [2026, ["fall registration"]],
      [2025, ["summer finals", "spring start", "fall 2025"]],
    ])
  })

  test("every date lands in exactly one group", () => {
    expect(upcoming.length + ongoing.length + past.length).toBe(events.length)
  })
})

describe("screeningDays", () => {
  test("groups by day, with the days and each day's times in order", () => {
    const days = screeningDays([
      { date: "2026-12-09", time: "19:00", title: "C" },
      { date: "2026-12-07", time: "21:30", title: "B" },
      { date: "2026-12-07", time: "16:15", title: "A" },
      { date: "2026-12-09", title: "no time" },
    ])
    expect(days.map((d) => [d.date, d.screenings.map((s) => s.title)])).toEqual([
      ["2026-12-07", ["A", "B"]],
      ["2026-12-09", ["no time", "C"]],
    ])
  })

  test("no screenings, no days", () => {
    expect(screeningDays([])).toEqual([])
  })
})

describe("nextMonth", () => {
  test("December rolls over into January of the next year", () => {
    expect(nextMonth("2026-12")).toBe("2027-01")
  })

  test("keeps the two-digit month the cinema file names use", () => {
    expect(nextMonth("2026-09")).toBe("2026-10")
  })
})

describe("upcomingEvents", () => {
  // A concert is worth showing until it ends, and not a minute after:
  // one already over would send a student to an empty hall.
  const concert = (title: string, start: string, end?: string): CampusEvent => ({
    title: { tr: title },
    start: `${start}:00+03:00`,
    ...(end ? { end: `${end}:00+03:00` } : {}),
    url: { tr: `https://takvim.bogazici.edu.tr/tr/events/bu/${title}/1` },
  })
  const list = [
    concert("next week", "2026-12-16T19:30", "2026-12-16T21:00"),
    concert("tonight", "2026-12-09T19:30", "2026-12-09T21:00"),
    concert("this morning", "2026-12-09T09:00", "2026-12-09T12:00"),
    concert("no end", "2026-12-09T10:00"),
    concert("last week", "2026-12-02T19:30", "2026-12-02T21:00"),
  ]
  const at = (minute: number) => upcomingEvents(list, { date: "2026-12-09", weekday: 3, minute }).map((e) => e.title.tr)

  test("an event stays until its end and goes once it is over, soonest first", () => {
    expect(at(11 * 60)).toEqual(["this morning", "no end", "tonight", "next week"])
    expect(at(12 * 60)).toEqual(["no end", "tonight", "next week"])
  })

  test("an event without an end lasts its start day", () => {
    expect(at(23 * 60 + 58)).toContain("no end")
    expect(upcomingEvents(list, { date: "2026-12-10", weekday: 4, minute: 0 }).map((e) => e.title.tr)).toEqual(["next week"])
  })

  test("a title falls back to the language the calendar has", () => {
    expect(inLang({ tr: "Klasik Müzik Konseri", en: "Classical Music Concert" }, "en")).toBe("Classical Music Concert")
    expect(inLang({ tr: "Romantik İzler" }, "en")).toBe("Romantik İzler")
    expect(inLang({ en: "Graduation Ceremony" }, "tr")).toBe("Graduation Ceremony")
  })
})
