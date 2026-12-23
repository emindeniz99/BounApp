// A day's lunch and dinner as a story-sized image (1080x1920) to share on
// WhatsApp or Instagram. Drawn on a canvas in the browser: no server.
// storyOf picks what the image says, drawStory lays it out on any 2D
// context (tests pass a fake one), storyPng and shareImage do the browser part.
import { colors, fontFamily } from "../design/tokens"
import type { Strings } from "../i18n"
import { ANIMALS, NOT_VEGETARIAN, animals } from "./animal"
import { type Catalog, type Day, dayDishName } from "./api"
import type { Meal } from "./hours"
import { ingredientsOf, linesOf, mealView } from "./meal"

export const STORY = { width: 1080, height: 1920 } as const

export type StoryRow = { name: string; detail: string }
export type StoryMeal = { heading: string; rows: StoryRow[]; note?: string; warnings?: string[] }
export type Story = { lang: "tr" | "en"; title: string; tagline: string; meals: StoryMeal[]; link: string }

const SHARED: readonly Meal[] = ["lunch", "dinner"]

/** What the image of a day says: its lunch and dinner as the menu lists them
 * (lib/meal.ts), the dishes that lead each line, with the dishes under them as
 * a note ("Vegan: ..."). With `vegan` the vegan dishes lead, as in the app.
 * A dish the image calls vegan whose own list names an animal product is
 * named in a warning, as on its row in the app.
 * Null when the day has neither meal. */
export function storyOf(date: string, d: Day, cat: Catalog, lang: "tr" | "en", t: Strings, title: string, vegan = false): Story | null {
  const name = (id: string) => dayDishName(d, cat, id, lang)
  const meals: StoryMeal[] = []
  for (const meal of SHARED) {
    const view = mealView(d, meal)
    if (!view.rows.length) continue
    const lines = linesOf(view, vegan)
    // a dish only the second menu has leads only on that menu's image, and is in the note otherwise
    const rows = lines.flatMap(({ main }) => {
      if (main.missing || (main.alone && !vegan)) return []
      const kcal = d.dishes[main.id]!.kcal
      return [{ name: name(main.id), detail: kcal ? `${kcal} ${t.kcal}` : "" }]
    })
    const under = lines.flatMap(({ main, sub }) => (sub ? [sub] : main.alone && !vegan ? [main] : []))
    const label = view.kind && t.kinds[vegan ? "standard" : view.kind]
    const called = vegan ? lines.flatMap(({ main }) => (main.missing || main.side === "standard" ? [] : [main])) : under
    const warned = new Map<string, string[]>() // "İçindekilerde süt ürünü var" -> the dishes
    for (const e of view.kind ? called : []) {
      const found = animals(ingredientsOf(d, cat, e.twin ?? e.id), view.kind === "vegetarian" ? NOT_VEGETARIAN : ANIMALS)
      if (!found.length) continue
      const text = t.contains(found.map((a) => t.animals[a]).join(", "))
      warned.set(text, [...(warned.get(text) ?? []), name(e.id)])
    }
    meals.push({
      heading: t.meals[meal],
      rows,
      ...(label && under.length ? { note: `${label}: ${under.map((e) => name(e.id)).join(", ")}` } : {}),
      warnings: [...warned].map(([text, dishes]) => `${text}: ${dishes.join(", ")}`),
    })
  }
  if (!meals.length) return null
  return { lang, title, tagline: t.storyTagline, meals, link: `boun.app/menu/?date=${date}` }
}

/** The parts of a 2D canvas context the drawing uses. */
export type StoryCanvas = Pick<CanvasRenderingContext2D, "fillStyle" | "strokeStyle" | "lineWidth" | "font" | "textAlign" | "textBaseline" | "fillRect" | "fillText" | "measureText" | "beginPath" | "rect" | "roundRect" | "fill" | "moveTo" | "lineTo" | "stroke">

const c = (name: keyof typeof colors) => colors[name].light // the image looks the same in light and dark mode
const font = (weight: number, size: number) => `${weight} ${size}px ${fontFamily}`
const M = 72 // side margin
const PAD = 44 // inside a card
const CARD_W = STORY.width - 2 * M
const TEXT_W = CARD_W - 2 * PAD
const CARDS_END = STORY.height - 250 // Instagram covers the bottom of a story with its reply bar
const FOOTER_Y = STORY.height - 170

