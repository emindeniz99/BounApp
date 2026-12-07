// The Kampüs tab's data in the shape it shows: academic dates split around
// today, and SineBU screenings grouped by day.
import type { AcademicEvent, Screening } from "./api"

export type Calendar = { ongoing: AcademicEvent[]; upcoming: AcademicEvent[]; past: AcademicEvent[] }

/**
 * Dates still to start (soonest first), dates under way (ending soonest
 * first) and dates over (latest first). A date starting today counts as
 * upcoming, so its countdown says "today", as on the Bugün tab.
 */
export function splitCalendar(events: readonly AcademicEvent[], today: string): Calendar {
  const byStart = [...events].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
  return {
    upcoming: byStart.filter((e) => e.start >= today),
    ongoing: byStart.filter((e) => e.start < today && e.end >= today).sort((a, b) => a.end.localeCompare(b.end)),
    past: byStart.filter((e) => e.start < today && e.end < today).reverse(),
  }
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
