// The review table for lib/meal.ts: every meal with a standard menu and a
// vegan or vegetarian one, read the way the app reads it, as plain text a
// person can check line by line. scripts/pairs.ts prints it for the whole
// data branch; src/lib/pairs.test.ts keeps it as a snapshot, so a change to
// the matching rule shows up as a diff of this table.
import type { Category, Day, Dish } from "../src/lib/api.ts"
import { dishKey } from "../src/lib/favorites.ts"
import { type Kind, type Reason, core, mealView, pairAlternatives } from "../src/lib/meal.ts"

/** The meals with a second menu, small enough to commit: each dish once, by index. */
export type AltMeals = {
  dishes: [id: string, name: string, category: Category][]
  meals: [date: string, meal: "lunch" | "dinner", kind: Kind, standard: number[], alt: number[]][]
}

/** The compact form of the meals with a second menu in these day files. */
export function compact(days: readonly Day[]): AltMeals {
  const out: AltMeals = { dishes: [], meals: [] }
  const index = new Map<string, number>()
  const at = (d: Day, id: string) => {
    const dish = d.dishes[id]!
    const key = JSON.stringify([id, dish.name, dish.category])
    if (!index.has(key)) {
      index.set(key, out.dishes.length)
      out.dishes.push([id, dish.name, dish.category])
    }
    return index.get(key)!
  }
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const meal of ["lunch", "dinner"] as const) {
      const m = d.meals[meal]
      const kind: Kind | null = m?.vegan?.length ? "vegan" : m?.vegetarian?.length ? "vegetarian" : null
      if (!m?.standard?.length || !kind) continue
      const ids = (list: string[] = []) => list.filter((id) => d.dishes[id]).map((id) => at(d, id))
      out.meals.push([d.date, meal, kind, ids(m.standard), ids(m[kind])])
    }
  }
  return out
}

export type Meal = { date: string; meal: "lunch" | "dinner"; kind: Kind; day: Day }

/** The compact meals as day files again, one meal each. */
export function expand(a: AltMeals): Meal[] {
  return a.meals.map(([date, meal, kind, standard, alt]) => {
    const dishes: Record<string, Dish> = {}
    const ids = (list: number[]) =>
      list.map((i) => {
        const [id, name, category] = a.dishes[i]!
        dishes[id] = { name, category }
        return id
      })
    return { date, meal, kind, day: { date, origin: "fixture", meals: { [meal]: { standard: ids(standard), [kind]: ids(alt) } }, dishes } }
  })
}

/** The pairs the app made before 2026-12-08: by id, then the first unpaired standard-only dish of the same category. */
function before(m: Meal): Map<string, string> {
  const lists = m.day.meals[m.meal]!
  const standard = [...new Set(lists.standard)]
  const alt = [...new Set(lists[m.kind])]
  const pairs = new Map<string, string>()
  for (const a of alt.filter((id) => !standard.includes(id))) {
    const s = standard.find((s) => !alt.includes(s) && m.day.dishes[s]!.category === m.day.dishes[a]!.category && !pairs.has(s))
    if (s) pairs.set(s, a)
  }
  return pairs
}

type Read = {
  format: "full" | "substitute"
  pairs: { std: string; alt: string; reason: Reason }[]
  alone: string[] // second-menu dishes paired with nothing
  missing: string[] // standard dishes the second menu leaves out (FULL only)
  twins: [string, string][] // one dish under two ids, one per menu
  old: Map<string, string>
}

function read(m: Meal): Read {
  const view = mealView(m.day, m.meal)
  const d = m.day
  const item = (id: string) => ({ id, category: d.dishes[id]!.category, name: d.dishes[id]!.name })
  // the reasons, from the same call mealView makes
  const lists = d.meals[m.meal]!
  const altKeys = new Set(lists[m.kind]!.map((id) => dishKey(d.dishes[id]!.name)))
  const stdKeys = new Set(lists.standard!.map((id) => dishKey(d.dishes[id]!.name)))
  const standardOnly = view.rows.filter((r) => r.side === "standard" && !altKeys.has(dishKey(d.dishes[r.id]!.name))).map((r) => item(r.id))
  const altOnly = [...new Set(lists[m.kind])].filter((id) => !stdKeys.has(dishKey(d.dishes[id]!.name))).map(item)
  const { reasons } = pairAlternatives(standardOnly, altOnly)
  return {
    format: view.format!,
    pairs: view.rows.flatMap((r) => (r.alt ? [{ std: r.id, alt: r.alt, reason: reasons.get(r.id)! }] : [])),
    alone: view.rows.flatMap((r) => (r.side === "alt" ? [r.id] : [])),
    missing: view.format === "full" ? view.rows.flatMap((r) => (r.side === "standard" && !r.alt ? [r.id] : [])) : [],
    twins: view.rows.flatMap((r) => (r.twin ? [[r.id, r.twin] as [string, string]] : [])),
    old: before(m),
  }
}

