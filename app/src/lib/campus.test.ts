// The Kampüs tab tells a student how many days are left before a deadline
// and which film is on which evening. A date sorted into the wrong group
// hides a deadline still to come, or counts down to one already over.
import { describe, expect, test } from "vitest"
import type { AcademicEvent } from "./api"
import { nextMonth, screeningDays, splitCalendar } from "./campus"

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
