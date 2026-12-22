// Istanbul time for any phone. A visiting student's phone may run on another
// time zone, but the cafeteria opens on Istanbul's clock. Turkey has kept
// UTC+3 all year since 2016.
const OFFSET = 3 * 60 * 60 * 1000

export type Clock = { date: string; weekday: number; minute: number }

export function istanbul(now: Date): Clock {
  const d = new Date(now.getTime() + OFFSET)
  return {
    date: d.toISOString().slice(0, 10),
    weekday: d.getUTCDay(),
    minute: d.getUTCHours() * 60 + d.getUTCMinutes(),
  }
}

/** ISO date `n` days after `date`. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Whole days from `from` to `to` (both ISO dates). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay()
}

/** "Pazartesi, 7 Aralık" / "Monday 7 December". */
export function longDate(date: string, lang: "tr" | "en"): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  })
}

/** "7 Aralık 2019": a day that may lie in another year. */
export function dayMonthYear(date: string, lang: "tr" | "en"): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
}

/** "Eylül 2025": enough to say since when, without a weekday nobody needs. */
export function monthYear(date: string, lang: "tr" | "en"): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
}

/** "Eyl 2025" / "Sep 2025": a month in a narrow column. */
export function shortMonthYear(date: string, lang: "tr" | "en"): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
}

/** "13 – 22 Aralık", "30 Kasım – 11 Aralık", or one date when the range is one day; with year, "13 – 22 Aralık 2026". */
export function dateRange(start: string, end: string, lang: "tr" | "en", year = false): string {
  const format = new Intl.DateTimeFormat(lang === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "long", ...(year && { year: "numeric" }), timeZone: "UTC" })
  // Intl puts thin spaces, plain ones or none around the dash, by language and by what the range names.
  return format.formatRange(new Date(`${start}T12:00:00Z`), new Date(`${end}T12:00:00Z`)).replace(/\s*–\s*/, " – ")
}

/** Minutes from one Istanbul clock reading to a later one. */
export function minutesBetween(from: Clock, to: Clock): number {
  return daysBetween(from.date, to.date) * 1440 + to.minute - from.minute
}
