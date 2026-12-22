// The table job/tests/fixtures/allergens.txt: every ingredient and dish name
// of the menu history with the allergens its words hint at (lib/allergens.ts,
// job/dishes.py). scripts/allergens.ts writes it, both test suites check it.
import { allergenHints } from "../src/lib/allergens.ts"

const HEADER = `Every ingredient and every dish name of the menu history with the allergens its
words hint at (job/allergens.json); "-" is none. A dish's hints are those of its
name and of its ingredients together, so a name with "-" may still get hints
from its list. After a change to the words, read the diff of this file and
accept it with \`pnpm test -u\`; app/scripts/allergens.ts adds new names.
`
const line = (word: string, hints: string[]) => `${word} | ${hints.join(", ") || "-"}`

export function table(ingredients: string[], names: string[]): string {
  const rows = (words: string[], hints: (word: string) => string[]) => [...new Set(words)].sort().map((w) => line(w, hints(w)))
  return [HEADER, "# Ingredients", "", ...rows(ingredients, (i) => allergenHints("", [i])), "", "# Dish names", "", ...rows(names, (n) => allergenHints(n)), ""].join("\n")
}

/** The words of a written table, without their hints. */
export function wordsOf(text: string): { ingredients: string[]; names: string[] } {
  const [ingredients, names] = text.split("# Ingredients")[1]!.split("# Dish names").map((part) => part.split("\n").flatMap((l) => (l.includes(" | ") ? [l.split(" | ")[0]!] : [])))
  return { ingredients: ingredients!, names: names! }
}
