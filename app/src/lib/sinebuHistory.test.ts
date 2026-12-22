import { describe, expect, test } from "vitest"
import type { Screening } from "./api"
import { type FilmFacts, type Films, factsOf } from "./films"
import { byFirstYear, history, isSlot } from "./sinebuHistory"

const s = (date: string, title: string, time = "19:00"): Screening => ({ date, title, time })
let lastId = 0
/** A film matched to Wikidata (and TMDB with a poster); each call is another Wikidata film. */
const by = (directors: string[], year: number, poster?: string): FilmFacts => {
  const id = ++lastId
  return {
    wikidata: { id: `Q${id}`, match: "title+director+year", year, directors },
    ...(poster ? { tmdb: { checked: "2026-12-07", id, poster } } : {}),
  }
}
const unmatched: FilmFacts = { unmatched: "no Wikidata film has this title" }

describe("films and screenings per year", () => {
  const h = history(
    [
      s("2019-04-05", "LORO"),
      s("2019-04-06", "LORO"),
      s("2019-11-01", "EMA"),
      // the same film the next year counts in both years, but once in the total
      s("2020-01-10", "EMA"),
      s("2022-03-01", "BELLE"),
      s("2026-12-03", "AKIRA"),
      s("2026-12-16", "AKIRA"),
    ],
    null,
    "2026-12-07",
  )

  test("a year counts the films shown in it, and a film shown in two years in both", () => {
    expect(h.years.find((y) => y.year === 2019)).toEqual({ year: 2019, films: 2, screenings: 3, coming: 0, months: 2 })
    expect(h.years.find((y) => y.year === 2020)).toMatchObject({ films: 1, screenings: 1, months: 1 })
    expect(h.films).toHaveLength(4)
    expect(h.screenings).toBe(7)
  })

  test("a year without any program is unknown (no months), never a year of zero films shown as data", () => {
    // 2021 and 2023 to 2025 have no file: the chart must say "not known", so the row says months: 0.
    expect(h.years.map((y) => y.year)).toEqual([2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026])
    expect(h.years.filter((y) => y.months === 0).map((y) => y.year)).toEqual([2021, 2023, 2024, 2025])
  })

  test("screenings after the phone's date are counted as still to come", () => {
    expect(h.years.at(-1)).toMatchObject({ year: 2026, screenings: 2, coming: 1 })
    // From 1 January the page said that no program was found for 2027, a day into it. A new year
    // joins the chart with its first program.
    const later = history([s("2026-12-03", "AKIRA")], null, "2027-01-01")
    expect(later.years.map((y) => [y.year, y.months, y.coming])).toEqual([[2026, 1, 0]])
  })

  test("seasons run from September to August", () => {
    // 2019-04 is the 2018-19 season, 2019-11 and 2020-01 the 2019-20 one.
    expect(h.seasons).toEqual([2018, 2019, 2021, 2026])
  })
})

describe("the Başka Çarşamba slot that names no film", () => {
  test("is not a film and its screenings are not counted, though its month is a month with a program", () => {
    const h = history([s("2019-04-10", "BAŞKA ÇARŞAMBA"), s("2019-04-17", "Başka Çarşamba"), s("2019-05-01", "BAŞKA ÇARŞAMBA - EMA")], null, "2026-12-07")
    expect(h.films.map((f) => f.group.title)).toEqual(["EMA"])
    expect([h.screenings, h.slots, h.months]).toEqual([1, 2, ["2019-04", "2019-05"]])
    expect(isSlot("BAŞKA ÇARŞAMBA - EMA")).toBe(false)
  })
})

