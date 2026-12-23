// The oldest iPhones the site is for run Safari 15 (vite.config.ts). It throws at a regular expression with a
// lookbehind, which no build lowers, so one in a file read at the start kept the whole app from starting there.
import { globSync, readFileSync } from "node:fs"
import { expect, test } from "vitest"

test("no code has a lookbehind", () => {
  const files = globSync("src/**/*.{ts,tsx,js}", { cwd: new URL("..", import.meta.url) }).filter((file) => !file.includes(".test."))
  expect(files.length).toBeGreaterThan(50)
  expect(files.filter((file) => /\(\?<[=!]/.test(readFileSync(new URL(`../${file}`, import.meta.url), "utf8")))).toEqual([])
})
