// The bot must show a menu exactly as the channel posts it. The channel's
// text comes from job/telegram.py, so these tests run the Python code on the
// same days and compare: a change to either side that the other lacks fails.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, test } from "vitest"
import { addDays, cinemaReply, dayLabel, istanbulDate, menuReply, message, type Day, type Meal } from "../src/format.ts"

const REPO = fileURLToPath(new URL("../../", import.meta.url))
const fixture = (path: string) => JSON.parse(readFileSync(new URL(`fixtures/${path}`, import.meta.url), "utf8"))
const MONDAY: Day = fixture("days/2026/2026-12-07.json")
const TUESDAY: Day = fixture("days/2026/2026-12-08.json")
const copy = (day: Day): Day => JSON.parse(JSON.stringify(day))

/** job.telegram.message(day, meals) for each case, from the repository's Python. */
function python(cases: { day: Day; meals: Meal[] }[]): (string | null)[] {
  const script = [
    "import json, sys",
    `sys.path.insert(0, ${JSON.stringify(REPO)})`,
    "from job import telegram",
    "cases = json.load(sys.stdin)",
    "print(json.dumps([telegram.message(c['day'], c['meals']) for c in cases]))",
  ].join("\n")
  // -I: ignore PYTHONPATH and the user's site packages; the path is set above.
  return JSON.parse(execFileSync("python3", ["-I", "-c", script], { input: JSON.stringify(cases), encoding: "utf8" }))
}

describe("menu text matches job/telegram.py", () => {
  const noVeganAlternative = copy(MONDAY)
  noVeganAlternative.meals.lunch!.vegan = [...MONDAY.meals.lunch!.standard!]
  const breakfastOnly = copy(MONDAY)
  delete breakfastOnly.meals.lunch
  delete breakfastOnly.meals.dinner
  const unknownDish = copy(TUESDAY)
  unknownDish.meals.dinner!.standard!.push("999999") // an id the dishes map lacks is skipped
  const cases: [string, Day, Meal[]][] = [
    ["2026-12-07, lunch and dinner", MONDAY, ["lunch", "dinner"]],
    ["2026-12-07, dinner", MONDAY, ["dinner"]],
    ["2026-12-08, lunch and dinner", TUESDAY, ["lunch", "dinner"]],
    ["a vegan menu with the same main", noVeganAlternative, ["lunch", "dinner"]],
    ["a day with breakfast only", breakfastOnly, ["lunch", "dinner"]],
    ["a dish id missing from dishes", unknownDish, ["dinner"]],
  ]
  const expected = python(cases.map(([, day, meals]) => ({ day, meals })))

  test.each(cases.map((c, i) => [...c, expected[i]] as const))("%s", (_, day, meals, want) => {
    expect(message(day, meals)).toBe(want)
  })

  test("the Python side really produced menus", () => {
    // Guards the comparison itself: all nulls would match a broken port too.
    expect(expected.filter((t) => t?.startsWith("ÖĞLE"))).toHaveLength(3)
    expect(expected[4]).toBeNull()
  })
})

test("the channel's 2026-12-07 post, word for word", () => {
  // Same text as job/tests/test_telegram.py's first test, from the live file.
  expect(message(MONDAY, ["lunch", "dinner"])).toBe(
    "ÖĞLE\n" +
      "Süzme Mercimek Çorba\n" +
      "Et Haşlama (Alternatif: Ispanak Graten)\n" +
      "Nohutlu Pirinç Pilavı, Domates Soslu Makarna\n" +
      "Profiterol, Portakallı Gazoz, Mercimekli Kuskus Salatası\n" +
      "\n" +
      "AKŞAM\n" +
      "Tavuk Suyu Çorba\n" +
      "Izgara Köfte (Alternatif: Pırasa Yemeği)\n" +
      "Patlıcanlı Pirinç Pilavı, Zerdeçallı Makarna\n" +
      "Kola, Kırmızı Lahana Salata, Hayrabolu Tatlısı",
  )
})

describe("dates are Istanbul dates", () => {
  test("the day turns at midnight Istanbul (UTC+3), not UTC", () => {
    expect(istanbulDate(new Date("2026-12-07T20:59:00Z"))).toBe("2026-12-07")
    expect(istanbulDate(new Date("2026-12-07T21:00:00Z"))).toBe("2026-12-08")
  })
  test("tomorrow crosses months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29")
  })
  test("labels are Turkish", () => {
    expect(dayLabel("2026-12-07")).toBe("7 Aralık Pazartesi")
    expect(dayLabel("2027-01-03")).toBe("3 Ocak Pazar")
  })
})

test("a reply names the day, then the menu", () => {
  expect(menuReply("2026-12-07", MONDAY, ["dinner"])).toBe(`7 Aralık Pazartesi\n\n${message(MONDAY, ["dinner"])}`)
  expect(menuReply("2026-12-12", null, ["lunch", "dinner"])).toBe("12 Aralık Cumartesi: menü yok.")
  expect(menuReply("2026-12-12", null, ["dinner"])).toBe("12 Aralık Cumartesi: akşam menüsü yok.")
})

test("cinema lists the week's screenings by day and time", () => {
  const screenings = [
    { date: "2026-12-09", time: "21:30", title: "C" },
    { date: "2026-12-09", time: "19:00", title: "B" },
    { date: "2026-12-07", time: "16:15", title: "A" },
    { date: "2026-12-06", time: "16:15", title: "yesterday" },
    { date: "2026-12-14", time: "16:15", title: "next week" },
    { date: "2026-12-10", title: "archive entry without a time" },
  ]
  expect(cinemaReply(screenings, "2026-12-07", "2026-12-13")).toBe(
    "SİNEMA\n\n" +
      "7 Aralık Pazartesi\n16:15 A\n\n" +
      "9 Aralık Çarşamba\n19:00 B\n21:30 C\n\n" +
      "10 Aralık Perşembe\narchive entry without a time",
  )
  expect(cinemaReply([], "2026-12-07", "2026-12-13")).toBe("SİNEMA\nÖnümüzdeki 7 günde SineBU gösterimi yok.")
})