describe("directors", () => {
  const films: Films = {
    films: {
      "DOLOR Y GLORIA / ACI VE ZAFER": by(["Pedro Almodóvar"], 2019, "/dolor.jpg"),
      "BURUK NOEL / BITTER CHRISTMAS": { sinebu: { year: 2026, directors: ["Pedro Almodóvar"] } },
      "PARASITE / PARAZİT": by(["Bong Joon-ho"], 2019),
      "BROKER / BEBEK SERVİSİ": by(["Hirokazu Kore-eda"], 2022),
      "MONSTER / CANAVAR": by(["Hirokazu Kore-eda"], 2023),
      "OKJA": by(["Bong Joon-ho"], 2017),
      "SHOPLIFTERS": by(["Hirokazu Kore-eda"], 2018),
      "ANONS": unmatched,
    },
  }
  const program = [
    s("2019-10-20", "DOLOR Y GLORIA / ACI VE ZAFER"),
    s("2019-10-21", "PAIN AND GLORY / ACI VE ZAFER"), // another spelling: still one film
    s("2026-12-01", "BURUK NOEL / BITTER CHRISTMAS"),
    s("2019-11-15", "PARASITE / PARAZİT"),
    s("2019-11-16", "PARAZİT"),
    s("2020-01-01", "OKJA"),
    s("2022-12-10", "BROKER / BEBEK SERVİSİ"),
    s("2023-03-01", "MONSTER / CANAVAR"),
    s("2023-03-02", "SHOPLIFTERS"),
    s("2019-10-07", "ANONS"),
    s("2019-10-08", "ANONS"),
    s("2019-10-09", "ANONS"),
    s("2019-10-10", "ANONS"),
  ]
  const h = history(program, films, "2026-12-07")

  test("rank by films shown, then screenings; a film's spellings count once", () => {
    expect(h.directors.map((d) => [d.rank, d.name, d.films.length, d.screenings])).toEqual([
      [1, "Hirokazu Kore-eda", 3, 3],
      // Almodóvar and Bong both have two films and three screenings: one rank, in name order.
      [2, "Bong Joon-ho", 2, 3],
      [2, "Pedro Almodóvar", 2, 3],
    ])
  })

  test("a tie on films is broken by screenings, and the next rank skips the shared ones", () => {
    const more = history([...program, s("2020-01-02", "OKJA")], films, "2026-12-07")
    expect(more.directors.map((d) => [d.rank, d.name])).toEqual([
      [1, "Hirokazu Kore-eda"],
      [2, "Bong Joon-ho"],
      [3, "Pedro Almodóvar"],
    ])
  })

  test("SineBU's own credits name a director as Wikidata does; a film nobody matched names none", () => {
    // ANONS has the most screenings of all, but no director: it is never guessed into the ranking.
    const anons = h.films.find((f) => f.group.title === "ANONS")!
    expect([anons.directors, anons.year, anons.thumb]).toEqual([[], undefined, undefined])
    expect(h.directed).toBe(h.films.length - 1)
    expect(h.directors.find((d) => d.name === "Pedro Almodóvar")!.films.map((f) => f.year)).toEqual([2019, 2026])
  })

  test("a film's thumbnail is TMDB's small poster, only where TMDB has one", () => {
    const almodovar = h.directors.find((d) => d.name === "Pedro Almodóvar")!
    expect(almodovar.films.map((f) => f.thumb)).toEqual(["https://image.tmdb.org/t/p/w185/dolor.jpg", undefined])
  })

  test("a director with one film is not ranked", () => {
    expect(history([s("2019-10-20", "OKJA")], films, "2026-12-07").directors).toEqual([])
  })
})

test("two spellings with no word in common are one film only when films.json matched both to one Wikidata film", () => {
  // LITTLE JOE and KÜÇÜK JOE: the archive keeps them apart, but Wikidata's match names one film,
  // so Jessica Hausner must not be ranked for two films.
  const littleJoe = by(["Jessica Hausner"], 2019)
  const f: Films = { films: { "LITTLE JOE": littleJoe, "KÜÇÜK JOE": littleJoe, "GÜVERCİN": unmatched, "GÜVERCİN HIRSIZLARI": unmatched } }
  const h = history([s("2019-12-04", "LITTLE JOE"), s("2019-12-05", "LITTLE JOE"), s("2020-01-10", "KÜÇÜK JOE"), s("2019-06-01", "GÜVERCİN HIRSIZLARI"), s("2019-10-01", "GÜVERCİN")], f, "2026-12-07")
  const joe = h.films.find((x) => x.directors.includes("Jessica Hausner"))!
  expect([joe.group.title, joe.group.titles, joe.group.screenings.length, joe.group.first, joe.group.last]).toEqual(["LITTLE JOE", ["KÜÇÜK JOE", "LITTLE JOE"], 3, "2019-12-04", "2020-01-10"])
  expect(h.directors).toEqual([])
  // Unmatched spellings stay apart, as in the archive: nothing proves they are one film.
  expect(h.films).toHaveLength(3)
})

test("the facts of a film written several ways come from the spelling that was matched", () => {
  const f: Films = { films: { "BAŞKA ÇARŞAMBA - EMA": unmatched, EMA: by(["Pablo Larraín"], 2019) } }
  expect(factsOf(["BAŞKA ÇARŞAMBA - EMA", "EMA"], f)?.wikidata?.directors).toEqual(["Pablo Larraín"])
  expect(factsOf(["ANONS"], { films: { ANONS: unmatched } })).toBe(unmatched)
  expect(factsOf(["ANONS"], null)).toBeUndefined()
})

test("the poster wall lists every film once, under the year it was first shown", () => {
  const h = history([s("2019-11-01", "EMA"), s("2020-01-10", "EMA"), s("2020-02-01", "LORO"), s("2020-01-05", "JUDY")], null, "2026-12-07")
  expect(byFirstYear(h.films).map((y) => [y.year, y.films.map((f) => f.group.title)])).toEqual([
    [2020, ["JUDY", "LORO"]],
    [2019, ["EMA"]],
  ])
})
