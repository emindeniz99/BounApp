import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import { STRINGS } from "../i18n"
import type { Catalog, Day } from "./api"
import { STORY, type Story, type StoryCanvas, drawStory, storyOf, wrap } from "./story"

const day: Day = {
  date: "2026-12-08",
  origin: "yemekhane",
  meals: {
    breakfast: { standard: ["870"] },
    lunch: { standard: ["25", "156", "72"], vegan: ["25", "379", "72"] },
    dinner: { standard: ["31", "1528"] },
  },
  dishes: {
    "870": { name: "Siyah Zeytin", category: "extra" },
    "25": { name: "Mahluta Çorba", category: "soup", kcal: 160 },
    "156": { name: "Etli Karışık Dolma", category: "main", kcal: 390 },
    "72": { name: "Meyve", category: "extra" },
    "379": { name: "Zeytinyağlı Taze Fasulye", category: "main" },
    "31": { name: "Ezogelin Çorba", category: "soup" },
    "1528": { name: "Tavuk Tikka", category: "main" },
  },
}
// 25 is an old id of dish 9025, whose catalog entry has the English name.
const cat: Catalog = { dishes: { "9025": { name: "Mahluta Çorba", name_en: "Mahluta Soup", category: "soup" } }, aliases: { "25": "9025" } }

describe("storyOf", () => {
  test("puts lunch and dinner on the image, standard menu in its order, breakfast left out", () => {
    const story = storyOf("2026-12-08", day, cat, "tr", STRINGS.tr, "Salı, 8 Aralık")!
    expect(story.meals.map((m) => m.heading)).toEqual(["Öğle", "Akşam"])
    expect(story.meals[0]!.rows).toEqual([
      { name: "Mahluta Çorba", detail: "160 kcal" },
      { name: "Etli Karışık Dolma", detail: "390 kcal" },
      { name: "Meyve", detail: "" },
    ])
    // the vegan menu's own main course is worth a line; its shared soup is not
    expect(story.meals[0]!.note).toBe("Vegan: Zeytinyağlı Taze Fasulye")
    expect(story.meals[1]!.note).toBeUndefined()
    expect(story.link).toBe("boun.app/menu/?date=2026-12-08")
  })

  test("speaks English with the catalog's English names, whatever id the day uses", () => {
    const story = storyOf("2026-12-08", day, cat, "en", STRINGS.en, "Tuesday 8 December")!
    expect(story.meals[0]!.heading).toBe("Lunch")
    expect(story.meals[0]!.rows[0]).toEqual({ name: "Mahluta Soup", detail: "160 kcal" })
    expect(story.meals[0]!.rows[1]!.name).toBe("Etli Karışık Dolma") // not translated yet: the Turkish name
  })

  test("follows the single list: every dish the vegan menu serves instead, and for a vegan student the vegan plate", () => {
    const d: Day = JSON.parse(readFileSync(new URL("fixtures/2026-12-07.json", import.meta.url), "utf8"))
    const lunch = storyOf("2026-12-07", d, { dishes: {} }, "tr", STRINGS.tr, "")!.meals[0]!
    expect(lunch.note).toBe("Vegan: Ispanak Graten, Ispanak Yemeği")
    const vegan = storyOf("2026-12-07", d, { dishes: {} }, "tr", STRINGS.tr, "", true)!.meals
    // the spinach stew is on the vegan menu beside the shared dishes; it replaces nothing, and the dessert is not on it
    expect(vegan[0]!.rows.map((r) => r.name)).toEqual(["Süzme Mercimek Çorba", "Ispanak Graten", "Nohutlu Pirinç Pilavı", "Domates Soslu Makarna", "Portakallı Gazoz", "Mercimekli Kuskus Salatası", "Ispanak Yemeği"])
    expect(vegan[0]!.note).toBe("Standart: Et Haşlama")
    // the chicken-stock soup and the dessert are not on the vegan menu, so not on the vegan image
    expect(vegan[1]!.rows.map((r) => r.name)).not.toContain("Tavuk Suyu Çorba")
    expect(vegan[1]!.rows.map((r) => r.name)).not.toContain("Hayrabolu Tatlısı")
  })

  test("says which dish called vegan lists an animal product, as the app's rows do", () => {
    // The image leaves the app, so the label must not travel without the warning:
    // of 2026-12-07 the vegan Ispanak Graten lists Süt and Kaşar, Ispanak Yemeği Yoğurt.
    const d: Day = JSON.parse(readFileSync(new URL("fixtures/2026-12-07.json", import.meta.url), "utf8"))
    const lunch = (vegan: boolean, lang: "tr" | "en" = "tr") => storyOf("2026-12-07", d, { dishes: {} }, lang, STRINGS[lang], "", vegan)!.meals[0]!
    expect(lunch(false).warnings).toEqual(["İçindekilerde süt ürünü var: Ispanak Graten, Ispanak Yemeği"])
    expect(lunch(true).warnings).toEqual(["İçindekilerde süt ürünü var: Ispanak Graten, Ispanak Yemeği"])
    expect(lunch(false, "en").warnings).toEqual(["Ingredients include dairy: Ispanak Graten, Ispanak Yemeği"])
  })

  test("reads the catalog's list when the day has none, and says nothing about dishes it does not call vegan", () => {
    const list = (id: string, ingredients: string[]): Catalog => ({ dishes: { [id]: { name: "x", category: "main", ingredients } } })
    const of = (c: Catalog) => storyOf("2026-12-08", day, c, "tr", STRINGS.tr, "")!.meals[0]!.warnings
    expect(of(list("379", ["Fasulye", "Yoğurt"]))).toEqual(["İçindekilerde süt ürünü var: Zeytinyağlı Taze Fasulye"])
    expect(of(list("156", ["Dana Kıyma", "Yoğurt"]))).toEqual([]) // Etli Karışık Dolma, the standard menu's
  })

  test("names an old day's second menu as vegetarian", () => {
    const d: Day = JSON.parse(readFileSync(new URL("fixtures/2025-03-12.json", import.meta.url), "utf8"))
    expect(storyOf("2025-03-12", d, { dishes: {} }, "en", STRINGS.en, "")!.meals[1]!.note).toBe("Vegetarian: Nohut Yemeği")
  })

  test("has nothing to share on a day with breakfast only", () => {
    const breakfast: Day = { ...day, meals: { breakfast: day.meals.breakfast } }
    expect(storyOf("2026-12-08", breakfast, cat, "tr", STRINGS.tr, "")).toBeNull()
  })
})

