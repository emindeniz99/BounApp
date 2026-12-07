// The Kampüs tab's data in the shape it shows: academic dates split around
// today, and SineBU screenings grouped by day.
import type { AcademicEvent, CampusEvent, EventText, Screening } from "./api"
import type { Clock } from "./dates"

export type Calendar = { ongoing: AcademicEvent[]; upcoming: AcademicEvent[]; past: AcademicEvent[] }

/**
 * Dates still to start (soonest first), dates under way (ending soonest
 * first) and dates over (the one that ended last first: academic.json keeps
 * every past date, so the list grows by the year). A date starting today
 * counts as upcoming, so its countdown says "today", as on the Bugün tab.
 */
export function splitCalendar(events: readonly AcademicEvent[], today: string): Calendar {
  const byStart = [...events].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
  return {
    upcoming: byStart.filter((e) => e.start >= today),
    ongoing: byStart.filter((e) => e.start < today && e.end >= today).sort((a, b) => a.end.localeCompare(b.end)),
    past: byStart.filter((e) => e.start < today && e.end < today).sort((a, b) => b.end.localeCompare(a.end) || b.start.localeCompare(a.start)),
  }
}

/** The academic year a date belongs to, by its start: 2025 from 2025-09-01 to 2026-08-31 (job/academic_backfill.py's academic_year). */
export const academicYear = (e: AcademicEvent): number => Number(e.start.slice(0, 4)) - (e.start.slice(5, 7) < "09" ? 1 : 0)

/** Dates grouped by academic year in the order they come (past dates: the latest year first). */
export function byAcademicYear(events: readonly AcademicEvent[]): { year: number; events: AcademicEvent[] }[] {
  const years = new Map<number, AcademicEvent[]>()
  for (const e of events) {
    const list = years.get(academicYear(e))
    if (list) list.push(e)
    else years.set(academicYear(e), [e])
  }
  return [...years].map(([year, events]) => ({ year, events }))
}

export type ScreeningDay = { date: string; screenings: Screening[] }

/** Screenings by day, days and times in order. A screening without a time comes first on its day. */
export function screeningDays(screenings: readonly Screening[]): ScreeningDay[] {
  const days = new Map<string, Screening[]>()
  const sorted = [...screenings].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""))
  for (const s of sorted) {
    const list = days.get(s.date)
    if (list) list.push(s)
    else days.set(s.date, [s])
  }
  return [...days].map(([date, screenings]) => ({ date, screenings }))
}

/** "2026-12" → "2027-01". */
export function nextMonth(month: string): string {
  const [year, m] = month.split("-").map(Number) as [number, number]
  return m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`
}

/** Events not over yet, soonest first. An event without an end lasts until the end of its start day. */
export function upcomingEvents(events: readonly CampusEvent[], now: Clock): CampusEvent[] {
  const hhmm = `${String(Math.floor(now.minute / 60)).padStart(2, "0")}:${String(now.minute % 60).padStart(2, "0")}`
  const at = `${now.date}T${hhmm}` // every time in events.json is Istanbul time, so the strings compare
  return events
    .filter((e) => (e.end ?? `${e.start.slice(0, 10)}T23:59`).slice(0, 16) > at)
    .sort((a, b) => a.start.localeCompare(b.start))
}

/** The text in the reader's language when the calendar has it, else in the other one. */
export const inLang = (text: EventText, lang: "tr" | "en"): string => (text[lang] ?? text.tr ?? text.en) as string
