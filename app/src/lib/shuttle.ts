// Mekik (inter-campus shuttle) departures in the shape the app shows: which
// buses leave today on a route, and the next few from now. shuttle.json keeps
// the university's pages as they are: a departure with `days` runs on those
// ISO weekdays only, one without runs on any day the page does not rule out.
import type { Shuttle, ShuttleDeparture, ShuttleRoute } from "./api"

/** "08:35" → 515, minutes after midnight. */
export function minuteOf(time: string): number {
  const [h, m] = time.split(":").map(Number) as [number, number]
  return h * 60 + m
}

/** JavaScript's weekday (0 Sunday) as ISO's (7 Sunday), the numbers shuttle.json uses. */
const iso = (weekday: number) => weekday || 7

export function runsOn(d: ShuttleDeparture, weekday: number): boolean {
  return !d.days || d.days.includes(iso(weekday))
}

/** Departure minutes on a day with this weekday, in order. */
export function departuresOn(route: ShuttleRoute, weekday: number): number[] {
  return [...new Set(route.departures.filter((d) => runsOn(d, weekday)).map((d) => minuteOf(d.time)))].sort((a, b) => a - b)
}

export type Next = { minute: number; in: number }

/** The next `count` departures today from `minute` on (a bus leaving this minute still counts). */
export function nextDepartures(route: ShuttleRoute, weekday: number, minute: number, count = 3): Next[] {
  return departuresOn(route, weekday)
    .filter((m) => m >= minute)
    .slice(0, count)
    .map((m) => ({ minute: m, in: m - minute }))
}

/**
 * The route to show: the one the student picked, else the first that leaves
 * from their campus (its first stop starts with the campus's name), else the first.
 */
export function pickRoute(data: Shuttle, chosen: number | null, campusName: string): ShuttleRoute | undefined {
  return (
    data.routes.find((r) => r.id === chosen) ??
    data.routes.find((r) => r.stops[0]?.name.tr.toLocaleLowerCase("tr").startsWith(`${campusName.toLocaleLowerCase("tr")} `)) ??
    data.routes[0]
  )
}

/** "Pzt–Cum" for consecutive days, "Cmt, Paz" otherwise, in the phone's language. */
export function dayNames(days: readonly number[], lang: "tr" | "en"): string {
  // 2024-01-01 was a Monday, ISO day 1.
  const name = (d: number) => new Date(Date.UTC(2024, 0, d)).toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB", { weekday: "short", timeZone: "UTC" })
  const sorted = [...days].sort((a, b) => a - b)
  const consecutive = sorted.every((d, i) => i === 0 || d === sorted[i - 1]! + 1)
  return consecutive && sorted.length > 2 ? `${name(sorted[0]!)}–${name(sorted.at(-1)!)}` : sorted.map(name).join(", ")
}
