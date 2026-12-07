// What lib/highlights.ts names for each closed meal, for every breakfast,
// lunch and dinner of the last 13 weeks of published days. Reads a checkout
// of the data branch: `git worktree add ../data origin/data`, then
//   node scripts/highlights.ts ../data > highlights.txt
// It prints the table (scripts/highlightTable.ts): the breakfast names the
// class table does not know, then each meal's names with how often each was
// served in its window ("+ vegan": the same meal with "Vegan yiyorum" on,
// where it differs). It rewrites src/lib/fixtures/highlight-days.json, the
// days the table reads, in short, which src/lib/highlights.test.ts snapshots.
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
const { compact, expand, groupKeys, table } = await import("./highlightTable.ts")
const { learnDishKeys } = await import("../src/lib/api.ts")

const root = process.argv[2]
if (!root) throw new Error("usage: node scripts/highlights.ts <data branch checkout>")
const daysDir = join(root, "days")
const days = readdirSync(daysDir).flatMap((year) => readdirSync(join(daysDir, year)).map((f) => JSON.parse(readFileSync(join(daysDir, year, f), "utf8")) as Day))
learnDishKeys(groupKeys())
const short = compact(days)
writeFileSync(new URL("../src/lib/fixtures/highlight-days.json", import.meta.url), `${JSON.stringify(short)}\n`)
process.stdout.write(table(expand(short)))
