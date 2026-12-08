// What a student chooses stays on the phone (localStorage), never on a server.
import { useSyncExternalStore } from "react"
import { type Filters, NO_FILTERS } from "./filters"

export type Prefs = {
  lang: "tr" | "en"
  theme: "light" | "dark" | null // null: follow the phone
  campus: string
  favorites: string[]
  shuttleRoute: number | null // a mekik route id; null: the first route from the student's campus
  filters: Filters // on every meal list, Bugün and Menü alike
  autoCampus: boolean // pick the campus from the phone's location (lib/locate.ts); a manual pick turns it off
  vegan: boolean // the vegan (or, on old days, vegetarian) dish leads each meal's list (lib/meal.ts)
  mealView: "list" | "photos" // how an open meal shows its dishes, Bugün and Menü alike (ui/Meal.tsx)
  iettFrom: Record<string, string> // an İETT line code → the terminal last chosen to ride from (ui/Iett.tsx); missing: from the campus
}

const KEY = "boun.app:prefs"
const DEFAULTS: Prefs = { lang: "tr", theme: null, campus: "kuzey", favorites: [], shuttleRoute: null, filters: NO_FILTERS, autoCampus: false, vegan: false, mealView: "list", iettFrom: {} }

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) }
  } catch {
    return DEFAULTS
  }
}

let current = read()
const listeners = new Set<() => void>()

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // private mode or a full disk: the choice lasts for this visit only
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The choices as they are now, for code outside React. */
export function getPrefs(): Prefs {
  return current
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, () => current)
}
