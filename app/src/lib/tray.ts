// The tray: dishes a student picks from one meal to see what they add up
// to. One tray per day, kept on the phone (localStorage) like the prefs.
import { useSyncExternalStore } from "react"
import type { Meal } from "./hours"

export type Tray = { meal: Meal; ids: string[] }
export type Trays = Record<string, Tray> // by date

const KEY = "boun.app:tray"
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

function read(): Trays {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Trays
  } catch {
    return {}
  }
}

let current = read()
const listeners = new Set<() => void>()

function write(next: Trays) {
  current = next
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // private mode or a full disk: the tray lasts for this visit only
  }
  listeners.forEach((l) => l())
}

export const toggleDish = (date: string, meal: Meal, id: string) => write(toggle(current, date, meal, id))

export function clearTray(date: string) {
  const { [date]: _, ...rest } = current
  write(rest)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The tray of a day, if it holds dishes of this meal. */
export function useTray(date: string, meal: Meal): string[] {
  const tray = useSyncExternalStore(subscribe, () => current[date])
  return tray?.meal === meal ? tray.ids : []
}
