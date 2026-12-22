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
/** display_name: the name to show (job/dish_groups.json); "name" stays the menu's spelling, which favorites are keyed by. */
export type CatalogDish = Dish & { display_name?: string; name_en?: string; allergens?: string[]; first_served?: string; last_served?: string; times_served?: number }
// One entry per dish under its current id; a day file may use an older id,
// which "aliases" maps to it (the new site renumbered every dish in 2026-10).
// "keys" groups the spellings of one dish (lib/favorites.ts dishKey).
export type Catalog = { dishes: Record<string, CatalogDish>; aliases?: Record<string, string>; keys?: Record<string, string> }
/** gone_since: the day the university's calendar stopped listing the date before its end. */
export type AcademicEvent = { title: string; start: string; end: string; category?: string; url?: string; gone_since?: string }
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
/** prices.json: every price announcement the data job read, newest first. Students' prices are per meal,
 * staff and guests' per row of the announcement's table (its Turkish label as written); amounts in TRY.
 * An update the job could not read has a problem and no prices. */
export type PriceUpdate = {
  id: string
  url: string
  title: string
  date: string
  audience: "student" | "staff"
  from?: string
  prices?: { meal?: "breakfast" | "lunch" | "dinner"; group?: string; amount: number }[]
  problem?: string
}
/** A student price from before the oldest announcement, picked by hand: news, a report, a guide or a
 * blog, never dated on or after an announcement read for its meal (job/prices_earlier.json). approximate
 * is set when the source gives no date of the change: by, a date the price applied on; school_year, the
 * year in period, with from only ordering the rows. campus names the one campus a price is for, and
 * meal_named is false when the source does not name the meal (meal is then lunch by assumption). */
export type EarlierPrice = {
  meal: "breakfast" | "lunch" | "dinner"
  amount: number
  as_written: string
  from: string
  date_basis: "effective" | "decided" | "published" | "by" | "school_year"
  period?: string
  approximate?: true
  campus?: string
  meal_named?: false
  source: "news" | "report" | "guide" | "blog" | "archive"
  url: string
  published?: string
  quote: string
}
/** One table of the cafeteria home page's price box, as the data job first read it on first_seen. The page
 * gives no date; stated is one another university page gives for these amounts (job/prices_stated.json). */
export type SiteTable = {
  first_seen: string
  prices: NonNullable<PriceUpdate["prices"]>
  stated?: { from: string; url: string; quote: string }
}
/** The home page's tables: every one read per audience, newest first. */
export type PriceSite = { url: string; student: SiteTable[]; staff: SiteTable[] }
export type Prices = { source: string; updates: PriceUpdate[]; earlier?: EarlierPrice[]; site?: PriceSite }
/** ramadan.json: every Ramadan hours announcement the data job read, newest first. Times are
 * Istanbul "HH:MM"; ramadan is that Ramadan's first and last day of fasting (Diyanet). campuses as the
 * announcement names them, absent when it names none. One the job could not read has a problem and no hours. */
export type RamadanWindow = { start: string; end: string }
export type RamadanAnnouncement = {
  id: string
  url: string
  title: string
  date: string
  ramadan?: { first_day: string; last_day: string }
  hours?: { sahur: RamadanWindow; iftar: RamadanWindow; lunch?: RamadanWindow }
  campuses?: string[]
  kiosk_closes?: string
  sahur_package?: ("dinner" | "kiosk")[]
  problem?: string
}
export type Ramadan = { source: string; announcements: RamadanAnnouncement[] }
/** events.json: university events that end today or later, by start. Times are Istanbul
 * time with their offset ("2026-12-02T19:30:00+03:00"); a language is present only where
 * the calendar has the event in it, and end only where the calendar's end is not before the start. */
export type EventText = { tr?: string; en?: string }
export type CampusEvent = { title: EventText; start: string; end?: string; place?: string; url: EventText }
export type Events = { source: { tr: string; en: string }; events: CampusEvent[] }
/** status.json: the last data run that changed something or failed, and for each source whether it
 * worked. failed_runs (in a row) and failing_since are only on a failing source. */
export type Status = { run_at: string; run_url?: string; sources: Record<string, { ok: boolean; items?: number; error?: string; url?: string; failed_runs?: number; failing_since?: string }> }

/** all.json: every day's meals with current dish ids, the dish list, every screening. Made at deploy. */
export type All = { dishes: Record<string, CatalogDish>; days: Record<string, Day["meals"]>; screenings: Screening[]; keys?: Record<string, string> }

