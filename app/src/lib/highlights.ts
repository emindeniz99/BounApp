// What sets a meal apart, in two or three dish names, for a meal shown
// closed: "Kahvaltı · Menemen, Kek, Tahin Helva". A rule over the published
// menus, no guessing; scripts/highlights.ts prints it for every meal of the
// last three months, and src/lib/highlights.test.ts keeps that table as a
// snapshot, so a change to the rule shows up as a diff a person reads.
//
// Breakfast (recorded since 2026-10-26) is about twelve items, most of them
// the same every day. Of the 54 breakfasts up to 2026-12-18 only Yumurta,
// Siyah Zeytin (both 100%) and Mısır Gevreği+Süt (98%) are on nearly every
// one; then Yeşil Zeytin 54%, Simit 46%, Salatalık 44%, and a long tail
// that rotates by weekday. So:
// - A staple, on STAPLE or more of the breakfasts in the BREAKFAST_DAYS days
//   before the date, is never named. With fewer than MIN_BREAKFASTS
//   breakfasts before it nothing is a staple: there is no "usual" yet.
// - The rest is ranked by NAMES, a table reviewed by hand over every
//   breakfast item name in the history: hot dishes, pastries and sweets
//   first, soup next, an item the table does not know after them;
//   cheeses, olives, greens, spreads, eggs and cereal are never named.
//   Within a rank the rarer comes first, then the menu's order.
// - At most MAX names; none at all when nothing ranks.
//
// Lunch and dinner name the main course (with the vegan dish the student's
// own list leads with, when "Vegan yiyorum" is on: lib/meal.ts linesOf),
// at most two; then one extra served at fewer than RARE of the lunches and
// dinners of the MEAL_DAYS days before; then the soup, if there is room.
// Rarity alone does not tell a dessert from a salad: a meal has three
// extras, a drink, then fruit, yoghurt, a salad or a dessert, and each
// salad is as rare as each dessert, so 50 of the 180 meals from 2026-10-02
// to 2026-12-31 had two rare extras, and in 16 of them the rarer was not a
// dessert. A drink can be rare too (Kefir, in one meal). EXTRA_WORDS,
// reviewed over the 200 extras of 2025-10-03 to 2026-12-31, names a dessert
// first, then any other extra (salads, meze, çiğ köfte); drinks, fruit and
// yoghurt never.
//
// Dishes are counted by dishKey (lib/favorites.ts), the app's one dish
// identity, so "Zy. Barbunya" and "Zeytinyağlı Barbunya" are one dish.
// The windows end the day before the date and count only published days,
// so a summary depends on the data, never on the day it is read.
import type { All, Category, Day, Variant } from "./api"
import { addDays } from "./dates"
import { dishKey } from "./favorites"
import type { Meal } from "./hours"
import { type MealView, linesOf } from "./meal"

export const BREAKFAST_DAYS = 56
export const STAPLE = 0.8
export const MIN_BREAKFASTS = 7
export const MEAL_DAYS = 364
export const RARE = 0.05
export const MAX = 3

export type Class = "hot" | "pastry" | "sweet" | "soup" | "plain"

// Every breakfast item of 2026-10-26 to 2026-12-31 (52 names, 47 dishes),
// read 2026-12-07, one line per dish: dishKey looks a name up by its dish
// group (job/dish_groups.json), so "Dere Otlu Poğaça" finds "Dereotlu
// Poğaça" and a spelling the groups join needs no line of its own. Each line
// is a name of its group. scripts/highlights.ts lists the names the table
// does not know.
const NAMES: Record<Class, readonly string[]> = {
  hot: ["Menemen", "Patates Kızartması", "Karışık Kızartma", "Biber Kızartması"],
  pastry: ["Pişi", "Poğaça", "Dereotlu Poğaça", "Peynirli Paçanga Böreği", "Rulo Börek", "Puf Börek", "Kat Kat", "Simit", "Açma"],
  sweet: ["Kek", "Tahin Helva"],
  soup: ["Çorba"],
  plain: [
    // eggs and cereal
    "Yumurta",
    "Mısır Gevreği+Süt",
    // cheese
    "Beyaz Peynir",
    "Kaşar Peynir",
    "Misket Peynir",
    "Çeçil Peynir",
    "Labne",
    "Üçgen Peynir",
    "Otlu Lor Peynir",
    // olives
    "Siyah Zeytin",
    "Yeşil Zeytin",
    "Soslu Zeytin",
    "Soslu Dilim Zeytin",
    "Izgara Zeytin",
    // spreads
    "Bal",
    "Tereyağı",
    "Reçel",
    "Tahin Pekmez",
    "Fındık Kreması",
    "Fındık Ezme",
    // vegetables, greens and fruit
    "Domates",
    "Salatalık",
    "Köy Biberi",
    "Sivri Biber",
    "Jülyen Havuç",
    "Yeşillik",
    "Roka",
    "Göbek + Roka",
    "Göbek+Tere/Roka/Kuzu Kulağı",
    "Tere/Roka/Kuzu Kulağı",
    "Portakal Dilim",
  ],
}