/** A 2D context that records the text it is asked to draw. Each character is
 * 0.56 of the font size wide, about Inter's average. */
function fakeCanvas() {
  const texts: { text: string; left: number; y: number; size: number }[] = []
  const cards: { y: number; h: number }[] = []
  const size = (f: string) => Number(/(\d+)px/.exec(f)![1])
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    measureText(text: string) {
      return { width: text.length * size(this.font) * 0.56 }
    },
    fillText(text: string, x: number, y: number) {
      const width = this.measureText(text).width
      texts.push({ text, left: this.textAlign === "right" ? x - width : x, y, size: size(this.font) })
    },
    roundRect(_x: number, y: number, _w: number, h: number) {
      cards.push({ y, h })
    },
    fillRect() {},
    beginPath() {},
    fill() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
  }
  return { ctx: ctx as unknown as StoryCanvas, texts, cards }
}

function insideTheImage(texts: ReturnType<typeof fakeCanvas>["texts"]) {
  for (const t of texts) {
    expect(t.left, t.text).toBeGreaterThanOrEqual(72)
    expect(t.left + t.text.length * t.size * 0.56, t.text).toBeLessThanOrEqual(STORY.width - 72)
    expect(t.y - t.size, t.text).toBeGreaterThan(0)
    expect(t.y, t.text).toBeLessThan(STORY.height)
  }
}