const CATS: Category[] = ["soup", "main", "side", "extra"]

/** The counts over these meals, and how they differ from the pairs made before. */
export function counts(meals: readonly Meal[]): string {
  const n = { meals: meals.length, full: 0, substitute: 0, twins: 0, missing: 0, kept: 0, fresh: 0, moved: 0, twinPairs: 0, crossSlot: 0 }
  const pairs: Record<string, number> = {}
  const alone: Record<string, number> = {}
  for (const m of meals) {
    const r = read(m)
    n[r.format]++
    n.twins += r.twins.length
    n.missing += r.missing.length
    const oldAlts = new Set(r.old.values())
    for (const p of r.pairs) {
      const key = `${m.day.dishes[p.std]!.category} by ${p.reason}`
      pairs[key] = (pairs[key] ?? 0) + 1
      if (r.old.get(p.std) === p.alt) n.kept++
      else if (!oldAlts.has(p.alt)) n.fresh++ // left over before
    }
    for (const id of r.alone) alone[m.day.dishes[id]!.category] = (alone[m.day.dishes[id]!.category] ?? 0) + 1
    const twinIds = new Set(r.twins.map(([, a]) => a))
    for (const [s, a] of r.old) {
      if (r.pairs.some((p) => p.std === s && p.alt === a)) continue
      if (twinIds.has(a)) n.twinPairs++ // the "alternative" was a shared dish under its second id
      else if (r.alone.includes(a)) n.crossSlot++ // paired across slots; now a row of its own
      else n.moved++ // now paired with another standard dish
    }
  }
  const by = (rec: Record<string, number>) =>
    Object.entries(rec)
      .sort(([a], [b]) => CATS.indexOf(a.split(" ")[0] as Category) - CATS.indexOf(b.split(" ")[0] as Category) || a.localeCompare(b))
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")
  return [
    `meals ${n.meals}: full ${n.full}, substitute ${n.substitute}`,
    `pairs ${Object.values(pairs).reduce((a, b) => a + b, 0)}: ${by(pairs)}`,
    `second-menu dishes paired with nothing: ${Object.values(alone).reduce((a, b) => a + b, 0)} (${by(alone)})`,
    `standard dishes the second menu leaves out (full): ${n.missing}`,
    `one dish under two ids, one per menu: ${n.twins}`,
    `against the pairs made before (by id, then category order): ${n.kept} kept; dropped ${n.twinPairs} that paired a shared dish's second id, ${n.crossSlot} across slots (now a row of its own), ${n.moved} moved to another standard dish; ${n.fresh} new for a dish left over before`,
  ].join("\n")
}

/** One meal as the table shows it. Shared dishes under one id are not listed: nothing to check there. */
export function describeMeal(m: Meal): string {
  const r = read(m)
  const d = m.day
  const name = (id: string) => d.dishes[id]!.name
  const cat = (id: string) => d.dishes[id]!.category.padEnd(5)
  const out = [`${m.date} ${m.meal} ${m.kind} ${r.format}`]
  for (const p of r.pairs) out.push(`  pair  ${cat(p.std)}  ${name(p.std)} -> ${name(p.alt)}  [${p.reason}: ${core(name(p.std)).join(" ")} | ${core(name(p.alt)).join(" ")}]`)
  for (const id of r.alone) out.push(`  alone ${cat(id)}  ${name(id)}`)
  for (const id of r.missing) out.push(`  std   ${cat(id)}  ${name(id)}`)
  for (const [s, a] of r.twins) out.push(`  twin  ${cat(s)}  ${name(s)} (${s}) = ${name(a)} (${a})`)
  const changed = [...r.old].filter(([s, a]) => !r.pairs.some((p) => p.std === s && p.alt === a))
  for (const [s, a] of changed) out.push(`  was   ${cat(s)}  ${name(s)} -> ${name(a)}`)
  return out.join("\n")
}

/** The whole table: the counts, then each meal. */
export const table = (meals: readonly Meal[]) => [counts(meals), "", ...meals.map(describeMeal)].join("\n") + "\n"
