// Allergen hints from the words of a dish's ingredient list and of its name:
// job/allergens.json holds the words, and job/dishes.py applies the same rule
// for dishes.json. The app runs it too because a day's own list can differ
// from the catalog's ("Patates Graten" has two recipes, one with egg).
// Both test suites check job/tests/fixtures/allergens.txt, every ingredient
// and dish name of the menu history with its hints. A hint says what the
// words say, never that a dish is free of anything.
import table from "../../../job/allergens.json" with { type: "json" }

type Rule = { words: string[]; not?: string[] }

/** Turkish lower case with single spaces, as the words are written. */
export const lower = (text: string) => text.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim()

/** The words, each at the start of a word: "un" finds "Unu", not "Turunç". What stands before the word
 * is $1: a lookbehind would be shorter, but Safari before 16.4 throws at one (browsers.test.ts). */
const pattern = (words: string[]) => new RegExp(`(^|[^\\p{L}])(?:${words.join("|")})`, "gu")

const RULES = Object.entries(table.allergens as Record<string, Rule>).map(([allergen, { words, not }]) => ({ allergen, find: pattern(words), not: not && pattern(not) }))

/** The allergens the words of a dish's name and ingredient list hint at. */
export function allergenHints(name: string, ingredients: readonly string[] = []): string[] {
  const text = lower([name, ...ingredients].join(" ; "))
  return RULES.flatMap(({ allergen, find, not }) => ((not ? text.replace(not, "$1 ") : text).search(find) >= 0 ? [allergen] : []))
}