describe("drawStory", () => {
  const story = storyOf("2026-12-08", day, cat, "tr", STRINGS.tr, "Salı, 8 Aralık")!

  test("draws the wordmark, the date, every dish and the link back to the day", () => {
    const { ctx, texts } = fakeCanvas()
    drawStory(ctx, story)
    const drawn = texts.map((t) => t.text)
    expect(drawn).toEqual(expect.arrayContaining(["boun.app", "Salı, 8 Aralık", "ÖĞLE", "AKŞAM", "Mahluta Çorba", "Tavuk Tikka", "Vegan: Zeytinyağlı Taze Fasulye", "boun.app/menu/?date=2026-12-08"]))
    insideTheImage(texts)
  })

  test("draws the warning whole, under the vegan dishes", () => {
    const { ctx, texts } = fakeCanvas()
    const warning = "İçindekilerde süt ürünü, yumurta var: Patates Graten, Zeytinyağlı Mücver"
    drawStory(ctx, { ...story, meals: story.meals.map((m) => ({ ...m, warnings: [warning] })) })
    const drawn = texts.map((t) => t.text).join(" ")
    expect(drawn.split(warning)).toHaveLength(3) // once in each meal
    expect(drawn.indexOf("Vegan: ")).toBeLessThan(drawn.indexOf(warning))
    insideTheImage(texts)
  })

  test("a normal day keeps large type", () => {
    // a real day of 2026-12-08 has seven dishes a meal; they must stay readable on a phone
    const week = storyOf("2026-12-08", { ...day, meals: { lunch: { standard: ["25", "156", "72", "379", "31", "1528", "870"] }, dinner: { standard: ["25", "156", "72", "379", "31", "1528", "870"], vegan: ["379"] } } }, cat, "tr", STRINGS.tr, "Salı, 8 Aralık")!
    expect(drawStory(fakeCanvas().ctx, week).nameSize).toBeGreaterThanOrEqual(36)
    expect(drawStory(fakeCanvas().ctx, story).nameSize).toBe(46)
  })

  test("a long menu shrinks the type until both cards end above the reply bar", () => {
    const long = "Fırında Patatesli Kremalı Mantarlı Tavuk Sote ve Bulgur Pilavı"
    const rows = Array.from({ length: 12 }, (_, i) => ({ name: `${long} ${i}`, detail: "600 kcal" }))
    const big: Story = { ...story, meals: [{ heading: "Öğle", rows }, { heading: "Akşam", rows, note: "Vegan: Nohut" }] }
    const { ctx, texts, cards } = fakeCanvas()
    const { nameSize } = drawStory(ctx, big)
    expect(nameSize).toBeLessThan(46)
    const last = cards[cards.length - 1]!
    expect(last.y + last.h).toBeLessThanOrEqual(STORY.height - 250)
    const link = texts.find((t) => t.text.startsWith("boun.app/menu"))!
    expect(link.y - link.size).toBeGreaterThan(last.y + last.h)
    insideTheImage(texts)
    // what did not fit is counted, not silently lost
    const drawnRows = texts.filter((t) => t.text.startsWith("Fırında")).length
    const more = texts.filter((t) => /^\+\d+$/.test(t.text)).reduce((n, t) => n + Number(t.text.slice(1)), 0)
    expect(more).toBeGreaterThan(0)
    expect(drawnRows + more).toBe(24)
  })
})

describe("wrap", () => {
  const { ctx } = fakeCanvas()
  ctx.font = "650 40px Inter"
  const width = 40 * 0.56 * 20 // 20 characters

  test("breaks between words", () => {
    expect(wrap(ctx, "Zeytinyağlı Taze Fasulye Yemeği", width, 2)).toEqual(["Zeytinyağlı Taze", "Fasulye Yemeği"])
  })

  test("ends a name too long for its lines with an ellipsis", () => {
    const lines = wrap(ctx, "Zeytinyağlı Taze Fasulye Yemeği ve Pirinç Pilavı", width, 2)
    expect(lines).toHaveLength(2)
    expect(lines[1]!.endsWith("…")).toBe(true)
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(20)
  })
})