// Keyed when asked, not when the module loads: the groups arrive with
// all.json or dishes.json (lib/api.ts learnDishKeys), after this file runs.
const classes = () => new Map(Object.entries(NAMES).flatMap(([c, names]) => names.map((n) => [dishKey(n), c as Class])))

/** A breakfast item's class, or undefined when the table does not know the name. */
export const classOf = (name: string): Class | undefined => classes().get(dishKey(name))

// hot dishes, pastries and sweets; then soup; then an unknown item. Plain: never.
const RANK: Record<Class, number | null> = { hot: 0, pastry: 0, sweet: 0, soup: 1, plain: null }
const UNKNOWN = 2

// Words (as dishKey writes them) that make a lunch or dinner extra a
// dessert, or something never named: a drink, fruit, plain yoghurt. A
// dessert word wins: "Meyve Şekerpare", "Çilekli Puding", "Çikolatalı Meyve
// Salatası" are desserts. Misspellings are the university's own.
const DESSERT = new Set([
  "aşure", "baklava", "balım", "browni", "brownie", "burma", "cheescake", "cheesecake", "çikolatalı", "dondurma", "ekler",
  "güllaç", "helva", "helvası", "höşmerim", "kadayıf", "kalburabastı", "kazandibi", "kek", "kemalpaşa", "keşkül",
  "komposto", "magnolia", "muhallebi", "pasta", "profiterol", "puding", "revani", "sarma", "spangle", "spoonful",
  "sultan", "supangle", "sütlaç", "şekerpare", "şöbiyet", "şöleni", "tatlı", "tatlısı", "tayfir", "tiramisu",
  "tramisu", "trileçe", "triliçe", "tulumba", "vezirparmağı", "yuvası", "zerde",
])
const NEVER = new Set([
  "ayran", "çay", "elma", "gazoz", "içecek", "karpuz", "kavun", "kefir", "kola", "limonata", "mandalina", "meşrubat",
  "meyve", "meyveli", "muz", "soda", "suyu", "tea", "üzüm", "yoğurt", "çilek",
])

export type ExtraClass = "dessert" | "other" | "never"

/** What a lunch or dinner extra is, for naming it: by the words of its name. */
export function extraClass(name: string): ExtraClass {
  const words = dishKey(name).split(" ")
  if (words.some((w) => DESSERT.has(w))) return "dessert"
  return words.some((w) => NEVER.has(w)) ? "never" : "other"
}

/** The dishes each meal of each published day served, by dishKey: all its menus (standard, vegan or vegetarian), take-away left out. */
export type History = { dates: string[]; meals: Map<string, Partial<Record<Meal, ReadonlySet<string>>>> }

type Lists = Partial<Record<Meal, Partial<Record<Variant, string[]>>>>

/** The History of these days; `name` gives a dish id's name (undefined: unknown, left out). */
export function historyOf(days: Record<string, Lists>, name: (date: string, id: string) => string | undefined): History {
  const meals = new Map<string, Partial<Record<Meal, ReadonlySet<string>>>>()
  for (const [date, lists] of Object.entries(days)) {
    const day: Partial<Record<Meal, ReadonlySet<string>>> = {}
    for (const [meal, variants] of Object.entries(lists) as [Meal, Partial<Record<Variant, string[]>>][]) {
      const keys = new Set<string>()
      for (const [variant, ids] of Object.entries(variants)) {
        if (variant === "package") continue
        for (const id of ids ?? []) {
          const n = name(date, id)
          if (n) keys.add(dishKey(n))
        }
      }
      if (keys.size) day[meal] = keys
    }
    meals.set(date, day)
  }
  return { dates: [...meals.keys()].sort(), meals }
}

