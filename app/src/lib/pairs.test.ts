// Every meal with a vegan menu (and every vegetarian one before it), read
// the way the list reads it, kept as a reviewed table. The pairing rule in
// meal.ts decides which plate a vegan is told to take instead of which; a
// change to it (a qualifier word, the main-course rule) must show up here as
// a diff a person reads, not slip through because the few hand-picked days
// in meal.test.ts still pass. fixtures/alt-meals.json is the data branch's
// meals in short, written by scripts/pairs.ts; after a rule change, read the
// diff of the .txt tables and accept it with `pnpm test -u`.
import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import { type AltMeals, counts, describeMeal, expand, table } from "../../scripts/pairTable"
import { dishKey } from "./favorites"
import { mealView } from "./meal"

const all = expand(JSON.parse(readFileSync(new URL("fixtures/alt-meals.json", import.meta.url), "utf8")) as AltMeals)
const vegan = all.filter((m) => m.kind === "vegan")
const vegetarian = all.filter((m) => m.kind === "vegetarian")

describe("the pairs over the whole menu history", { timeout: 30_000 }, () => {
  test("the data: 131 vegan meals from 2026-10-26, 4821 vegetarian ones before", () => {
    expect(vegan.length).toBe(131)
    expect(vegetarian.length).toBe(4821)
    expect(vegan[0]!.date).toBe("2026-10-26")
  })

  test("every vegan meal, as reviewed", async () => {
    await expect(table(vegan)).toMatchFileSnapshot("fixtures/pairs-vegan.txt")
  })

  test("the vegetarian meals: the counts, every 100th meal, and each meal read differently from before", async () => {
    const read = vegetarian.map(describeMeal)
    const sample = read.filter((text, i) => i % 100 === 0 || /\n {2}(alone|was) /.test(text))
    await expect(`${counts(vegetarian)}\n\n${sample.join("\n")}\n`).toMatchFileSnapshot("fixtures/pairs-vegetarian.txt")
  })

  // The 2026-12-08 bug: Zy.Barbunya under its vegan id was both "instead of
  // Kol Böreği" and a row of its own. Each dish of each menu must show once.
  test("every dish of both menus shows exactly once, and a pair never crosses categories", () => {
    for (const m of all) {
      const d = m.day
      const view = mealView(d, m.meal)
      const shown = view.rows.flatMap((r) => [r.id, ...(r.alt ? [r.alt] : []), ...(r.twin ? [r.twin] : [])])
      const listed = [...new Set([...d.meals[m.meal]!.standard!, ...d.meals[m.meal]![m.kind]!])]
      const byName = (ids: string[]) => new Set(ids.map((id) => dishKey(d.dishes[id]!.name)))
      expect(new Set(shown).size, `${m.date} ${m.meal}`).toBe(shown.length)
      expect(byName(shown), `${m.date} ${m.meal}`).toEqual(byName(listed))
      for (const r of view.rows) if (r.alt) expect(d.dishes[r.alt]!.category, `${m.date} ${m.meal}`).toBe(d.dishes[r.id]!.category)
    }
  })
})
