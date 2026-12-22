// Allergen hints decide what a student with an allergy sees under a dish and
// what "without fish" lets pass, so a missed word is the costly mistake. The
// table is every ingredient and dish name of the menu history with its hints;
// job/tests/test_dishes.py checks the same file against the job's rule, so
// the app and dishes.json cannot come to disagree.
import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import { table, wordsOf } from "../../scripts/allergenTable"
import { allergenHints } from "./allergens"
import { ALLERGENS } from "./filters"

const FILE = new URL("../../../job/tests/fixtures/allergens.txt", import.meta.url)

test("every ingredient and dish name of the history has its reviewed hints", async () => {
  const { ingredients, names } = wordsOf(readFileSync(FILE, "utf8"))
  expect(ingredients.length).toBeGreaterThan(300)
  expect(names.length).toBeGreaterThan(1000)
  await expect(table(ingredients, names)).toMatchFileSnapshot(FILE.pathname)
})

test("the name and the list are read together, in the order the filters list them", () => {
  expect(allergenHints("Balık Pane", ["Mezgit Fileto Pane", "Patates", "Sıvıyağ"])).toEqual(["gluten", "eggs", "fish"])
  expect(allergenHints("Etsiz Mantı", ["Yoğurt", "Donuk Mantı"])).toEqual(["gluten", "eggs", "soy", "milk"])
  const all = allergenHints("", ["Tahin", "Hardal", "Kereviz", "Ceviz", "Süt", "Soya", "Yer Fıstığı", "Balık", "Yumurta", "Un"])
  expect(all).toEqual([...ALLERGENS])
})

test("capitals and double spaces do not hide a word", () => {
  expect(allergenHints("", ["İRMİK", "SÜZME  YOĞURT", "Antep  Fıstığı"])).toEqual(["gluten", "milk", "nuts"])
})