const fromAll = new WeakMap<All, History>()

/** The History of all.json, made once per file. */
export function historyOfAll(all: All): History {
  let h = fromAll.get(all)
  if (!h) {
    h = historyOf(all.days, (_, id) => all.dishes[id]?.name)
    fromAll.set(all, h)
  }
  return h
}

/** How many of these meals in the `days` days before `date` there were, and the share that served each dish. */
export function shares(h: History, date: string, meals: readonly Meal[], days: number): { count: number; share: (key: string) => number } {
  const from = addDays(date, -days)
  const counts = new Map<string, number>()
  let count = 0
  for (const d of h.dates) {
    if (d < from || d >= date) continue
    for (const meal of meals) {
      const keys = h.meals.get(d)?.[meal]
      if (!keys) continue
      count++
      for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1)
    }
  }
  return { count, share: (key) => (count ? (counts.get(key) ?? 0) / count : 0) }
}

export type Item = { id: string; name: string }

/** The breakfast items worth naming, best first: at most MAX ids. */
export function breakfastHighlight(items: readonly Item[], h: History, date: string): string[] {
  const { count, share } = shares(h, date, ["breakfast"], BREAKFAST_DAYS)
  const staples = count >= MIN_BREAKFASTS
  const known = classes()
  const seen = new Set<string>()
  const ranked: { id: string; rank: number; share: number; at: number }[] = []
  items.forEach((item, at) => {
    const key = dishKey(item.name)
    if (seen.has(key)) return
    seen.add(key)
    const c = known.get(key)
    const rank = c ? RANK[c] : UNKNOWN
    const s = share(key)
    if (rank === null || (staples && s >= STAPLE)) return
    ranked.push({ id: item.id, rank, share: s, at })
  })
  return ranked
    .sort((a, b) => a.rank - b.rank || a.share - b.share || a.at - b.at)
    .slice(0, MAX)
    .map((r) => r.id)
}

/** The lunch or dinner dishes worth naming, in order: at most two main courses, a rare extra, the soup if there is room. */
export function mealHighlight(view: MealView, categoryOf: (id: string) => Category | undefined, nameOf: (id: string) => string, vegan: boolean, h: History, date: string): string[] {
  // the student's own list: what leads each line, as lib/meal.ts leading() reads it
  const lines = linesOf(view, vegan).filter(({ main }) => !main.missing && !(main.alone && !vegan))
  const of = (c: Category) => lines.filter((l) => categoryOf(l.main.id) === c)
  const out = of("main")
    .flatMap((l) => (vegan && l.sub ? [l.main.id, l.sub.id] : [l.main.id]))
    .slice(0, 2)
  const { share } = shares(h, date, ["lunch", "dinner"], MEAL_DAYS)
  const extra = of("extra")
    .map((l, at) => ({ id: l.main.id, kind: extraClass(nameOf(l.main.id)), share: share(dishKey(nameOf(l.main.id))), at }))
    .filter((e) => e.kind !== "never" && e.share < RARE)
    .sort((a, b) => Number(a.kind === "other") - Number(b.kind === "other") || a.share - b.share || a.at - b.at)[0]
  if (extra) out.push(extra.id)
  const soup = of("soup")[0]
  if (soup && out.length < MAX) out.push(soup.main.id)
  return out
}

/** The ids to name for one meal of a day file. */
export function highlightOf(d: Day, meal: Meal, view: MealView, vegan: boolean, h: History): string[] {
  const name = (id: string) => d.dishes[id]?.name ?? ""
  if (meal === "breakfast") return breakfastHighlight(view.rows.map((r) => ({ id: r.id, name: name(r.id) })), h, d.date)
  return mealHighlight(view, (id) => d.dishes[id]?.category, name, vegan, h, d.date)
}