/** Lines of `text` no wider than `width`, at most `max` of them; the last ends in "…" if cut. */
export function wrap(ctx: StoryCanvas, text: string, width: number, max: number): string[] {
  const fits = (s: string) => ctx.measureText(s).width <= width
  const lines: string[] = []
  let line = ""
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (fits(next)) {
      line = next
      continue
    }
    if (line) lines.push(line)
    line = word
    while (!fits(line)) {
      // one word wider than the line: break it where it overflows
      let cut = line.length - 1
      while (cut > 1 && !fits(line.slice(0, cut))) cut--
      lines.push(line.slice(0, cut))
      line = line.slice(cut)
    }
  }
  if (line) lines.push(line)
  if (lines.length <= max) return lines
  let last = `${lines.slice(max - 1).join(" ")}…`
  while (last.length > 1 && !fits(last)) last = `${last.slice(0, -2).trimEnd()}…`
  return [...lines.slice(0, max - 1), last]
}

type Sizes = { name: number; detail: number; heading: number; gap: number }
const sizesAt = (name: number): Sizes => ({ name, detail: Math.round(name * 0.78), heading: Math.round(name * 0.7), gap: Math.round(name * 0.55) })

/** A row's name lines: beside its kcal, which sits at the end of the first line. */
function nameLines(ctx: StoryCanvas, row: StoryRow, s: Sizes, lines: number): string[] {
  ctx.font = font(600, s.detail)
  const kcal = row.detail ? ctx.measureText(row.detail).width + 24 : 0
  ctx.font = font(650, s.name)
  return wrap(ctx, row.name, TEXT_W - kcal, lines)
}

// A meal as drawn: `more` counts the rows left out of a menu too long for the image.
type Drawn = StoryMeal & { more: number }
type Fit = { s: Sizes; lines: number; meals: Drawn[] }

function mealHeight(ctx: StoryCanvas, meal: Drawn, s: Sizes, lines: number): number {
  let h = PAD + s.heading * 1.3 + s.gap * 0.6
  meal.rows.forEach((row, i) => {
    h += (i ? s.gap : 0) + nameLines(ctx, row, s, lines).length * s.name * 1.25
  })
  if (meal.more) h += s.gap + s.detail * 1.35
  for (const { lines } of notesOf(ctx, meal, s)) h += s.gap + lines.length * s.detail * 1.35
  return h + PAD
}

/** What stands under a meal's rows: the other menu's dishes, then the warnings. */
function notesOf(ctx: StoryCanvas, meal: Drawn, s: Sizes): { color: string; lines: string[] }[] {
  ctx.font = font(600, s.detail)
  return [
    ...(meal.note ? [{ color: c("accent"), lines: wrap(ctx, meal.note, TEXT_W, 2) }] : []),
    ...(meal.warnings ?? []).map((w) => ({ color: c("fg"), lines: wrap(ctx, w, TEXT_W, 3) })),
  ]
}

const GAP_BETWEEN = 28 // between the two cards

/** The largest type at which the cards fit in `room`, names on two lines, then on
 * one; failing that, the smallest type with the longest meal's last rows left out. */
function fit(ctx: StoryCanvas, meals: readonly StoryMeal[], room: number): Fit {
  const drawn: Drawn[] = meals.map((m) => ({ ...m, rows: [...m.rows], more: 0 }))
  const height = (s: Sizes, lines: number) => drawn.reduce((sum, m) => sum + mealHeight(ctx, m, s, lines), 0) + GAP_BETWEEN * (drawn.length - 1)
  for (const lines of [2, 1]) {
    for (let size = 46; size >= 24; size -= 2) {
      if (height(sizesAt(size), lines) <= room) return { s: sizesAt(size), lines, meals: drawn }
    }
  }
  const s = sizesAt(24)
  while (height(s, 1) > room) {
    const longest = drawn.reduce((a, b) => (b.rows.length > a.rows.length ? b : a))
    if (longest.rows.length <= 1) break
    longest.rows.pop()
    longest.more++
  }
  return { s, lines: 1, meals: drawn }
}

