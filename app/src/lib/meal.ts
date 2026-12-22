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
//
// A dish is the same dish on both menus when its name is (dishKey), not its
// id: 2026-12-08 lunch lists Zy.Barbunya as 354 on one menu and 217 on the
// other. A dish only the second menu has replaces a dish only the standard
// menu has when they fill the same slot (pairAlternatives); otherwise it is
// a row of its own. scripts/pairs.ts runs this over every meal since 2019.
import { allergenHints } from "./allergens"
import { type Catalog, type CatalogDish, type Category, type Day, entryOf } from "./api"
import { dishKey } from "./favorites"
import type { DishFacts } from "./filters"

export type Kind = "vegan" | "vegetarian"
export type Format = "full" | "substitute"
/** Which menus list a dish: the standard one, the second one, or both. */
export type Side = "standard" | "alt" | "both"

export type Item = { id: string; category: Category; name: string }

// Words that say what a dish is made with or without, not which dish it is:
// "Etli Bezelye Yemeği" and "Etsiz Bezelye" fill one slot. "yemek" (from
// "yemeği") says only that it is a dish. Read off every pair in
// scripts/pairs.ts's table.
const QUALIFIERS = new Set(["etli", "etsiz", "et", "kıymalı", "kıymasız", "sucuklu", "tavuklu", "zeytinyağlı", "vegan", "vejetaryen", "vejeteryan", "sebzeli", "yemeği", "yemek"])
// Words for one thing, for the slot only: "Napoliten Soslu Spagetti" and
// "Napoliten Soslu Makarna" are two dishes that fill one slot.
const SAME_SLOT: Record<string, string> = { spagetti: "makarna" }

// "With": "Arpa Şehriyeli Pirinç Pilavı" fills the slot of "Arpa Şehriye
// Pilavı". Only on longer words, so "tatlı" and "ballı" stay whole.
const WITH = /^(.{4,})(li|lı|lu|lü)$/

/** The words of a dish's name that say which dish it is. */
export function core(name: string): string[] {
  const words = dishKey(name)
    .split(" ")
    .filter((w) => w && !QUALIFIERS.has(w))
    .map((w) => SAME_SLOT[w] ?? w.replace(WITH, "$1"))
  return [...new Set(words)]
}

const equal = (a: string[], b: string[]) => a.length === b.length && a.every((w) => b.includes(w))
const within = (a: string[], b: string[]) => a.length > 0 && b.length > 0 && (a.every((w) => b.includes(w)) || b.every((w) => a.includes(w)))

/** How a pair was made: by the core of the names, or as the one main course each menu has to itself. */
export type Reason = "core" | "main"

/**
 * Pairs each dish only the second menu has with a dish only the standard
 * menu has that fills the same slot: the same category, and
 * (a) the same core name (core), or one core inside the other (Etli Karışık
 *     Dolma and Zy.Dolma), equal cores first; or else
 * (b) the main course: the one standard-only main and the one second-only
 *     main still unpaired (Tavuk Tikka and Mücver).
 * Anything else stays unpaired: a dessert is not replaced by a spinach stew
 * because both are the last "extra" left. Each list in its own order, each
 * dish paired once.
 */
export function pairAlternatives(standardOnly: readonly Item[], altOnly: readonly Item[]): { pairs: Map<string, string>; reasons: Map<string, Reason>; unpaired: string[] } {
  const pairs = new Map<string, string>() // standard id -> alternative id
  const reasons = new Map<string, Reason>() // standard id -> why
  const taken = new Set<string>() // alternative ids
  const pair = (s: Item, a: Item, why: Reason) => {
    pairs.set(s.id, a.id)
    reasons.set(s.id, why)
    taken.add(a.id)
  }
  for (const match of [equal, within]) {
    for (const a of altOnly) {
      if (taken.has(a.id)) continue
      const s = standardOnly.find((s) => !pairs.has(s.id) && s.category === a.category && match(core(s.name), core(a.name)))
      if (s) pair(s, a, "core")
    }
  }
  const mains = standardOnly.filter((s) => s.category === "main" && !pairs.has(s.id))
  const altMains = altOnly.filter((a) => a.category === "main" && !taken.has(a.id))
  if (mains.length === 1 && altMains.length === 1) pair(mains[0]!, altMains[0]!, "main")
  return { pairs, reasons, unpaired: altOnly.filter((a) => !taken.has(a.id)).map((a) => a.id) }
}

/** FULL when the second list repeats any standard dish (by name), else SUBSTITUTE. */
export const formatOf = (standard: readonly string[], alt: readonly string[]): Format => {
  const keys = new Set(standard.map(dishKey))
  return alt.some((name) => keys.has(dishKey(name))) ? "full" : "substitute"
}

/**
 * A row of the list. side "standard": a standard dish, with `alt`, what the
 * second menu serves in its place; "both": on both menus (FULL only), with
 * `twin`, the second menu's id when it uses another one; "alt": a dish only
 * the second menu has and no standard dish was paired with. The tray and the
 * dish sheet take `id`, so a shared dish is one tray item whichever menu
 * leads; `twin` only names the vegan menu's own entry for its ingredients.
 */
