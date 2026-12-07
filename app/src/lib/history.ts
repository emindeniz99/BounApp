// How often a dish was served, and since when, joined by name. The cafeteria's
// new site (2026-10) numbered its dishes afresh, so a dish served since 2019
// sits in dishes.json twice: once under its archive key ("legacy:...") and
// once under the new number. Counting one id alone would call most dishes
// "new" and undercount the rest.
import type { Catalog } from "./api"

export type History = { first: string; last: string; times: number }

/** The form two spellings of one dish share: Turkish lower case, single spaces. */
export const nameKey = (name: string) => name.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim()

const built = new WeakMap<Catalog, Map<string, History>>()

export function histories(catalog: Catalog): Map<string, History> {
  let map = built.get(catalog)
  if (map) return map
  map = new Map()
  for (const dish of Object.values(catalog.dishes)) {
    if (!dish.first_served || !dish.last_served) continue
    const key = nameKey(dish.name)
    const seen = map.get(key)
    const times = dish.times_served ?? 0
    map.set(key, seen
      ? {
          first: dish.first_served < seen.first ? dish.first_served : seen.first,
          last: dish.last_served > seen.last ? dish.last_served : seen.last,
          times: seen.times + times,
        }
      : { first: dish.first_served, last: dish.last_served, times })
  }
  built.set(catalog, map)
  return map
}

/** First served on this day, under any id. */
export const isNew = (h: History | undefined, date: string) => h?.first === date
