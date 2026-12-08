// İETT 59RK and 59HS in the shape the app shows: the direction a student
// rides from their campus, and the next planned departures from now.
// iett.json keeps İETT's timetable as the page gives it, by day type
// (weekday, Saturday, Sunday), in the order the trips run.
import type { IettDeparture, IettDirection, IettLine } from "./api"
import { minuteOf } from "./shuttle"

export type DayType = "weekday" | "saturday" | "sunday"

/** İETT's day type for a JavaScript weekday (0 Sunday). Holidays are not known here. */
export const dayType = (weekday: number): DayType => (weekday === 6 ? "saturday" : weekday === 0 ? "sunday" : "weekday")

const SARITEPE = "SARITEPE"

/** The terminal the student last chose to ride from wins while the line still
 * has it; otherwise, on Kilyos the bus home leaves Sarıtepe, and from every
 * other campus, the line's other end. */
export function pickDirection(line: IettLine, campus: string, chosenFrom?: string): IettDirection | undefined {
  const chosen = line.directions.find((d) => d.from === chosenFrom)
  if (chosen) return chosen
  const fromKilyos = campus === "kilyos"
  return line.directions.find((d) => d.from.includes(SARITEPE) === fromKilyos) ?? line.directions[0]
}

/** The way back: the direction that leaves from the other terminal. */
export const otherDirection = (line: IettLine, direction: IettDirection): IettDirection | undefined => line.directions.find((d) => d.from !== direction.from)

/** The terminal a direction runs to. */
export const towards = (line: IettLine, direction: IettDirection): string => line.terminals.find((t) => t !== direction.from) ?? ""

export type Planned = { minute: number; mark?: string }

/** A day's departures as minutes after that day's midnight, in the page's order;
 * a time earlier than the one before it is after midnight, so it counts from 24:00. */
export function plannedOn(direction: IettDirection, weekday: number): Planned[] {
  let lastMinute = -1
  let past = 0
  return direction.departures[dayType(weekday)].map((d: IettDeparture) => {
    let minute = minuteOf(d.time) + past
    if (minute < lastMinute) {
      past += 24 * 60
      minute += 24 * 60
    }
    lastMinute = minute
    return d.mark ? { minute, mark: d.mark } : { minute }
  })
}

export type NextBus = Planned & { in: number }

/** The next `count` planned departures today from `minute` on (one leaving this minute still counts). */
export function nextPlanned(direction: IettDirection, weekday: number, minute: number, count = 3): NextBus[] {
  return plannedOn(direction, weekday)
    .filter((d) => d.minute >= minute)
    .slice(0, count)
    .map((d) => ({ ...d, in: d.minute - minute }))
}

/** The notices İETT posted that the data job saw today; older ones may be long over. */
export const noticesOn = (line: IettLine, date: string): string[] => line.notices.filter((n) => n.seen_on === date).map((n) => n.text)

/** "BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ" → "Boğaziçi Üniversitesi Kampüsü": İETT writes names in capitals. */
export function titleCase(name: string): string {
  return name
    .toLocaleLowerCase("tr")
    .split(" ")
    .map((w) => w.charAt(0).toLocaleUpperCase("tr") + w.slice(1))
    .join(" ")
}
