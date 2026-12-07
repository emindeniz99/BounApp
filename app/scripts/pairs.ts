// How lib/meal.ts reads every meal on the data branch that has a standard
// menu and a vegan or vegetarian one. Reads a checkout of the data branch:
// `git worktree add ../data origin/data`, then
//   node scripts/pairs.ts ../data > pairs.txt
// It prints the counts and every meal's pairs, the second-menu dishes paired
// with nothing, the standard dishes the vegan menu leaves out, and dishes
// listed under two ids (scripts/pairTable.ts), and rewrites
// src/lib/fixtures/alt-meals.json, the same meals in short, which
// src/lib/pairs.test.ts snapshots.
import { readFileSync, readdirSync, writeFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { join } from "node:path"
import type { Day } from "../src/lib/api.ts"

// src/ imports without extensions, as Vite resolves them; Node does not.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context)
    } catch (e) {
      if (!specifier.startsWith(".")) throw e
      return next(`${specifier}.ts`, context)
    }
  },
})
const { compact, expand, table } = await import("./pairTable.ts")

const root = process.argv[2]
if (!root) throw new Error("usage: node scripts/pairs.ts <data branch checkout>")
const daysDir = join(root, "days")
const days = readdirSync(daysDir).flatMap((year) => readdirSync(join(daysDir, year)).map((f) => JSON.parse(readFileSync(join(daysDir, year, f), "utf8")) as Day))
const meals = compact(days)
writeFileSync(new URL("../src/lib/fixtures/alt-meals.json", import.meta.url), `${JSON.stringify(meals)}\n`)
const all = expand(meals)
for (const kind of ["vegan", "vegetarian"] as const) {
  process.stdout.write(`# ${kind}\n${table(all.filter((m) => m.kind === kind))}\n`)
}
