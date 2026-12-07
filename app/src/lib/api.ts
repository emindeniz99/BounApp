// Reading /api/v2 (the data branch, published with the site). Each file is
// fetched once per visit; React's use() reads the cached promise, so a
// screen suspends until its file arrives and the skeleton shows meanwhile.
import type { Prefs } from "./prefs"

export type Category = "soup" | "main" | "side" | "extra"
export type Variant = "standard" | "vegan" | "package" | "vegetarian"

export type Dish = { name: string; category: Category; kcal?: number; ingredients?: string[]; url?: string }
export type Day = {
  date: string
  origin: string
  meals: Partial<Record<"breakfast" | "lunch" | "dinner", Partial<Record<Variant, string[]>>>>
  dishes: Record<string, Dish>
}
export type CatalogDish = Dish & { name_en?: string; allergens?: string[]; first_served?: string; last_served?: string; times_served?: number }
// One entry per dish under its current id; a day file may use an older id,
// which "aliases" maps to it (the new site renumbered every dish in 2026-10).
export type Catalog = { dishes: Record<string, CatalogDish>; aliases?: Record<string, string> }
export type AcademicEvent = { title: string; start: string; end: string; category?: string; url?: string }
export type Academic = { events: AcademicEvent[] }
export type Screening = { date: string; time?: string; title: string; minutes?: number }
export type Cinema = { month: string; screenings: Screening[] }
/** shuttle.json: mekik routes, the university's wording in both languages; times are Istanbul time. */
export type ShuttleText = { tr: string; en: string }
export type ShuttleDeparture = { time: string; days?: number[] }
export type ShuttleRing = { start: string; end: string; every_minutes: number; text: ShuttleText }
export type ShuttleRoute = {
  id: number
  name: ShuttleText
  url: ShuttleText
  stops: { role: "departure" | "intermediate" | "arrival"; name: ShuttleText }[]
  departures: ShuttleDeparture[]
  rings?: ShuttleRing[]
}
export type Shuttle = { source: string; read_on: string; routes: ShuttleRoute[] }
/** iett.json: İETT lines 59RK and 59HS, planned departures from each end by day type, in İETT's
 * capitals; Istanbul time. A notice carries the day the data job last saw it. */
export type IettDeparture = { time: string; mark?: string }
export type IettDirection = { from: string; departures: Record<"weekday" | "saturday" | "sunday", IettDeparture[]> }
export type IettLine = {
  code: string
  url: string
  terminals: string[]
  directions: IettDirection[]
  marks?: Record<string, string>
  notices: { text: string; seen_on: string }[]
}
export type Iett = { source: string; read_on: string; lines: IettLine[] }
/** A cafeteria announcement; first_seen is the day the data job first read it. */
export type Announcement = { id: string; url: string; title: string; date: string; body: string; first_seen: string }
/** announcements.json: newest first; prices names the newest price announcement per audience. */
export type Announcements = { announcements: Announcement[]; prices?: { student?: string; staff?: string } }
/** events.json: university events that end today or later, by start. Times are Istanbul
 * time with their offset ("2026-12-02T19:30:00+03:00"); a language is present only where
 * the calendar has the event in it, and end only where the calendar's end is not before the start. */
export type EventText = { tr?: string; en?: string }
export type CampusEvent = { title: EventText; start: string; end?: string; place?: string; url: EventText }
export type Events = { source: { tr: string; en: string }; events: CampusEvent[] }
/** status.json: the last data run, and for each source whether it worked. */
export type Status = { run_at: string; run_url?: string; sources: Record<string, { ok: boolean; items?: number; error?: string; url?: string }> }

/** all.json: every day's meals with current dish ids, the dish list, every screening. Made at deploy. */
export type All = { dishes: Record<string, CatalogDish>; days: Record<string, Day["meals"]>; screenings: Screening[] }

export const API = "/api/v2/" // beside the app on boun.app; `pnpm dev` proxies it

const cache = new Map<string, Promise<unknown>>()

/** The parsed file, or null when it does not exist (a day without a menu). */
export function load<T>(path: string): Promise<T | null> {
  let p = cache.get(path) as Promise<T | null> | undefined
  if (!p) {
    p = fetch(API + path).then((r) => {
      if (r.status === 404) return null
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`)
      return r.json() as Promise<T>
    })
    p.catch(() => cache.delete(path)) // a failed read may work on the next try
    cache.set(path, p)
  }
  return p
}

export const day = (date: string) => load<Day>(`days/${date.slice(0, 4)}/${date}.json`)
export const cinema = (month: string) => load<Cinema>(`cinema/${month}.json`)
export const academic = () => load<Academic>("academic.json")
export const catalog = () => load<Catalog>("dishes.json")
export const all = () => load<All>("all.json")
export const status = () => load<Status>("status.json")
export const shuttle = () => load<Shuttle>("shuttle.json")
export const iett = () => load<Iett>("iett.json")
export const announcements = () => load<Announcements>("announcements.json")
export const events = () => load<Events>("events.json")

/** A dish's catalog entry, whichever of its ids a day file uses. */
export const entryOf = (c: Catalog, id: string): CatalogDish | undefined => c.dishes[c.aliases?.[id] ?? id]

/** The name to show: the English one in English when the catalog has it, else the university's own.
 * Day files carry no English names; pass name_en from the dish's catalog entry (entryOf). */
export const dishName = (dish: { name: string; name_en?: string }, lang: Prefs["lang"]): string =>
  (lang === "en" && dish.name_en) || dish.name

/** A meal's dish ids for a variant. Breakfast has only the standard list. */
export function dishIds(d: Day, meal: keyof Day["meals"], variant: Variant): string[] {
  const m = d.meals[meal]
  return m?.[variant] ?? m?.standard ?? []
}
