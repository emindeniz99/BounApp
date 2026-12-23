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

const formats = new Map<string, Intl.DateTimeFormat>()

/** The formatter of a date (midday UTC) in a language, made once for each set of options: making one takes
 * a slow phone about 2 ms, and Menü's first paint writes 40 dates, SineBU's archive 270. */
export function dateFormat(lang: "tr" | "en", options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = lang + JSON.stringify(options)
  let format = formats.get(key)
  if (!format) formats.set(key, (format = new Intl.DateTimeFormat(lang === "tr" ? "tr-TR" : "en-GB", { ...options, timeZone: "UTC" })))
  return format
}

const midday = (date: string) => new Date(`${date}T12:00:00Z`)

/** "Pazartesi, 7 Aralık" / "Monday 7 December". */
export function longDate(date: string, lang: "tr" | "en"): string {
  return dateFormat(lang, { weekday: "long", day: "numeric", month: "long" }).format(midday(date))
}

/** "7 Aralık 2019": a day that may lie in another year. */
export function dayMonthYear(date: string, lang: "tr" | "en"): string {
  return dateFormat(lang, { day: "numeric", month: "long", year: "numeric" }).format(midday(date))
}

/** "Eylül 2025": enough to say since when, without a weekday nobody needs. */
export function monthYear(date: string, lang: "tr" | "en"): string {
  return dateFormat(lang, { month: "long", year: "numeric" }).format(midday(date))
}

/** "Eyl 2025" / "Sep 2025": a month in a narrow column. */
export function shortMonthYear(date: string, lang: "tr" | "en"): string {
  return dateFormat(lang, { month: "short", year: "numeric" }).format(midday(date))
}

/** "13 – 22 Aralık", "30 Kasım – 11 Aralık", or one date when the range is one day; with year, "13 – 22 Aralık 2026". */
export function dateRange(start: string, end: string, lang: "tr" | "en", year = false): string {
  const format = dateFormat(lang, { day: "numeric", month: "long", ...(year && { year: "numeric" }) })
  // Intl puts thin spaces, plain ones or none around the dash, by language and by what the range names.
  return format.formatRange(midday(start), midday(end)).replace(/\s*–\s*/, " – ")
}

/** Minutes from one Istanbul clock reading to a later one. */
export function minutesBetween(from: Clock, to: Clock): number {
  return daysBetween(from.date, to.date) * 1440 + to.minute - from.minute
}