export type Row = { id: string; side: Side; alt?: string; twin?: string }
export type MealView = {
  kind: Kind | null // which second menu the meal has
  format: Format | null
  rows: Row[]
  takeaway: string[]
}

const RANK: Record<Category, number> = { soup: 0, main: 1, side: 2, extra: 3 }

/** A meal of a day as one list. Ids the day does not describe are left out, and a dish listed twice is listed once. */
export function mealView(d: Day, meal: keyof Day["meals"]): MealView {
  const m = d.meals[meal] ?? {}
  const item = (id: string): Item => ({ id, category: d.dishes[id]!.category, name: d.dishes[id]!.name })
  const known = (ids: readonly string[] = []) => {
    const byName = new Map<string, Item>()
    for (const id of ids) if (d.dishes[id] && !byName.has(dishKey(d.dishes[id].name))) byName.set(dishKey(d.dishes[id].name), item(id))
    return [...byName.values()]
  }
  const standard = known(m.standard)
  const takeaway = known(m.package).map((i) => i.id)
  const kind: Kind | null = m.vegan?.length ? "vegan" : m.vegetarian?.length ? "vegetarian" : null
  if (!kind) return { kind, format: null, rows: standard.map((i) => ({ id: i.id, side: "standard" })), takeaway }

  const alt = known(m[kind])
  const format = formatOf(
    standard.map((i) => i.name),
    alt.map((i) => i.name),
  )
  const altBy = new Map(alt.map((i) => [dishKey(i.name), i]))
  const stdKeys = new Set(standard.map((i) => dishKey(i.name)))
  const { pairs, unpaired } = pairAlternatives(
    standard.filter((i) => !altBy.has(dishKey(i.name))),
    alt.filter((i) => !stdKeys.has(dishKey(i.name))),
  )
  const rows: Row[] = standard.map((i) => {
    const twin = altBy.get(dishKey(i.name))
    if (twin) return { id: i.id, side: "both", ...(twin.id !== i.id ? { twin: twin.id } : {}) }
    return { id: i.id, side: "standard", ...(pairs.has(i.id) ? { alt: pairs.get(i.id)! } : {}) }
  })
  // An unpaired dish goes after the last dish of its category or an earlier one.
  for (const id of unpaired) {
    const rank = RANK[d.dishes[id]!.category]
    const at = rows.findLastIndex((r) => RANK[d.dishes[r.id]!.category] <= rank)
    rows.splice(at + 1, 0, { id, side: "alt" })
  }
  return { kind, format, rows, takeaway }
}

/** A dish as a line shows it. missing: dimmed, the second menu leaves it out
 * (FULL, the student eats vegan). alone: only the second menu has it, and it
 * replaces nothing. twin: the second menu's id for this dish, when another. */
export type Entry = { id: string; side: Side; missing: boolean; alone?: boolean; twin?: string }
/** A line of the list: its dish, and the smaller dish under it. */
export type Line = { main: Entry; sub: Entry | null }

/** The lines to draw. With `alt` (the student eats vegan), the second menu's
 * dish leads its line and the standard dish sits under it; in FULL format a
 * standard dish the second menu leaves out is marked missing. */
export function linesOf(view: MealView, alt: boolean): Line[] {
  return view.rows.map((r): Line => {
    if (r.side === "alt") return { main: { id: r.id, side: "alt", missing: false, alone: true }, sub: null }
    const own: Entry = { id: r.id, side: r.side, missing: alt && view.format === "full" && r.side === "standard" && !r.alt, ...(r.twin ? { twin: r.twin } : {}) }
    if (!r.alt) return { main: own, sub: null }
    const replacement: Entry = { id: r.alt, side: "alt", missing: false }
    return alt ? { main: replacement, sub: own } : { main: own, sub: replacement }
  })
}

/** The dishes that lead the lines on the student's own menu: what a glance at the meal should name. */
export const leading = (view: MealView, alt: boolean): string[] =>
  linesOf(view, alt).flatMap(({ main }) => (main.missing || (main.alone && !alt) ? [] : [main.id]))

/** A dish's ingredients on a day: the day's own list, else the catalog's (a day can have an empty one). */
export const ingredientsOf = (d: Day, cat: Catalog, id: string): string[] | undefined => {
  const own = d.dishes[id]?.ingredients
  return own?.length ? own : entryOf(cat, id)?.ingredients
}

/** A dish as the day lists it, filled in from the catalog where the day lacks
 * the kcal or the ingredients. The allergen hints are read off those same
 * ingredients: the catalog's hints are for its own, latest list. */
export function facts(d: Day, cat: Catalog, id: string): DishFacts | undefined {
  const dish = d.dishes[id]
  if (!dish) return undefined
  const ingredients = ingredientsOf(d, cat, id)
  return { name: dish.name, kcal: dish.kcal ?? entryOf(cat, id)?.kcal, ingredients, allergens: allergenHints(dish.name, ingredients) }
}

/** A day's dish as its sheet shows it: its catalog entry, with what the day says over it. */
export function sheetDish(d: Day, cat: Catalog, id: string): CatalogDish | null {
  const dish = d.dishes[id]
  return dish ? { ...entryOf(cat, id), ...dish, ingredients: ingredientsOf(d, cat, id) } : null
}
