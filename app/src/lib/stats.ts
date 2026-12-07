// Search and counts over all.json: which dish, how often, when.
//
// Counts take lunch and dinner only. Breakfast was not recorded before
// 2026-10, so mixing it in would rank olives and cheese above every dish of
// the seven years before; a breakfast dish still has its dates, with a note.
import type { All } from "./api"
import { dishKey, spellingKey } from "./favorites"

const FOLD: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" }

/** Turkish lower case without the accents, so "corba" finds "Çorba" and "iskender" finds "İskender". */
export function fold(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşüâîû]/g, (c) => FOLD[c] ?? c)
    .replace(/\s+/g, " ")
    .trim()
}

/** Where the query sits in a name: 0 at a word's start, 1 inside a word, null nowhere. */
function rankIn(name: string, q: string): number | null {
  const at = name.indexOf(q)
  if (at < 0) return null
  return at === 0 || name[at - 1] === " " || name[at - 1] === "(" ? 0 : 1
}

/**
 * Dish ids whose menu, display or English name contains the query: matches at a word's start first, then the
 * most served. The catalog lists a dish under one of its spellings (job/dishes.py merges the others), so the
 * query is also matched by spellingKey ("zy.taze" finds "Zy. Taze Fasulye", "iç pilavı" finds "İç Pilav")
 * and by dishKey, so a whole name of another spelling in the dish's group finds it ("Zy. Mantar Yemeği").
 */
export function search(all: All, query: string, limit = 30): string[] {
  const q = fold(query)
  if (!q) return []
  const qs = fold(spellingKey(query))
  const qd = fold(dishKey(query))
  const hits: { id: string; rank: number; times: number }[] = []
  for (const [id, dish] of Object.entries(all.dishes)) {
    const named = [dish.name, dish.display_name, dish.name_en].flatMap((n) => (n ? [rankIn(fold(n), q)] : []))
    const keyed = qs ? [rankIn(fold(spellingKey(dish.name)), qs), rankIn(fold(dishKey(dish.name)), qd)] : []
    const ranks = [...named, ...keyed].filter((r) => r !== null)
    if (ranks.length === 0) continue
    hits.push({ id, rank: Math.min(...ranks), times: dish.times_served ?? 0 })
  }
  return hits
    .sort((a, b) => a.rank - b.rank || b.times - a.times)
    .slice(0, limit)
    .map((h) => h.id)
}

type Index = { dates: Map<string, string[]>; meals: Map<string, string[]> }
const indexes = new WeakMap<All, Index>()

/** Per dish: the days it was served at lunch or dinner, and the days at breakfast, in date order. */
function index(all: All): Index {
  let idx = indexes.get(all)
  if (idx) return idx
  idx = { dates: new Map(), meals: new Map() }
  const add = (map: Map<string, string[]>, id: string, date: string) => {
    const list = map.get(id)
    if (!list) map.set(id, [date])
    else if (list[list.length - 1] !== date) list.push(date)
  }
  for (const date of Object.keys(all.days).sort()) {
    for (const [meal, variants] of Object.entries(all.days[date] ?? {})) {
      for (const ids of Object.values(variants ?? {})) {
        for (const id of ids ?? []) add(meal === "breakfast" ? idx.meals : idx.dates, id, date)
      }
    }
  }
  indexes.set(all, idx)
  return idx
}

/** The days a dish was (or is to be) served at lunch or dinner. */
export const servedOn = (all: All, id: string): string[] => index(all).dates.get(id) ?? []

/** The days a dish was served at breakfast (recorded since 2026-10). */
export const breakfastOn = (all: All, id: string): string[] => index(all).meals.get(id) ?? []

/** The last of the dates up to today, and the first after it. */
export function around(dates: string[], today: string): { last?: string; next?: string } {
  const i = dates.findIndex((d) => d > today)
  return i < 0 ? { last: dates.at(-1) } : { last: i > 0 ? dates[i - 1] : undefined, next: dates[i] }
}

/** Servings per year, every year from the first to the last, so an empty year shows as one. */
export function perYear(dates: string[]): { year: number; count: number }[] {
  if (dates.length === 0) return []
  const counts = new Map<number, number>()
  for (const d of dates) counts.set(Number(d.slice(0, 4)), (counts.get(Number(d.slice(0, 4))) ?? 0) + 1)
  const first = Number(dates[0]!.slice(0, 4))
  const last = Number(dates.at(-1)!.slice(0, 4))
  return Array.from({ length: last - first + 1 }, (_, i) => ({ year: first + i, count: counts.get(first + i) ?? 0 }))
}

/** The most served dishes between two dates (inclusive), in one category or all. */
export function top(all: All, { from, to, category, limit = 10 }: { from: string; to: string; category?: string; limit?: number }) {
  const out: { id: string; count: number }[] = []
  for (const [id, dates] of index(all).dates) {
    if (category && all.dishes[id]?.category !== category) continue
    const count = dates.filter((d) => d >= from && d <= to).length
    if (count > 0) out.push({ id, count })
  }
  return out.sort((a, b) => b.count - a.count || (all.dishes[a.id]?.name ?? "").localeCompare(all.dishes[b.id]?.name ?? "", "tr")).slice(0, limit)
}

/** This calendar day in earlier years: the lunch soup and main dishes served then. */
export function onThisDay(all: All, today: string): { date: string; ids: string[] }[] {
  const out: { date: string; ids: string[] }[] = []
  for (let year = Number(today.slice(0, 4)) - 1; year >= 2019; year--) {
    const date = `${year}${today.slice(4)}`
    const ids = (all.days[date]?.lunch?.standard ?? []).filter((id) => ["soup", "main"].includes(all.dishes[id]?.category ?? ""))
    if (ids.length) out.push({ date, ids })
  }
  return out
}