/** Draws the story; returns the dish name size it chose so everything fits. */
export function drawStory(ctx: StoryCanvas, story: Story): { nameSize: number } {
  ctx.fillStyle = c("hero")
  ctx.fillRect(0, 0, STORY.width, STORY.height)
  ctx.textAlign = "left"
  ctx.textBaseline = "alphabetic"

  ctx.fillStyle = c("hero-fg")
  ctx.font = font(800, 60)
  ctx.fillText("boun.app", M, 190)
  ctx.fillStyle = c("hero-muted")
  ctx.font = font(600, 34)
  ctx.fillText(story.tagline, M, 242)

  ctx.fillStyle = c("hero-fg")
  ctx.font = font(800, 76)
  let y = 268
  for (const line of wrap(ctx, story.title, STORY.width - 2 * M, 2)) {
    y += 84
    ctx.fillText(line, M, y)
  }
  const top = y + 44

  const { s, lines, meals } = fit(ctx, story.meals, CARDS_END - top)
  y = top
  for (const meal of meals) {
    const h = mealHeight(ctx, meal, s, lines)
    ctx.fillStyle = c("surface")
    ctx.beginPath()
    if (ctx.roundRect) ctx.roundRect(M, y, CARD_W, h, 40)
    else ctx.rect(M, y, CARD_W, h) // Safari before 16 draws square corners rather than no image
    ctx.fill()

    let at = y + PAD + s.heading
    ctx.fillStyle = c("accent")
    ctx.font = font(800, s.heading)
    ctx.fillText(meal.heading.toLocaleUpperCase(story.lang), M + PAD, at)
    at += s.heading * 0.3 + s.gap * 0.6

    meal.rows.forEach((row, i) => {
      if (i) {
        ctx.strokeStyle = c("line")
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(M + PAD, at + s.gap / 2)
        ctx.lineTo(M + PAD + TEXT_W, at + s.gap / 2)
        ctx.stroke()
        at += s.gap
      }
      const names = nameLines(ctx, row, s, lines)
      if (row.detail) {
        ctx.fillStyle = c("muted")
        ctx.font = font(600, s.detail)
        ctx.textAlign = "right"
        ctx.fillText(row.detail, M + PAD + TEXT_W, at + s.name * 1.25 - s.name * 0.27)
        ctx.textAlign = "left"
      }
      ctx.fillStyle = c("fg")
      ctx.font = font(650, s.name)
      for (const line of names) {
        at += s.name * 1.25
        ctx.fillText(line, M + PAD, at - s.name * 0.27)
      }
    })
    if (meal.more) {
      at += s.gap + s.detail * 1.35
      ctx.fillStyle = c("muted")
      ctx.font = font(650, s.detail)
      ctx.fillText(`+${meal.more}`, M + PAD, at - s.detail * 0.3)
    }
    for (const { color, lines } of notesOf(ctx, meal, s)) {
      at += s.gap
      ctx.fillStyle = color
      for (const line of lines) {
        at += s.detail * 1.35
        ctx.fillText(line, M + PAD, at - s.detail * 0.3)
      }
    }
    y += h + GAP_BETWEEN
  }

  ctx.fillStyle = c("hero-muted")
  ctx.font = font(600, 32)
  ctx.fillText(story.link, M, FOOTER_Y)
  return { nameSize: s.name }
}

const SAMPLE = "boun.app ÇĞİÖŞÜçğıöşü…·"

/** The story as a PNG, with Inter (Latin and Turkish letters) loaded first. */
export async function storyPng(story: Story): Promise<Blob> {
  await Promise.all([500, 600, 650, 800].map((w) => document.fonts.load(font(w, 40), SAMPLE))).catch(() => undefined)
  const canvas = document.createElement("canvas")
  canvas.width = STORY.width
  canvas.height = STORY.height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("no 2D canvas")
  drawStory(ctx, story)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("the PNG could not be made"))), "image/png"))
}

/** Opens the phone's share sheet with the image, or downloads it where sharing files is not offered. */
export async function shareImage(png: Blob, fileName: string, title: string): Promise<"shared" | "cancelled" | "downloaded"> {
  const file = new File([png], fileName, { type: "image/png" })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return "shared"
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled"
      // NotAllowedError (the tap's permission ran out) and others: download instead
    }
  }
  const url = URL.createObjectURL(png)
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return "downloaded"
}
