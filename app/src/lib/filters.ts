// Dish filters for the meal lists: no meat, under 600 kcal, without chosen
// allergens. They never hide a dish: a dish that fails one is dimmed with the
// reason, so the student still sees the whole menu.
//
// Meat, like the allergen hints the job derives (job/dishes.py), is a hint
// read from words: the dish's name and the university's ingredient list. It
// leans one way on purpose. A dish counts as meatless only when its list
// names no meat, or its name says so ("Etsiz", "Vegan", "Zy."); a dish with
// neither is "unknown", not meatless.

export type Filters = { noMeat: boolean; under600: boolean; without: string[] }
export const NO_FILTERS: Filters = { noMeat: false, under600: false, without: [] }
export const KCAL_LIMIT = 600

/** The allergens a student can filter on, in the order the job lists them. */
export const ALLERGENS = ["gluten", "eggs", "fish", "peanuts", "soy", "milk", "nuts", "celery", "mustard", "sesame"] as const

export type MeatHint = { kind: "meat"; word: string } | { kind: "none" } | { kind: "unknown" }

const W = "(?:^|[^\\p{L}])" // a keyword starts a word; suffixes still count ("tavuğu", "kıymalı")
/** Finds one of the words; the word itself is group 1. */
const words = (list: string[]) => new RegExp(`${W}((?:${list.join("|")})\\p{L}*)`, "u")

// Always meat, wherever they appear. Checked against the catalog's dish
// names and ingredient lists (2026-12-07).
const MEAT = words([
  "et(?:i|li|in|ler|leri)?(?!\\p{L})", // "et", "dana eti", "etli"; not "etsiz"
  "dana",
  "kuzu(?! kula)", // "kuzu kulağı" is sorrel, a salad green
  "tavu[kğ]",
  "pili[çc]",
  "hindi(?:li|si)?(?!\\p{L})", // not "hindistan cevizi"
  "kıyma(?!sız)", // "kıymasız" means without mince
  "kuşbaşı",
  "ciğer",
  "sucuk",
  "salam(?!ura)", // "salamura yaprak" is brined vine leaves
  "sosis",
  "pastırma",
  "jambon",
  "kokoreç",
  "işkembe",
  "kemik",
  "bonfile",
  "biftek",
  "antrikot",
  "pirzola",
  "kanat",
  "nugget",
  "şi?nitzel",
  "schnitzel",
  "cordon bleu",
  "bolonez",
  "iskender",
  "lahmacun",
  "cantık",
  "hünkar",
  "ali ?nazik",
  "karnıyarık",
  "beef",
  "chicken",
  "balı[kğ]",
  "alabalı[kğ]",
  "mezgit",
  "somon",
  "hamsi",
  "levrek",
  "çupra",
  "palamut",
  "uskumru",
  "sardalya",
  "karides",
  "kalamar",
  "midye",
  "ahtapot",
])

// Usually meat at this cafeteria, unless the name says otherwise.
const MOSTLY_MEAT = words([
  "köfte(?!lik)", // "köftelik bulgur" is a grain
  "kebap",
  "kebab",
  "döner",
  "mantı",
  "(?:ham)?burger",
  "kavurma",
  "musakka",
  "oturtma",
  "tantuni",
  "fajita",
  "dolma(?!lık)", // "dolmalık biber" is a pepper, "dolmalık fıstık" a pine nut
  "sarma",
  "paçanga",
])
// Phrases removed before MOSTLY_MEAT is matched: meatless dishes of those kinds.
const MEATLESS_KINDS = ["mercimek köfte", "patates köfte", "nohut köfte", "sebze köfte", "bulgur köfte", "fellah köfte", "harput köfte", "çiğ köfte", "mantar tantuni", "sebze musakka", "fasulye kavurma", "mantar kavurma"]
// A name with one of these says the dish has no meat.
const SAYS_MEATLESS = new RegExp(`${W}(?:etsiz|kıymasız|vegan|vejetaryen|zeytinyağlı|zy(?!\\p{L}))`, "u")

/** Turkish lower case, with the dotted capital's stray combining dot removed. */
const norm = (text: string) => text.toLocaleLowerCase("tr").replace(/̇/g, "").replace(/\s+/g, " ")

const strip = (text: string) => MEATLESS_KINDS.reduce((t, phrase) => t.replaceAll(phrase, " "), text)

/** Whether a dish has meat, by its name and ingredient list. */
export function meatHint(name: string, ingredients: readonly string[] = []): MeatHint {
  const n = norm(name)
  const list = norm(ingredients.join(" ; "))
  const strong = MEAT.exec(n) ?? MEAT.exec(list)
  if (strong) return { kind: "meat", word: strong[1]! }
  const saysMeatless = SAYS_MEATLESS.test(n)
  if (!saysMeatless) {
    const weak = MOSTLY_MEAT.exec(strip(n)) ?? MOSTLY_MEAT.exec(strip(list))
    if (weak) return { kind: "meat", word: weak[1]! }
  }
  if (ingredients.length > 0 || saysMeatless) return { kind: "none" }
  return { kind: "unknown" }
}

/** What the filters need to know about a dish. allergens: what its name and list hint at. */
export type DishFacts = { name: string; kcal?: number; ingredients?: readonly string[]; allergens?: readonly string[] }

export type Reason =
  | { kind: "meat"; word: string }
  | { kind: "kcal"; kcal: number }
  | { kind: "noKcal" }
  | { kind: "allergens"; allergens: string[] }
  | { kind: "noList" } // meat or an allergen cannot be told without an ingredient list

/** Why a dish fails the filters, in the order the filters are listed; none when it passes. */
export function reasons(f: Filters, dish: DishFacts): Reason[] {
  const out: Reason[] = []
  let noList = false
  if (f.noMeat) {
    const meat = meatHint(dish.name, dish.ingredients)
    if (meat.kind === "meat") out.push(meat)
    else if (meat.kind === "unknown") noList = true
  }
  if (f.under600) {
    if (dish.kcal === undefined) out.push({ kind: "noKcal" })
    else if (dish.kcal >= KCAL_LIMIT) out.push({ kind: "kcal", kcal: dish.kcal })
  }
  if (f.without.length > 0) {
    const found = ALLERGENS.filter((a) => f.without.includes(a) && dish.allergens?.includes(a))
    if (found.length > 0) out.push({ kind: "allergens", allergens: found })
    // the name can say that a dish has an allergen, only a list that it names none
    if (!dish.ingredients?.length && found.length < f.without.length) noList = true
  }
  if (noList) out.push({ kind: "noList" })
  return out
}

export const active = (f: Filters) => f.noMeat || f.under600 || f.without.length > 0
