// What a student chooses stays on the phone (localStorage), never on a server.
import { useSyncExternalStore } from "react"
import { type Filters, NO_FILTERS } from "./filters"
import { stored } from "./stored"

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

const DEFAULTS: Prefs = { lang: "tr", theme: null, campus: "kuzey", favorites: [], shuttleRoute: null, filters: NO_FILTERS, autoCampus: false, vegan: false, mealView: "list", iettFrom: {} }

/** What was stored, without the values that would stop the app: a hand-made one, or one from another version. */
function sound(json: unknown): Prefs {
  const saved = { ...DEFAULTS, ...(json as Partial<Prefs> | null) }
  const { lang, favorites, filters, iettFrom } = saved
  const without = Array.isArray(filters?.without) ? filters.without : []
  return {
    ...saved,
    lang: lang === "en" ? "en" : "tr",
    favorites: Array.isArray(favorites) ? favorites.filter((key) => typeof key === "string") : [],
    filters: { ...NO_FILTERS, ...filters, without },
    iettFrom: iettFrom ?? {},
  }
}

const prefs = stored<Prefs>("boun.app:prefs", sound)

export function setPrefs(patch: Partial<Prefs>) {
  prefs.set((now) => ({ ...now, ...patch }))
}

/** The choices as they are now, for code outside React. */
export const getPrefs = prefs.get

export function usePrefs(): Prefs {
  return useSyncExternalStore(prefs.subscribe, prefs.get)
}
