// SineBU's history in numbers, for Kampüs's ?view=sinebu-history: films and
// screenings per year, the directors shown most, and every film by the year
// it was first shown. Read from all.json's screenings (grouped into films by
// lib/sinebu.ts) and films.json's facts (lib/films.ts).
//
// Only what the data shows is counted. A year with no program file is
// unknown, not a year without films. A film films.json could not match has no
// director or year here, so it is left out of the director ranking rather
// than guessed at.
import type { Screening } from "./api"
import { type FilmFacts, type Films, POSTER_SMALL, factsOf, film } from "./films"
import { type FilmGroup, filmGroups, partKey } from "./sinebu"

/** Program entries that name no film: the "Başka Çarşamba" series slot, written
 * alone in the 2019 programs before its film was announced (28 entries, no time). */
const SLOTS = new Set([partKey("BAŞKA ÇARŞAMBA")])
export const isSlot = (title: string): boolean => SLOTS.has(partKey(title))

export type HistoryFilm = {
  group: FilmGroup
  facts?: FilmFacts
  /** The release year, from Wikidata or SineBU's credits. */
  year?: number
  directors: string[]
  /** TMDB's small poster. */
  thumb?: string
}

export type YearRow = {
  year: number
  /** Films with a screening in the year; a film shown in two years counts in both. */
  films: number
  screenings: number
  /** Screenings after `today`, still to come. */
  coming: number
  /** Months of the year with a program; 0: no program found, so nothing is known. */
  months: number
}

export type DirectorRow = {
  name: string
  /** Shared by directors with as many films and screenings: 1, 2, 2, 4. */
  rank: number
  films: HistoryFilm[]
  screenings: number
}

export type History = {
  /** Every film, most recently shown first. */
  films: HistoryFilm[]
  screenings: number
  /** Screenings of a slot that names no film, left out of every count. */
  slots: number
  /** Months with a program, in order. */
  months: string[]
  /** First to last year with a program (or `today`'s year, if later), each year once. */
  years: YearRow[]
  /** Academic seasons with a program, by their first year (September to August). */
  seasons: number[]
  /** Directors with at least two films, ranked. */
  directors: DirectorRow[]
  /** Films with a known director. */
  directed: number
}

const seasonOf = (date: string) => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 9 ? 1 : 0)

const byTime = (a: Screening, b: Screening) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "")

/** Joins films the programs wrote with no title part in common when films.json matched them to one
 * Wikidata (or TMDB) film: "LITTLE JOE" and "KÜÇÜK JOE", which lib/sinebu.ts alone must keep apart. */
function joinMatched(groups: FilmGroup[], facts: Films | null): FilmGroup[] {
  const byId = new Map<string, FilmGroup[]>()
  const out: (FilmGroup | string)[] = []
  for (const g of groups) {
    const f = factsOf([g.title, ...g.titles], facts)
    const id = f?.wikidata?.id ?? (f?.tmdb?.id ? `tmdb ${f.tmdb.id}` : undefined)
    if (!id) {
      out.push(g)
    } else if (byId.has(id)) {
      byId.get(id)!.push(g)
    } else {
      byId.set(id, [g])
      out.push(id) // the joined film takes the place of its first group
    }
  }
  return out
    .map((g) => {
      if (typeof g !== "string") return g
      const list = byId.get(g)!
      if (list.length === 1) return list[0]!
      const screenings = list.flatMap((x) => x.screenings).sort(byTime)
      // The title shown: the spelling with the most parts, then the most screenings, as lib/sinebu.ts picks.
      const shown = [...list].sort((a, b) => b.title.split(" / ").length - a.title.split(" / ").length || b.screenings.length - a.screenings.length)[0]!
      return { title: shown.title, titles: list.flatMap((x) => x.titles).sort(), screenings, first: screenings[0]!.date, last: screenings.at(-1)!.date }
    })
    .sort((a, b) => b.last.localeCompare(a.last) || a.title.localeCompare(b.title, "tr"))
}

export function history(screenings: readonly Screening[], facts: Films | null, today: string): History {
  const shown = screenings.filter((s) => !isSlot(s.title))
  const films = joinMatched(filmGroups(shown), facts).map((group): HistoryFilm => {
    const f = factsOf([group.title, ...group.titles], facts)
    // The rules of the film sheet, so both say the same year and director.
    const { year, directors } = film(group.title, f, "en")
    const thumb = f?.tmdb?.poster && POSTER_SMALL + f.tmdb.poster
    return { group, facts: f, year, directors, ...(thumb ? { thumb } : {}) }
  })

  const months = [...new Set(screenings.map((s) => s.date.slice(0, 7)))].sort()
  const first = Number(months[0]?.slice(0, 4) ?? today.slice(0, 4))
  const last = Math.max(Number(months.at(-1)?.slice(0, 4) ?? first), Number(today.slice(0, 4)))
  const years: YearRow[] = []
  for (let year = first; year <= last; year++) {
    const y = String(year)
    const inYear = films.filter((f) => f.group.screenings.some((s) => s.date.startsWith(y)))
    const list = shown.filter((s) => s.date.startsWith(y))
    years.push({
      year,
      films: inYear.length,
      screenings: list.length,
      coming: list.filter((s) => s.date > today).length,
      months: months.filter((m) => m.startsWith(y)).length,
    })
  }

  return {
    films,
    screenings: shown.length,
    slots: screenings.length - shown.length,
    months,
    years,
    seasons: [...new Set(screenings.map((s) => seasonOf(s.date)))].sort((a, b) => a - b),
    directors: rankDirectors(films),
    directed: films.filter((f) => f.directors.length > 0).length,
  }
}

/** Directors by films shown, then screenings; a tie shares its rank and is in name order. */
export function rankDirectors(films: readonly HistoryFilm[], min = 2): DirectorRow[] {
  const by = new Map<string, HistoryFilm[]>()
  for (const f of films) for (const d of new Set(f.directors)) by.set(d, [...(by.get(d) ?? []), f])
  const rows = [...by]
    .filter(([, list]) => list.length >= min)
    .map(([name, list]) => ({
      name,
      rank: 0,
      // Their films in the order they were first shown.
      films: [...list].sort((a, b) => a.group.first.localeCompare(b.group.first)),
      screenings: list.reduce((n, f) => n + f.group.screenings.length, 0),
    }))
    .sort((a, b) => b.films.length - a.films.length || b.screenings - a.screenings || a.name.localeCompare(b.name, "tr"))
  rows.forEach((r, i) => {
    const prev = rows[i - 1]
    r.rank = prev && prev.films.length === r.films.length && prev.screenings === r.screenings ? prev.rank : i + 1
  })
  return rows
}

/** Every film under the year it was first shown, newest year first; in a year, by first screening. */
export function byFirstYear(films: readonly HistoryFilm[]): { year: number; films: HistoryFilm[] }[] {
  const years = new Map<number, HistoryFilm[]>()
  for (const f of films) {
    const y = Number(f.group.first.slice(0, 4))
    years.set(y, [...(years.get(y) ?? []), f])
  }
  return [...years]
    .sort(([a], [b]) => b - a)
    .map(([year, list]) => ({ year, films: list.sort((a, b) => a.group.first.localeCompare(b.group.first) || a.group.title.localeCompare(b.group.title, "tr")) }))
}
