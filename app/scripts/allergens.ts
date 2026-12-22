// Adds the ingredients and dish names of a checkout of the data branch to the
// reviewed table of allergen hints (scripts/allergenTable.ts):
// `git worktree add ../data origin/data`, then
//   node scripts/allergens.ts ../data
// Read the new lines: a word that misses an allergen, or hints at a wrong one,
// is fixed in job/allergens.json.
import { readFileSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { lower } from "../src/lib/allergens.ts"
import { items } from "../src/lib/animal.ts"
import { table, wordsOf } from "./allergenTable.ts"

type Day = { dishes: Record<string, { name: string; ingredients?: string[] }> }

const root = process.argv[2]
if (!root) throw new Error("usage: node scripts/allergens.ts <data branch checkout>")

const file = new URL("../../job/tests/fixtures/allergens.txt", import.meta.url)
const { ingredients, names } = wordsOf(readFileSync(file, "utf8"))
const daysDir = join(root, "days")
for (const year of readdirSync(daysDir)) {
  for (const f of readdirSync(join(daysDir, year))) {
    for (const dish of Object.values((JSON.parse(readFileSync(join(daysDir, year, f), "utf8")) as Day).dishes)) {
      names.push(lower(dish.name))
      ingredients.push(...(dish.ingredients ?? []).flatMap(items))
    }
  }
}
writeFileSync(file, table(ingredients, names))
