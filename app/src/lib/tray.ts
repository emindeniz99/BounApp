// The tray: dishes a student picks from one meal to see what they add up
// to. One tray per day, kept on the phone (localStorage) like the prefs.
import { useSyncExternalStore } from "react"
import type { Meal } from "./hours"
import { stored } from "./stored"

export type Tray = { meal: Meal; ids: string[] }
export type Trays = Record<string, Tray> // by date

const KEEP = 14 // days; older trays are dropped when one is changed

/** Adds the dish or takes it off. A dish of another meal that day starts a new tray. */
export function toggle(trays: Trays, date: string, meal: Meal, id: string): Trays {
  const tray = trays[date]?.meal === meal ? trays[date]! : { meal, ids: [] }
  const ids = tray.ids.includes(id) ? tray.ids.filter((x) => x !== id) : [...tray.ids, id]
  const next: Trays = { ...trays, [date]: { meal, ids } }
  if (ids.length === 0) delete next[date]
  const dates = Object.keys(next).sort().slice(-KEEP)
  return Object.fromEntries(dates.map((d) => [d, next[d]!]))
}

export type Total = { count: number; kcal: number; unknown: number }

/** The dish count and the kcal of those that state it; dishes without kcal are counted apart. */
export function total(kcals: readonly (number | undefined)[]): Total {
  const known = kcals.filter((k): k is number => k !== undefined)
  return { count: kcals.length, kcal: known.reduce((a, b) => a + b, 0), unknown: kcals.length - known.length }
}

// a hand-made entry without a list of dishes is left out, as it would stop the app
const trays = stored<Trays>("boun.app:tray", (json) => Object.fromEntries(Object.entries((json ?? {}) as Trays).filter(([, tray]) => Array.isArray(tray?.ids))))

export const toggleDish = (date: string, meal: Meal, id: string) => trays.set((now) => toggle(now, date, meal, id))

export const clearTray = (date: string) => trays.set(({ [date]: _, ...rest }) => rest)

/** The tray of a day, if it holds dishes of this meal. */
export function useTray(date: string, meal: Meal): string[] {
  const tray = useSyncExternalStore(trays.subscribe, () => trays.get()[date])
  return tray?.meal === meal ? tray.ids : []
}
