// Favorite dishes, kept on the phone by name, and when each is served next.
import { type All, dishGroupOf } from "./api"
import { breakfastOn, servedOn } from "./stats"

/** Favorites are kept by name, which survives the cafeteria renumbering its dishes. */
export const nameKey = (name: string) => name.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim()

// Words the menu spells more than one way for the same dish: "Zy.Barbunya",
// "Zy. Barbunya" and "Zeytinyağlı Barbunya"; "Antep Çorbası" beside "Antep
// Çorba"; "İç Pilav" beside "İç Pilavı" (one meal, 2026-12-25). job/names.py
// SPELLINGS is the same list: the data job merges the catalog by this rule.
const SPELLINGS: Record<string, string> = {
  zy: "zeytinyağlı",
  fasülye: "fasulye",
  çorbası: "çorba",
  pilavı: "pilav",
  salatası: "salata",
  köftesi: "köfte",
}

const spelled = new Map<string, string>()

/**
 * A name by the spelling rules alone: nameKey, then apostrophes dropped,
 * ".", "+" and "-" read as spaces ("Tahin-Pekmez" is "Tahin Pekmez") and the
 * SPELLINGS unified. job/names.py spelling_key is the same rule in Python;
 * both test suites check the vectors in job/tests/fixtures/dish_keys.json.
 * Each name is worked out once: a closed meal's line (lib/highlights.ts) asks
 * for the dishes of every meal since 2019, 39,000 of them with about 1,000 names.
 */
export function spellingKey(name: string): string {
  let key = spelled.get(name)
  if (key === undefined) {
    key = nameKey(name.replace(/['’]/g, "").replace(/[.+-]/g, " "))
      .split(" ")
      .map((w) => SPELLINGS[w] ?? w)
      .join(" ")
    spelled.set(name, key)
  }
  return key
}

/**
 * One dish, whatever spelling or id the menu gives it: the spelling key, then
 * its group ("Zy. Mantar Yemeği" is "Zy. Mantar"). The cafeteria lists one
 * dish under two numbers, even in one meal (2026-12-08 lunch: Zy.Barbunya is
 * 354 on the standard menu, 217 on the vegan one), so the menu list matches
 * dishes by this key, never by id. The groups come with dishes.json and
 * all.json (lib/api.ts learnDishKeys). nameKey itself stays as it is: it is the
 * favorite stored on the phone, the push tag job/push.py hashes, and the key
 * of photos.json. job/names.py dish_key is the same in Python.
 */
export const dishKey = (name: string) => {
  const key = spellingKey(name)
  return dishGroupOf(key) ?? key
}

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

/**
 * Whether a dish is among the favorites. A favorite is stored under the
 * spelling it was saved with, so "zy.barbunya" holds "Zy. Barbunya" too.
 */
export const isFavorite = (keys: readonly string[], name: string) => keys.some((k) => dishKey(k) === dishKey(name))

/** The favorites without a dish, under every spelling it was saved with. */
export const withoutDish = (keys: readonly string[], name: string) => keys.filter((k) => dishKey(k) !== dishKey(name))

const byName = new WeakMap<All, Map<string, string[]>>()

function idsByName(all: All): Map<string, string[]> {
  let map = byName.get(all)
  if (map) return map
  map = new Map()
  for (const [id, dish] of Object.entries(all.dishes)) {
    const key = dishKey(dish.name)
    map.set(key, [...(map.get(key) ?? []), id])
  }
  byName.set(all, map)
  return map
}

/**
 * Each favorite with its days: served today first, then by the next day it
 * is on the menu, then those with no day ahead, by name. A dish saved under
 * two spellings is listed once, under the first saved.
 */
export function favoriteDishes(all: All, keys: readonly string[], today: string): Favorite[] {
  const names = idsByName(all)
  const once = keys.filter((key, i) => keys.findIndex((k) => dishKey(k) === dishKey(key)) === i)
  const out = once.map((key): Favorite => {
    const ids = names.get(dishKey(key)) ?? []
    const dates = [...new Set(ids.flatMap((id) => [...servedOn(all, id), ...breakfastOn(all, id)]))].sort()
    const id = ids.reduce<string | undefined>((best, x) => (best === undefined || (all.dishes[x]?.times_served ?? 0) > (all.dishes[best]?.times_served ?? 0) ? x : best), undefined)
    return { key, id, today: dates.includes(today), next: dates.find((d) => d > today), last: dates.findLast((d) => d < today) }
  })
  const rank = (f: Favorite) => (f.today ? "0" : f.next ? `1${f.next}` : "2")
  return out.sort((a, b) => rank(a).localeCompare(rank(b)) || a.key.localeCompare(b.key, "tr"))
}
