// Reading /api/v2 (the data branch, published with the site). Each file is
// kept for the visit; React's use() reads the cached promise, so a screen
// suspends until its file arrives and the skeleton shows meanwhile. A tab can
// stay open for days, so a file on screen is read again once it is old, behind
// the copy shown, and useNow() renders the screens again with the answer.
import { istanbul } from "./dates"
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

/** at: when the answer came, 0 for the worker's offline copy, missing while there is none. asked: the last request. */
type Entry = { p: Promise<unknown>; asked: number; at?: number; none?: boolean }
const cache = new Map<string, Entry>()

/** How old an answer on screen may get before the file is read again: a menu can be corrected during the day. */
export const FRESH_MS = 15 * 60_000
/** The same for a missing file (404): a day's menu may be out any minute. */
export const MISSING_MS = 5 * 60_000
/** The same for the large files (60 to 140 kB each, compressed), which hold the past and change little. */
export const LARGE_MS = 6 * 60 * 60_000
const LARGE = new Set(["all.json", "dishes.json", "films.json"])
/** A refresh that failed, or got the worker's offline copy, is tried again after this. */
export const RETRY_MS = 60_000

/** How long a failed read stays cached. React renders again when the promise use() waits for fails,
 * and must be handed that same promise to reach the error boundary: a new one there means a new
 * request and more waiting, over and over. After this, the file is read again when asked for. */
export const KEEP_FAILED_MS = 1000
const failed = new Map<string, Promise<unknown>>()

/** Drop a failed read, unless the file was asked for again since. */
function forget(path: string, p: Promise<unknown>) {
  if (cache.get(path)?.p === p) cache.delete(path)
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

/** Learn the published groups; a file without them leaves the ones known, and a day's file has only its own dishes'. */
export function learnDishKeys(keys: Record<string, string> | undefined, some = false) {
  if (keys) dishGroups = new Map([...(some ? dishGroups : []), ...Object.entries(keys)])
}

/** The group key of a spelling key, when the published groups put it in a group. */
export const dishGroupOf = (spelling: string): string | undefined => dishGroups.get(spelling)

/** A promise marked the way React's use() reads a settled one, so it renders at once instead of suspending. */
export const settled = <T>(value: T): Promise<T> => Object.assign(Promise.resolve(value), { status: "fulfilled", value })

const listeners = new Set<() => void>()
let version = 0
/** For useSyncExternalStore (useNow): told when a file on screen was read again. */
export function onRefresh(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const refreshes = () => version

declare global {
  /** The requests index.html sent before this code was here, by file. Each answer can be read once. */
  var opening: Record<string, Promise<Response>> | undefined
}

/** Reads the file into the entry: null when it does not exist. again: ask the server even if the
 * browser's own copy (up to 10 minutes old) would do. */
async function read(path: string, entry: Entry, again: boolean): Promise<unknown> {
  const sent = globalThis.opening?.[path]
  delete globalThis.opening?.[path]
  const r = await (again ? fetch(API + path, { cache: "no-cache" }) : (sent ?? fetch(API + path)))
  if (!r.ok && r.status !== 404) throw new Error(`${path}: HTTP ${r.status}`)
  const doc = r.ok ? await r.json() : null
  // These carry the dish groups; dishKey needs them before any screen reads the file.
  if (doc && (path === "all.json" || path.startsWith("dishes"))) learnDishKeys((doc as Catalog | All).keys, path.startsWith("dishes/"))
  entry.at = r.headers.has("X-From-Cache") ? 0 : Date.now() // the header: sw.js, when the network gave no answer
  entry.none = doc === null
  return doc
}

/** Whether the answer is old enough to read the file again. A past day's file, read after that day, is final. */
function old(path: string, { at, none }: Entry, now: number): boolean {
  if (at === undefined) return false
  const date = /^days\/\d+\/(.+)\.json$/.exec(path)?.[1]
  if (date && date < istanbul(new Date(at)).date) return false
  return now - at >= (none ? MISSING_MS : LARGE.has(path) ? LARGE_MS : FRESH_MS)
}

/** Reads the file again behind the copy shown, which stays until the answer comes, and stays if none does. */
function refresh(path: string, shown: Entry, now: number) {
  shown.asked = now
  const next: Entry = { p: shown.p, asked: now }
  read(path, next, true).then(
    (doc) => {
      if (!next.at || cache.get(path) !== shown) return
      // A day's menu can be withdrawn; any other file that goes missing is a deploy that failed to make it.
      if (next.none && !shown.none && !path.startsWith("days/")) return
      next.p = settled(doc)
      cache.set(path, next)
      if (next.none && shown.none) return
      version++
      listeners.forEach((l) => l())
    },
    () => undefined,
  )
}

/** The parsed file, or null when it does not exist (a day without a menu). */
export function load<T>(path: string): Promise<T | null> {
  const now = Date.now()
  const have = cache.get(path)
  if (have) {
    const hidden = globalThis.document?.visibilityState === "hidden" // nobody is reading
    // "No menu for this day" is a claim, not something to keep reading: an old one is dropped, so
    // a phone that wakes the next day asks, or says that it cannot, before it says that again.
    const drop = have.none && path.startsWith("days/") && now - have.at! >= FRESH_MS
    if (hidden || !old(path, have, now)) return have.p as Promise<T | null>
    if (!drop) {
      if (now - have.asked >= RETRY_MS) refresh(path, have, now)
      return have.p as Promise<T | null>
    }
  }
  const entry: Entry = { p: Promise.resolve(), asked: now }
  const p = (entry.p = read(path, entry, Boolean(have)))
  p.then(
    // so a screen opened after the file arrived renders at once (settled)
    (value) => Object.assign(p, { status: "fulfilled", value }),
    () => {
      failed.set(path, p)
      setTimeout(() => forget(path, p), KEEP_FAILED_MS)
    },
  )
  cache.set(path, entry)
  return p as Promise<T | null>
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
/** dishes.json's part for one day's dishes, made at deploy: 3 kB instead of 67. null for a day without a
 * menu, and where the deploy could not make it: then the whole catalog has the dishes (ui/menus.ts dishesOf). */
export const dayDishes = (date: string) => load<Catalog>(`dishes/${date.slice(0, 4)}/${date}.json`)
export const all = () => load<All>("all.json")
/** all.json's screenings alone, 10 kB instead of 137; null where the deploy could not make it. */
export const screenings = () => load<Pick<All, "screenings">>("screenings.json")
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
