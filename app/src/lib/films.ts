// SineBU films' facts and links: films.json, written by the data job
// (job/films.py) and keyed by the title exactly as the cinema files write it.
// SineBU's own credits give the year, director and runtime; Wikidata the ids
// of a film whose title, director and year agree with them; TMDB, when the
// job has a token, the poster, overview and genres. Anything may be missing:
// a film nobody could match still has its title, screenings and a search link.
import { type Screening, load } from "./api"

export type FilmFacts = {
  sinebu?: { year: number; directors?: string[]; minutes?: number }
  wikidata?: { id: string; match: string; year?: number; directors?: string[]; imdb?: string; tmdb?: number; letterboxd?: string }
  tmdb?: {
    checked: string
    id?: number
    match?: "wikidata" | "search"
    poster?: string
    overview?: { tr?: string; en?: string }
    minutes?: number
    genres?: { tr?: string[]; en?: string[] }
    imdb?: string
  }
  unmatched?: string
}
export type Films = { films: Record<string, FilmFacts> }

let from: Promise<Films | null> | undefined
let cache: Promise<Films | null>

/** films.json, as load() keeps it (a failed read for a moment, an old one until the next answer);
 * null when it is missing or cannot be read, so the sheet still shows what the program says. */
export function films(): Promise<Films | null> {
  const read = load<Films>("films.json")
  if (read !== from) {
    from = read
    // A file read again is settled already: caught, it would suspend what is on screen.
    if ("status" in read) return (cache = read)
    const p: Promise<Films | null> = read.catch(() => null)
    // Marked the way React's use() reads a settled promise, so a sheet opened
    // after the file arrived renders at once instead of suspending.
    void p.then((value) => Object.assign(p, { status: "fulfilled", value }))
    cache = p
  }
  return cache
}

/** films.json's entry for a film written several ways: the first spelling with any match
 * (SineBU's credits, Wikidata, TMDB), else the first it lists at all. "EMA" is matched and
 * "BAŞKA ÇARŞAMBA - EMA" is not; both are one film (lib/sinebu.ts), so both get EMA's facts. */
export function factsOf(titles: readonly string[], f: Films | null): FilmFacts | undefined {
  const entries = titles.flatMap((t) => f?.films[t] ?? [])
  return entries.find((e) => e.sinebu || e.wikidata || e.tmdb?.id) ?? entries[0]
}

type Lang = "tr" | "en"
export type LinkKey = "google" | "imdb" | "letterboxd" | "tmdb"

export type Film = {
  /** The program's title split at " / ": SineBU writes "KEHANET / SACRIFICE", Turkish then original. */
  title: string
  original?: string
  year?: number
  directors: string[]
  minutes?: number
  genres: string[]
  overview?: { text: string; lang: Lang }
  /** The poster's URL at TMDB, 342px wide. */
  poster?: string
  links: { key: LinkKey; href: string }[]
  /** Who the facts come from, for the sheet's small print. */
  sources: string[]
}

export const POSTER_BASE = "https://image.tmdb.org/t/p/w342"
/** TMDB's 185px-wide poster, for grids and thumbnails (the history page). */
export const POSTER_SMALL = "https://image.tmdb.org/t/p/w185"

/** What the sheet shows for a program title, in the reader's language where TMDB has both. */
export function film(title: string, facts: FilmFacts | undefined, lang: Lang): Film {
  const [main = title, ...rest] = title.split(/\s+\/\s+/)
  const original = rest.join(" / ") || undefined
  const { sinebu, wikidata, tmdb } = facts ?? {}
  const year = wikidata?.year ?? sinebu?.year
  const other: Lang = lang === "tr" ? "en" : "tr"
  const overviewLang = tmdb?.overview?.[lang] ? lang : tmdb?.overview?.[other] ? other : undefined
  const imdb = wikidata?.imdb ?? tmdb?.imdb
  const tmdbId = wikidata?.tmdb ?? tmdb?.id
  const query = [title, year, "film"].filter(Boolean).join(" ")
  const links: Film["links"] = [{ key: "google", href: `https://www.google.com/search?q=${encodeURIComponent(query)}` }]
  if (imdb) links.push({ key: "imdb", href: `https://www.imdb.com/title/${imdb}/` })
  if (wikidata?.letterboxd) links.push({ key: "letterboxd", href: `https://letterboxd.com/film/${wikidata.letterboxd}/` })
  if (tmdbId) links.push({ key: "tmdb", href: `https://www.themoviedb.org/movie/${tmdbId}` })
  const usesTmdb = Boolean(tmdb?.poster || overviewLang || tmdb?.genres || tmdb?.minutes)
  return {
    title: main,
    original,
    year,
    directors: wikidata?.directors ?? sinebu?.directors ?? [],
    minutes: tmdb?.minutes ?? sinebu?.minutes,
    genres: tmdb?.genres?.[lang] ?? tmdb?.genres?.[other] ?? [],
    overview: overviewLang && { text: tmdb!.overview![overviewLang]!, lang: overviewLang },
    poster: tmdb?.poster && POSTER_BASE + tmdb.poster,
    links,
    sources: [sinebu && "SineBU", wikidata && "Wikidata", usesTmdb && "TMDB"].filter((s): s is string => Boolean(s)),
  }
}

/** A film's screenings by day, in order. titles: every program spelling of the film
 * (lib/sinebu.ts groups them); the Kampüs program passes the one it shows. */
export function screeningsOf(titles: string | readonly string[], screenings: readonly Screening[]): { date: string; shows: Screening[] }[] {
  const wanted = new Set(typeof titles === "string" ? [titles] : titles)
  const days = new Map<string, Screening[]>()
  for (const s of [...screenings].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""))) {
    if (!wanted.has(s.title)) continue
    days.set(s.date, [...(days.get(s.date) ?? []), s])
  }
  return [...days].map(([date, shows]) => ({ date, shows }))
}

/** Whether films.json holds anything from TMDB, which TMDB's terms ask to credit. */
export const usesTmdb = (f: Films | null): boolean => Object.values(f?.films ?? {}).some((x) => film("", x, "en").sources.includes("TMDB"))
