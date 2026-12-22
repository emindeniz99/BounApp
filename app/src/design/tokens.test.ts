// DESIGN.md is the design contract and tokens.ts is what the app draws with.
// Each drifted from the other once in an earlier project, with nothing
// failing. This test fails when a token exists on one side only or differs,
// when a text colour pair a component uses drops below WCAG AA, and when a
// component uses a step that is not on the spacing scale.
import { globSync, readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import { parse } from "yaml"
import { colors, rounded, spacing, typography } from "./tokens"

const source = readFileSync(new URL("../../DESIGN.md", import.meta.url), "utf8")
const front = parse(source.split(/^---$/m)[1] ?? "") as {
  colors: Record<string, string>
  typography: Record<string, Record<string, string | number>>
  rounded: Record<string, string>
  spacing: Record<string, string>
  components: Record<string, Record<string, string>>
}

function resolve(value: string): string {
  const m = /^\{(\w+)\.([\w.-]+)\}$/.exec(value)
  if (!m) return value
  const group = (front as unknown as Record<string, Record<string, string>>)[m[1]!]
  const target = group?.[m[2]!]
  if (target === undefined) throw new Error(`${value} points nowhere`)
  return resolve(target)
}

describe("DESIGN.md and tokens.ts hold the same tokens", () => {
  test("colours, light and dark", () => {
    const fromDoc: Record<string, { light: string; dark: string }> = {}
    for (const [name, value] of Object.entries(front.colors)) {
      if (name === "primary" || name.endsWith("-dark")) continue
      fromDoc[name] = { light: value, dark: front.colors[`${name}-dark`] ?? value }
    }
    const darkOnly = Object.keys(front.colors).filter((n) => n.endsWith("-dark") && !(n.slice(0, -5) in front.colors))
    expect(darkOnly).toEqual([])
    expect(fromDoc).toEqual(colors)
    expect(resolve(front.colors.primary!)).toBe(colors.accent.light)
  })

  test("typography", () => {
    const fromDoc = Object.fromEntries(
      Object.entries(front.typography).map(([name, t]) => {
        expect(t.fontFamily, name).toBe("Inter")
        const { fontFamily: _, ...rest } = t
        return [name, rest]
      }),
    )
    expect(fromDoc).toEqual(typography)
  })

  // px stays as it is when a student sets larger text in the browser (WCAG 1.4.4).
  test("text sizes are in rem, so they follow the browser's", () => {
    expect(Object.entries(typography).filter(([, t]) => !/^[\d.]+rem$/.test(t.fontSize))).toEqual([])
  })

  test("radii and spacing", () => {
    expect(front.rounded).toEqual(rounded)
    expect(front.spacing).toEqual(spacing)
  })
})

// Panda passes a step it does not know through as it is: px: "2.5" is no 10px, it is 2.5px. The compiler
// says nothing (its strictTokens would, but it also refuses every "38px" the design has), and six paddings
// were lost that way.
test("every spacing step in the source is on the scale", () => {
  const src = new URL("../", import.meta.url)
  const property = /\b(?:[mp][xytrblse]?|(?:margin|padding|inset|scroll(?:Margin|Padding))\w*|gap|(?:row|column)Gap|space[XY]|top|right|bottom|left): ([^,}\n]+)/g
  const files = globSync("**/*.{ts,tsx}", { cwd: src }).filter((f) => !f.includes(".test."))
  const unknown = files.flatMap((f) =>
    [...readFileSync(new URL(f, src), "utf8").matchAll(property)].flatMap(([use, value]) =>
      [...value!.matchAll(/"-?([\d.]+)"/g)].filter(([, step]) => step !== "0" && !(step! in spacing)).map(() => `${f}: ${use}`),
    ),
  )
  expect(files.length).toBeGreaterThan(50)
  expect(unknown).toEqual([])
})

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe("every text pair a component uses is readable", () => {
  // The chevron is an icon, so it needs the non-text minimum (3:1); the
  // rest carry text and need 4.5:1 (WCAG 2.2 AA).
  const ICONS = new Set(["chevron", "chevron-dark"])
  const pairs = Object.entries(front.components).filter(([, c]) => c.backgroundColor && c.textColor)

  test.each(pairs)("%s", (name, c) => {
    const ratio = contrast(resolve(c.backgroundColor!), resolve(c.textColor!))
    expect(ratio, `${name}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(ICONS.has(name) ? 3 : 4.5)
  })

  test("a component's dark entry names only colours that have a dark value", () => {
    for (const [name, c] of Object.entries(front.components)) {
      if (!name.endsWith("-dark")) continue
      for (const v of [c.backgroundColor, c.textColor].filter(Boolean)) {
        const token = /\{colors\.([\w-]+)\}/.exec(v!)?.[1]
        expect(token && (token.endsWith("-dark") || !(`${token}-dark` in front.colors)), `${name}: ${v}`).toBe(true)
      }
    }
  })
})
