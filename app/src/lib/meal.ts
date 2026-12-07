// One list per meal. The university publishes a standard menu and, for
// lunch and dinner, a second one: "vegan" since 2026-10-26, "vegetarian"
// before. The two are mostly the same dishes, so the app shows the standard
// list once, with each dish of the second menu right under the dish it
// replaces. Take-away ("package", since 2026-10-26) is a separate small
// menu, kept apart.
//
// The second list comes in two formats. FULL repeats the shared dishes
// (2026-12-07 lunch: standard 36 1318 119 611 75 427 1357, vegan 36 321 228
// 119 611 427 1357), so the app knows which dishes are on both menus and
// which are not. SUBSTITUTE lists only the replacement (2026-11-01 dinner:
// vegan is just "Etsiz Bezelye"; every vegetarian list before 2026-10-26),
// so nothing is known about the rest and nothing else is marked.
import type { Category, Day } from "./api"

export type Kind = "vegan" | "vegetarian"
export type Format = "full" | "substitute"
/** Which menus list a dish: the standard one, the second one, or both. */
export type Side = "standard" | "alt" | "both"

type Item = { id: string; category: Category }

/** Pairs each dish only the second menu has with a dish only the standard
 * menu has, of the same category (main for main, side for side), both in
 * list order. Alternatives left without a partner come back as leftovers. */
export function pairAlternatives(standardOnly: readonly Item[], altOnly: readonly Item[]): { pairs: Map<string, string>; leftovers: string[] } {
  const pairs = new Map<string, string>() // standard id -> alternative id
  const leftovers: string[] = []
  for (const alt of altOnly) {
    const partner = standardOnly.find((s) => s.category === alt.category && !pairs.has(s.id))
    if (partner) pairs.set(partner.id, alt.id)
    else leftovers.push(alt.id)
  }
  return { pairs, leftovers }
}

/** FULL when the second list repeats any standard dish, else SUBSTITUTE. */
export const formatOf = (standard: readonly string[], alt: readonly string[]): Format => (alt.some((id) => standard.includes(id)) ? "full" : "substitute")

/** A standard dish, with what the second menu serves in its place. onAlt: the second menu lists it too (FULL only). */
export type Row = { id: string; alt?: string; onAlt: boolean }
export type MealView = {
  kind: Kind | null // which second menu the meal has
  format: Format | null
  rows: Row[]
  leftovers: string[] // second-menu dishes no standard dish could be paired with
  takeaway: string[]
}

/** A meal of a day as one list. Ids the day does not describe are left out. */
export function mealView(d: Day, meal: keyof Day["meals"]): MealView {
  const m = d.meals[meal] ?? {}
  const known = (ids: readonly string[] = []) => [...new Set(ids)].filter((id) => d.dishes[id])
  const standard = known(m.standard)
  const takeaway = known(m.package)
  const kind: Kind | null = m.vegan?.length ? "vegan" : m.vegetarian?.length ? "vegetarian" : null
  if (!kind) return { kind, format: null, rows: standard.map((id) => ({ id, onAlt: false })), leftovers: [], takeaway }

  const alt = known(m[kind])
  const format = formatOf(standard, alt)
  const item = (id: string): Item => ({ id, category: d.dishes[id]!.category })
  const { pairs, leftovers } = pairAlternatives(standard.filter((id) => !alt.includes(id)).map(item), alt.filter((id) => !standard.includes(id)).map(item))
  const rows = standard.map((id) => ({ id, onAlt: alt.includes(id), ...(pairs.has(id) ? { alt: pairs.get(id)! } : {}) }))
  return { kind, format, rows, leftovers, takeaway }
}

/** A dish as a line shows it. missing: dimmed, the second menu leaves it out (FULL, the student eats vegan). */
export type Entry = { id: string; side: Side; missing: boolean }
/** A line of the list: its dish, and the smaller dish under it. A leftover
 * alternative has no main dish when the standard menu leads. */
export type Line = { main: Entry | null; sub: Entry | null }

/** The lines to draw. With `alt` (the student eats vegan), the second menu's
 * dish leads its line and the standard dish sits under it; in FULL format a
 * standard dish the second menu leaves out is marked missing. */
export function linesOf(view: MealView, alt: boolean): Line[] {
  const entry = (id: string, side: Side, missing = false): Entry => ({ id, side, missing })
  const lines = view.rows.map((r): Line => {
    const own = entry(r.id, r.onAlt ? "both" : "standard", alt && view.format === "full" && !r.onAlt && !r.alt)
    if (!r.alt) return { main: own, sub: null }
    return alt ? { main: entry(r.alt, "alt"), sub: own } : { main: own, sub: entry(r.alt, "alt") }
  })
  for (const id of view.leftovers) lines.push(alt ? { main: entry(id, "alt"), sub: null } : { main: null, sub: entry(id, "alt") })
  return lines
}

/** The dishes that lead the lines: what a glance at the meal should name. */
export const leading = (view: MealView, alt: boolean): string[] => linesOf(view, alt).flatMap((l) => (l.main && !l.main.missing ? [l.main.id] : []))
