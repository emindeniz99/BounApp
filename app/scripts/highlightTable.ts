// The review table for lib/highlights.ts: what a closed meal names, for
// every breakfast, lunch and dinner of the last 13 weeks of published days,
// as plain text a person can check line by line. scripts/highlights.ts
// prints it for the data branch; src/lib/highlights.test.ts keeps it as a
// snapshot, so a change to the rule or the class table shows up as a diff.
import { readFileSync } from "node:fs"
import type { Category, Day, Variant } from "../src/lib/api.ts"
import { addDays, weekdayOf } from "../src/lib/dates.ts"
import { dishKey, spellingKey } from "../src/lib/favorites.ts"
import { BREAKFAST_DAYS, type ExtraClass, type History, MEAL_DAYS, classOf, extraClass, highlightOf, historyOf, shares } from "../src/lib/highlights.ts"
import type { Meal } from "../src/lib/hours.ts"
import { mealView } from "../src/lib/meal.ts"

export const WEEKS = 13

/** Published days in short, small enough to commit: each dish once, by index. */
export type Days = {
  dishes: [name: string, category: Category][]
  days: [date: string, meals: Partial<Record<Meal, Partial<Record<Variant, number[]>>>>][]
}

/** The days the table needs, from the last published day back: the table's weeks and the longest window before them. */
export function compact(days: readonly Day[]): Days {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date))
  const last = sorted.at(-1)?.date ?? ""
  const from = addDays(addDays(last, -7 * WEEKS + 1), -Math.max(MEAL_DAYS, BREAKFAST_DAYS))
  const out: Days = { dishes: [], days: [] }
  const index = new Map<string, number>()
  for (const d of sorted.filter((d) => d.date >= from)) {
    const at = (id: string) => {
      const dish = d.dishes[id]!
      const key = JSON.stringify([dish.name, dish.category])
      if (!index.has(key)) {
        index.set(key, out.dishes.length)
        out.dishes.push([dish.name, dish.category])
      }
      return index.get(key)!
    }
    const meals: Days["days"][number][1] = {}
    for (const [meal, variants] of Object.entries(d.meals) as [Meal, Partial<Record<Variant, string[]>>][]) {
      meals[meal] = Object.fromEntries(Object.entries(variants).map(([v, ids]) => [v, (ids ?? []).filter((id) => d.dishes[id]).map(at)]))
    }
    out.days.push([d.date, meals])
  }
  return out
}

/** The short days as day files again; a dish's id is its index. */
export const expand = (s: Days): Day[] =>
  s.days.map(([date, meals]) => {
    const dishes: Day["dishes"] = {}
    const lists = Object.fromEntries(
      Object.entries(meals).map(([meal, variants]) => [
        meal,
        Object.fromEntries(
          Object.entries(variants).map(([v, ids]) => [
            v,
            ids.map((i) => {
              const [name, category] = s.dishes[i]!
              dishes[String(i)] = { name, category }
              return String(i)
            }),
          ]),
        ),
      ]),
    )
    return { date, origin: "fixture", meals: lists, dishes }
  })

/**
 * The dish groups of job/dish_groups.json as dishes.json publishes them
 * ("keys"): every spelling of a group -> the spelling key of its first name,
 * where the two differ. Give them to lib/api.ts learnDishKeys before the
 * table, so it counts and classes dishes by group, as the app does.
 */
export function groupKeys(): Record<string, string> {
  const { groups } = JSON.parse(readFileSync(new URL("../../job/dish_groups.json", import.meta.url), "utf8")) as { groups: { names: string[] }[] }
  return Object.fromEntries(
    groups.flatMap(({ names }) => {
      const key = spellingKey(names[0]!)
      return names.map((n) => [spellingKey(n), key] as const).filter(([k]) => k !== key)
    }),
  )
}

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const pct = (x: number) => `${Math.round(x * 100)}%`

/** The whole table: the breakfast names the class table does not know, the staples, then each meal. */
export function table(days: readonly Day[]): string {
  const h = history(days)
  const last = days.at(-1)?.date ?? ""
  const from = addDays(last, -7 * WEEKS + 1)
  const shown = days.filter((d) => d.date >= from)
  const unknown = new Set<string>()
  for (const d of days) for (const id of d.meals.breakfast?.standard ?? []) if (d.dishes[id] && !classOf(d.dishes[id].name)) unknown.add(d.dishes[id].name)
  const extras: Record<ExtraClass, Set<string>> = { dessert: new Set(), other: new Set(), never: new Set() }
  for (const d of days) {
    for (const meal of ["lunch", "dinner"] as const) {
      for (const [variant, ids] of Object.entries(d.meals[meal] ?? {})) {
        if (variant === "package") continue
        for (const id of ids ?? []) if (d.dishes[id]?.category === "extra") extras[extraClass(d.dishes[id].name)].add(d.dishes[id].name)
      }
    }
  }
  const list = (names: Set<string>) => [...names].sort((a, b) => a.localeCompare(b, "tr")).join(", ")
  const out = [
    `${shown.length} days ${from} to ${last}; breakfast window ${BREAKFAST_DAYS} days, lunch and dinner ${MEAL_DAYS} days`,
    `breakfast names the class table does not know: ${list(unknown) || "none"}`,
    ...(["dessert", "other", "never"] as const).map((c) => `lunch and dinner extras, ${c} (${extras[c].size}): ${list(extras[c])}`),
    "",
  ]
  let empty = 0
  let count = 0
  for (const d of shown) {
    const head = `${d.date} ${WEEKDAY[weekdayOf(d.date)]}`
    for (const meal of ["breakfast", "lunch", "dinner"] as const) {
      if (!d.meals[meal]?.standard?.length) continue
      const view = mealView(d, meal)
      const name = (id: string) => d.dishes[id]!.name
      const window = meal === "breakfast" ? shares(h, d.date, ["breakfast"], BREAKFAST_DAYS) : shares(h, d.date, ["lunch", "dinner"], MEAL_DAYS)
      const say = (ids: string[]) => (ids.length ? ids.map((id) => `${name(id)} ${pct(window.share(dishKey(name(id))))}`).join(" · ") : "(nothing)")
      const ids = highlightOf(d, meal, view, false, h)
      count++
      if (!ids.length) empty++
      out.push(`${head} ${meal.padEnd(9)} ${say(ids)}`)
      if (meal !== "breakfast" && view.kind) {
        const alt = highlightOf(d, meal, view, true, h)
        if (alt.join() !== ids.join()) out.push(`${" ".repeat(head.length)} ${"+ vegan".padEnd(9)} ${say(alt)}`)
      }
    }
  }
  out.splice(5, 0, `${count} meals, ${empty} with nothing to name`)
  return `${out.join("\n")}\n`
}

/** The History of these day files. */
export function history(days: readonly Day[]): History {
  const byDate = new Map(days.map((d) => [d.date, d]))
  return historyOf(Object.fromEntries(days.map((d) => [d.date, d.meals])), (date, id) => byDate.get(date)?.dishes[id]?.name)
}
