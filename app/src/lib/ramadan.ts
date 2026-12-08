// Cafeteria hours during Ramadan (ramadan.json, read by the data job from the
// cafeteria's Ramadan hours announcements). The cafeteria serves no separate
// menu: it adds a sahur window before dawn and moves dinner to its evening
// window, "Akşam ve İftar". The windows apply only on a day of the Ramadan the
// announcement is for, and only when the job read them; otherwise the usual
// hours stand, with the announcement's link beside them.
import type { Ramadan, RamadanAnnouncement } from "./api"
import { addDays, weekdayOf } from "./dates"
import { type Day, campus as campusOf, windows } from "./hours"

/** Diyanet's Ramadan days: the first and the last day of fasting. The same table as
 * job/ramadan.py RAMADAN (ramadan.test.ts checks); here so that the app knows without
 * a download whether a day can have other hours at all. */
export const RAMADAN: readonly (readonly [first: string, last: string])[] = [
  ["2024-03-11", "2024-04-09"],
  ["2025-03-01", "2025-03-29"],
  ["2026-02-19", "2026-03-19"],
  ["2027-02-08", "2027-03-08"],
  ["2028-01-28", "2028-02-25"],
  ["2029-01-16", "2029-02-13"],
  ["2030-01-05", "2030-02-03"],
  ["2030-12-26", "2031-01-23"],
]

export const isRamadan = (date: string) => RAMADAN.some(([first, last]) => first <= date && date <= last)

/** Whether a screen needs ramadan.json on `date`: a day of Ramadan, or the evening before the first
 * fast, when the next day's sahur is the next thing the cafeteria serves. The rest of the year
 * nothing waits for the file. */
export const ramadanNear = (date: string) => isRamadan(date) || isRamadan(addDays(date, 1))

/** The announcement in force on a day: the newest one for the Ramadan that holds it. */
export function ramadanAnnouncement(doc: Ramadan | null, date: string): RamadanAnnouncement | undefined {
  return doc?.announcements.find((a) => inForce(a, date))
}

/** The announcement a screen follows on `date`: the one for this Ramadan, or on the evening before
 * the first fast, the one for tomorrow's. */
export function nearAnnouncement(doc: Ramadan | null, date: string): RamadanAnnouncement | undefined {
  return ramadanAnnouncement(doc, date) ?? ramadanAnnouncement(doc, addDays(date, 1))
}

/** Whether `date` is a day of the Ramadan that `a` is for. */
export function inForce(a: RamadanAnnouncement | undefined, date: string): a is RamadanAnnouncement {
  return !!a?.ramadan && a.ramadan.first_day <= date && date <= a.ramadan.last_day
}

const minute = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
const span = (w: { start: string; end: string }) => [minute(w.start), minute(w.end)] as const

/** Whether the announced windows are a campus's: the campuses it names, or, when it names none,
 * every campus that serves dinner that day (Hisar serves lunch only). */
function covers(a: RamadanAnnouncement, campus: string, usual: Day): boolean {
  if (!a.campuses) return usual.dinner !== undefined
  return a.campuses.includes(campusOf(campus).name.tr)
}

/** A campus's windows on `date` under announcement `a`: sahur added, dinner moved to the evening
 * window, lunch only if the announcement gives it. Undefined when its hours do not apply. */
export function ramadanDay(usual: Day, a: RamadanAnnouncement | undefined, campus: string, date: string): Day | undefined {
  if (!inForce(a, date) || !a.hours || !covers(a, campus, usual)) return undefined
  const { sahur, iftar, lunch } = a.hours
  return { ...usual, sahur: span(sahur), dinner: span(iftar), ...(lunch && { lunch: span(lunch) }) }
}

/** A campus's windows on `date`: the announced ones where `a` applies (ramadanDay), the usual ones otherwise. */
export function hoursOn(campus: string, date: string, a: RamadanAnnouncement | undefined): Day {
  const usual = windows(campus, weekdayOf(date))
  return ramadanDay(usual, a, campus, date) ?? usual
}
