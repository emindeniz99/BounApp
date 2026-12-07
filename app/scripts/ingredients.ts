// Every distinct ingredient string in the menu history, for reviewing the
// animal-product table in src/lib/animal.ts. Reads a checkout of the data
// branch: `git worktree add ../data origin/data`, then
//   node scripts/ingredients.ts ../data
// It prints the counts, then each item the table does not name, most used
// first; an animal product among them belongs in the table.
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { animalsOf, items } from "../src/lib/animal.ts"

type Day = { dishes: Record<string, { ingredients?: string[] }> }

const root = process.argv[2]
if (!root) throw new Error("usage: node scripts/ingredients.ts <data branch checkout>")

const strings = new Map<string, number>()
const daysDir = join(root, "days")
const files = readdirSync(daysDir).flatMap((year) => readdirSync(join(daysDir, year)).map((f) => join(daysDir, year, f)))
const sources = [...files, join(root, "dishes.json")]
for (const file of sources) {
  const data = JSON.parse(readFileSync(file, "utf8")) as Day
  for (const dish of Object.values(data.dishes)) {
    for (const s of dish.ingredients ?? []) strings.set(s, (strings.get(s) ?? 0) + 1)
  }
}

const unknown = new Map<string, number>()
let flagged = 0
for (const [s, n] of strings) {
  if (animalsOf(s).length) flagged++
  for (const item of items(s)) if (!animalsOf(item).length) unknown.set(item, (unknown.get(item) ?? 0) + n)
}
const cased = new Set([...strings.keys()].map((s) => s.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim()))
console.log(`${files.length} day files; ${strings.size} distinct ingredient strings, ${cased.size} after casing and spaces; ${flagged} name an animal product`)
console.log(`${unknown.size} items the table does not name:`)
for (const [item, n] of [...unknown].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "tr"))) console.log(`${String(n).padStart(6)}  ${item}`)
