// Which meals of a day have a menu, and what the screens say about one without.
// The hours are fixed and the menus are not: from 17 August to 17 September
// 2026 the cafeteria published lunch on weekdays and nothing else. A missing
// menu does not prove the cafeteria closed either (breakfast's menu comes from
// a feed of its own, and most public holidays had a menu), so a screen says
// what it knows: no menu.
import { use } from "react"
import type { Strings } from "../i18n"
import { type Catalog, catalog, day, dayDishes } from "../lib/api"
import { type Clock, addDays } from "../lib/dates"
import { type Day, MEALS, type Meal, type Serving, type Slot, serving } from "../lib/hours"

const last = new WeakMap<Catalog, string>()

/** The last day on a published menu: the catalog counts the days still to come too. "" without dishes. */
function lastPublished(cat: Catalog): string {
  let day = last.get(cat)
  if (day === undefined) {
    day = Object.values(cat.dishes).reduce((max, d) => ((d.last_served ?? "") > max ? d.last_served! : max), "")
    last.set(cat, day)
  }
  return day
}

/** Whether a day without a menu may still get one: it is not over, and no menu is out for it or any later day. */
export function notYet(cat: Catalog | null, date: string, today: string): boolean {
  const published = cat ? lastPublished(cat) : ""
  return published !== "" && date >= today && date > published
}

/** The meals of a day that have a menu; notYet when none has and the day may still get one. */
export type Menus = { meals: readonly Meal[]; notYet: boolean }

const quiet = new WeakMap<Promise<unknown>, Promise<unknown>>()

/** use(), with undefined instead of an error for a file out of reach. A file read again while the tab stays
 * open comes settled (lib/api.ts) and is used as it is: any promise made from it would suspend the screen,
 * which then shows its fallback for a moment. */
function readQuietly<T>(file: Promise<T>): T | undefined {
  if ((file as { status?: string }).status === "fulfilled") return use(file)
  if (!quiet.has(file)) quiet.set(file, file.catch(() => undefined))
  return use(quiet.get(file) as Promise<T | undefined>)
}

/** The catalog entries of one day's dishes: the day's small file, else the whole catalog, which a phone
 * that is offline may still hold. Suspends until they are here. */
export const dishesOf = (date: string): Catalog => readQuietly(dayDishes(date)) ?? use(catalog()) ?? { dishes: {} }

/** The menus of `date`, undefined when its file is out of reach: then nobody knows, and the usual hours
 * stand. Suspends until the file is here. */
export function menusOf(date: string, today: string): Menus | undefined {
  const d = readQuietly(day(date))
  if (d === undefined) return undefined
  return { meals: MEALS.filter((m) => d?.meals[m]), notYet: !d && notYet(readQuietly(catalog()) ?? null, date, today) }
}

/** Whether a meal has a menu, as far as anyone knows. Sahur never has one of its own (lib/ramadan.ts). */
export const hasMenu = (menus: Menus | undefined, slot: Slot): boolean => !menus || slot === "sahur" || menus.meals.includes(slot)

/** What to say when no meal with a menu is served now or next; undefined when one is. mealName: the name of
 * the meal the hours give. Bugün's hero and Kampüs's status line say the same. */
export function notServed(t: Strings, today: Day, state: Serving, menus: Menus | undefined, mealName: string): string | undefined {
  if (Object.keys(today).length === 0) return t.noService
  if (state.state !== "over" && hasMenu(menus, state.meal)) return undefined
  if (menus?.meals.length === 0) return menus.notYet ? t.notPublishedToday : t.noMenuToday
  return state.state === "over" ? t.over : t.noMealMenu(mealName)
}

/** What Bugün shows at one moment. */
export type Shown = {
  /** By the hours alone. */
  state: Serving
  menus: Menus | undefined
  /** The meal whose list opens: the one served now or next, else the next one with a menu, today or tomorrow. */
  open?: { date: string; meal: Meal }
  /** Tomorrow's menus, once nothing with a menu is left today. */
  tomorrow?: Menus
}

export function shownAt(now: Clock, windowsOn: (date: string) => Day, menusOn: (date: string) => Menus | undefined): Shown {
  const today = windowsOn(now.date)
  const state = serving(today, now.minute)
  const menus = menusOn(now.date)
  const served = state.state !== "over" && hasMenu(menus, state.meal)
  const first = (day: Day, of: Menus | undefined, after: number) => MEALS.find((m) => day[m] && day[m][0] > after && hasMenu(of, m))
  // Sahur has no menu of its own, so while it is served or next the day's first meal opens.
  const meal = served && state.meal !== "sahur" ? state.meal : first(today, menus, served ? -1 : now.minute)
  if (served || meal) return { state, menus, open: meal && { date: now.date, meal } }
  const date = addDays(now.date, 1)
  const tomorrow = menusOn(date)
  const next = first(windowsOn(date), tomorrow, -1)
  return { state, menus, open: next && { date, meal: next }, tomorrow }
}