export const API = "/api/v2/" // beside the app on boun.app; `pnpm dev` proxies it

const cache = new Map<string, Promise<unknown>>()

/** How long a failed read stays cached. React renders again when the promise use() waits for fails,
 * and must be handed that same promise to reach the error boundary: a new one there means a new
 * request and more waiting, over and over. After this, the file is read again when asked for. */
export const KEEP_FAILED_MS = 1000
const failed = new Map<string, Promise<unknown>>()

/** Drop a failed read, unless the file was asked for again since. */
function forget(path: string, p: Promise<unknown>) {
  if (cache.get(path) === p) cache.delete(path)
}

/** Drop every failed read now, for a retry (ui/Load.tsx). */
export function forgetFailed() {
  failed.forEach((p, path) => forget(path, p))
  failed.clear()
}

// The dish groups, as dishes.json and all.json publish them ("keys"): a
// spelling key -> its group's key, for the spellings judged one dish
// (job/dish_groups.json) or joined to a group by the catalog build.
// lib/favorites.ts dishKey reads them. Until either file arrives, and with
// files written before the groups, every spelling is its own group.
let dishGroups = new Map<string, string>()

/** Learn the published groups; a file without them leaves the ones known. */
export function learnDishKeys(keys: Record<string, string> | undefined) {
  if (keys) dishGroups = new Map(Object.entries(keys))
}

/** The group key of a spelling key, when the published groups put it in a group. */
export const dishGroupOf = (spelling: string): string | undefined => dishGroups.get(spelling)

/** The parsed file, or null when it does not exist (a day without a menu). */
export function load<T>(path: string): Promise<T | null> {
  let p = cache.get(path) as Promise<T | null> | undefined
  if (!p) {
    p = fetch(API + path).then((r) => {
      if (r.status === 404) return null
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`)
      return r.json().then((doc: T) => {
        // Both carry the dish groups; dishKey needs them before any screen reads either file.
        if (path === "dishes.json" || path === "all.json") learnDishKeys((doc as Catalog | All).keys)
        return doc
      })
    })
    const read = p
    p.catch(() => {
      failed.set(path, read)
      setTimeout(() => forget(path, read), KEEP_FAILED_MS)
    })
    cache.set(path, p)
  }
  return p
}

export const day = (date: string) => load<Day>(`days/${date.slice(0, 4)}/${date}.json`)
export const cinema = (month: string) => load<Cinema>(`cinema/${month}.json`)
/** academic/index.json: the academic years that have a file, with their counts (made at deploy). */
export type AcademicYears = { years: { year: string; events: number }[] }
/** One academic year's dates, by its first year: 2026 -> academic/2026-2027.json, made at deploy from
 * academic.json, which holds every year since 2014 and is too large to load for a few dates. */
export const academicYear = (year: number) => load<Academic>(`academic/${year}-${year + 1}.json`)
export const academicYears = () => load<AcademicYears>("academic/index.json")
export const catalog = () => load<Catalog>("dishes.json")
export const all = () => load<All>("all.json")
export const status = () => load<Status>("status.json")
export const shuttle = () => load<Shuttle>("shuttle.json")
export const iett = () => load<Iett>("iett.json")
export const announcements = () => load<Announcements>("announcements.json")
export const prices = () => load<Prices>("prices.json")
export const ramadan = () => load<Ramadan>("ramadan.json")
export const events = () => load<Events>("events.json")

/** A dish's catalog entry, whichever of its ids a day file uses. */
export const entryOf = (c: Catalog, id: string): CatalogDish | undefined => c.dishes[c.aliases?.[id] ?? id]

/** The name to show: the English one in English when the catalog has it, else the dish group's
 * Turkish name ("Zeytinyağlı Taze Fasulye" for "Zy.Taze Fasulye"), else the university's own.
 * Day files carry neither; dayDishName takes them from the dish's catalog entry. */
export const dishName = (dish: { name: string; display_name?: string; name_en?: string }, lang: Prefs["lang"]): string =>
  (lang === "en" && dish.name_en) || dish.display_name || dish.name

/** dishName for a dish of a day file, with the names its catalog entry (entryOf) has. */
export function dayDishName(d: Day, cat: Catalog, id: string, lang: Prefs["lang"]): string {
  const entry = entryOf(cat, id)
  return dishName({ name: d.dishes[id]?.name ?? id, display_name: entry?.display_name, name_en: entry?.name_en }, lang)
}
