import { expect, test, vi } from "vitest"
import { LARGE_MS } from "./api"
import { type FilmFacts, films, film, screeningsOf, usesTmdb } from "./films"

// films.json as the job wrote it on 2026-12-07 for one matched film, plus TMDB
// facts of the kind the job adds when it has a token.
const atonement: FilmFacts = {
  sinebu: { year: 2026, directors: ["Reed Van Dyk"], minutes: 118 },
  wikidata: { id: "Q139374446", match: "title+director+year", year: 2026, directors: ["Reed Van Dyk"], imdb: "tt36789083", tmdb: 1484085, letterboxd: "atonement-1" },
}
const withTmdb: FilmFacts = {
  ...atonement,
  tmdb: { checked: "2026-12-07", id: 1484085, poster: "/abc.jpg", overview: { en: "In English only." }, minutes: 117, genres: { tr: ["Dram"], en: ["Drama"] } },
}

test("the program's title splits into the Turkish title and the original", () => {
  expect(film("KEFARET / ATONEMENT", undefined, "tr")).toMatchObject({ title: "KEFARET", original: "ATONEMENT" })
  expect(film("AKIRA", undefined, "tr")).toMatchObject({ title: "AKIRA", original: undefined })
})

test("a film nobody matched still gets a Google search, and no link it cannot back", () => {
  // The Turkish film Wikidata lacks: the sheet must not send anyone to another film's page.
  const f = film("GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK", { sinebu: { year: 2025, directors: ["Murad Zaloğlu"] }, unmatched: "Wikidata has no film by the director" }, "tr")
  expect(f.links).toEqual([{ key: "google", href: "https://www.google.com/search?q=G%C3%9CNE%C5%9E%C4%B0N%20ALTINDA%20YEN%C4%B0%20B%C4%B0R%20%C5%9EEY%20YOK%202025%20film" }])
  expect(f.directors).toEqual(["Murad Zaloğlu"]) // SineBU's own credits are still facts
  expect(film("YENİ FİLM", undefined, "en").links[0]!.href).toBe("https://www.google.com/search?q=YEN%C4%B0%20F%C4%B0LM%20film")
})

test("a matched film links IMDb, Letterboxd and TMDB by the ids Wikidata gives", () => {
  expect(film("KEFARET / ATONEMENT", atonement, "tr").links).toEqual([
    { key: "google", href: "https://www.google.com/search?q=KEFARET%20%2F%20ATONEMENT%202026%20film" },
    { key: "imdb", href: "https://www.imdb.com/title/tt36789083/" },
    { key: "letterboxd", href: "https://letterboxd.com/film/atonement-1/" },
    { key: "tmdb", href: "https://www.themoviedb.org/movie/1484085" },
  ])
})

test("without TMDB there is no poster, no overview and no TMDB credit", () => {
  const f = film("KEFARET / ATONEMENT", atonement, "en")
  expect([f.poster, f.overview, f.genres]).toEqual([undefined, undefined, []])
  expect(f.minutes).toBe(118) // SineBU's runtime
  expect(f.sources).toEqual(["SineBU", "Wikidata"])
  expect(usesTmdb({ films: { a: atonement } })).toBe(false)
})

test("TMDB's facts follow the reader's language and fall back to the other", () => {
  const tr = film("KEFARET / ATONEMENT", withTmdb, "tr")
  expect(tr.poster).toBe("https://image.tmdb.org/t/p/w342/abc.jpg")
  expect(tr.overview).toEqual({ text: "In English only.", lang: "en" }) // marked English for screen readers
  expect(tr.genres).toEqual(["Dram"])
  expect(tr.minutes).toBe(117)
  expect(tr.sources).toEqual(["SineBU", "Wikidata", "TMDB"])
  expect(usesTmdb({ films: { a: atonement, b: withTmdb } })).toBe(true)
  expect(usesTmdb(null)).toBe(false)
})

test("a film's screenings are grouped by day in order, other films left out", () => {
  const screenings = [
    { date: "2026-12-05", time: "21:30", title: "AKIRA" },
    { date: "2026-12-04", time: "19:00", title: "AKIRA" },
    { date: "2026-12-05", time: "16:15", title: "AKIRA" },
    { date: "2026-12-05", time: "13:30", title: "EN SEVDİĞİM / THE BELOVED" },
  ]
  expect(screeningsOf("AKIRA", screenings).map((d) => [d.date, d.shows.map((s) => s.time)])).toEqual([
    ["2026-12-04", ["19:00"]],
    ["2026-12-05", ["16:15", "21:30"]],
  ])
})

test("an archive film's screenings take in every spelling the programs used", () => {
  const screenings = [
    { date: "2019-12-27", title: "EMA" },
    { date: "2019-12-18", time: "19:00", title: "BAŞKA ÇARŞAMBA - EMA" },
    { date: "2019-12-27", title: "EMA" },
    { date: "2019-12-28", title: "LITTLE JOE" },
  ]
  expect(screeningsOf(["BAŞKA ÇARŞAMBA - EMA", "EMA"], screenings).map((d) => [d.date, d.shows.length])).toEqual([
    ["2019-12-18", 1],
    ["2019-12-27", 2],
  ])
})

// The film archive reads this list where it draws (use()): a new promise that
// is not settled yet would put the skeleton over the page being read.
test("a list read again shows without suspending", async () => {
  vi.useFakeTimers()
  const body = (title: string) => new Response(JSON.stringify({ films: { [title]: {} } }))
  const fetch = vi.fn(async () => body("old"))
  vi.stubGlobal("fetch", fetch)
  try {
    const first = films()
    expect(Object.keys((await first)!.films)).toEqual(["old"])
    expect(films()).toBe(first)
    await vi.advanceTimersByTimeAsync(LARGE_MS)
    fetch.mockImplementation(async () => body("new"))
    expect(films()).toBe(first)
    await vi.advanceTimersByTimeAsync(0)
    expect(films()).toMatchObject({ status: "fulfilled", value: { films: { new: {} } } })
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
