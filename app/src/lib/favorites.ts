// Favorite dishes, kept on the phone by name, and when each is served next.
import type { All } from "./api"
import { breakfastOn, servedOn } from "./stats"

/** Favorites are kept by name, which survives the cafeteria renumbering its dishes. */
export const nameKey = (name: string) => name.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim()

// Words the menu spells more than one way for the same dish: "Zy.Barbunya",
// "Zy. Barbunya" and "Zeytinyağlı Barbunya"; "Antep Çorbası" beside "Antep
// Çorba"; "İç Pilav" beside "İç Pilavı" (one meal, 2026-12-25).
const SPELLINGS: Record<string, string> = {
  zy: "zeytinyağlı",
  fasülye: "fasulye",
  çorbası: "çorba",
  pilavı: "pilav",
  salatası: "salata",
  köftesi: "köfte",
}

/**
 * One dish, whatever spelling or id the menu gives it: nameKey, then
 * apostrophes dropped, "." and "+" read as spaces and the SPELLINGS
 * unified. The cafeteria lists one dish under two numbers, even in one meal
 * (2026-12-08 lunch: Zy.Barbunya is 354 on the standard menu, 217 on the
 * vegan one), so the menu list matches dishes by this key, never by id.
 * nameKey itself stays as it is: it is the favorite stored on the phone, the
 * push tag job/push.py hashes, and the key of photos.json.
 */
export const dishKey = (name: string) =>
  nameKey(name.replace(/['’]/g, "").replace(/[.+]/g, " "))
    .split(" ")
    .map((w) => SPELLINGS[w] ?? w)
    .join(" ")

export type Favorite = {
  key: string
  /** The dish to open: of the ids with this name, the one served most. Missing when no dish has the name. */
  id?: string
  /** Served today, at any meal. */
  today: boolean
  /** The first day after today on a published menu. */
  next?: string
  /** The last day before today. */
  last?: string
}

const byName = new WeakMap<All, Map<string, string[]>>()

function idsByName(all: All): Map<string, string[]> {
  let map = byName.get(all)
  if (map) return map
  map = new Map()
  for (const [id, dish] of Object.entries(all.dishes)) {
    const key = nameKey(dish.name)
    map.set(key, [...(map.get(key) ?? []), id])
  }
  byName.set(all, map)
  return map
}

/**
 * Each favorite with its days: served today first, then by the next day it
 * is on the menu, then those with no day ahead, by name.
 */
export function favoriteDishes(all: All, keys: readonly string[], today: string): Favorite[] {
  const names = idsByName(all)
  const out = keys.map((key): Favorite => {
    const ids = names.get(key) ?? []
    const dates = [...new Set(ids.flatMap((id) => [...servedOn(all, id), ...breakfastOn(all, id)]))].sort()
    const id = ids.reduce<string | undefined>((best, x) => (best === undefined || (all.dishes[x]?.times_served ?? 0) > (all.dishes[best]?.times_served ?? 0) ? x : best), undefined)
    return { key, id, today: dates.includes(today), next: dates.find((d) => d > today), last: dates.findLast((d) => d < today) }
  })
  const rank = (f: Favorite) => (f.today ? "0" : f.next ? `1${f.next}` : "2")
  return out.sort((a, b) => rank(a).localeCompare(rank(b)) || a.key.localeCompare(b.key, "tr"))
}
