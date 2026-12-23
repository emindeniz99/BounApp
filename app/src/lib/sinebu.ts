// SineBU's history from all.json's screenings: films grouped across the
// spellings the programs used, months newest first with the months nobody
// has a program for, and search over every title.
//
// The programs are typed by hand, month by month, so one film can appear as
// "PARAZİT", "PARASITE / PARAZİT" and "BAŞKA ÇARŞAMBA - ..." in different
// months. Two spellings are one film when they share a title part: the
// parts are the title split at "/" (SineBU writes Turkish and original, in
// either order), compared without case, accents or punctuation, and without
// the program's own markers below. Spellings with no part in common, such as
// "LITTLE JOE" and "KÜÇÜK JOE", stay apart: nothing in the data says they
// are one film.
import type { Screening } from "./api"
import { fold } from "./stats"

/** What a program adds to a film's title, read case-insensitively (Turkish).
 * Reviewed against every title in the 31 month files (2019-04 to 2026-12):
 * a series slot, a talk, an autism-friendly or black-and-white screening. */
const PREFIXES = ["başka çarşamba - ", "(söyleşi) ", "otizm dostu gösterim "]
const SUFFIXES = [" seans sonrası yönetmen katılımlı söyleşi", " siyah beyaz"]

const lower = (s: string) => s.toLocaleLowerCase("tr")

/** A program title without its marker, and the marker as the program wrote it. */
export function stripMarker(title: string): { film: string; note?: string } {
  const t = title.replace(/\s+/g, " ").trim()
  const l = lower(t) // same length as t: Turkish lower case maps letter to letter
  for (const p of PREFIXES) {
    if (l.startsWith(p) && l.length > p.length) return { film: t.slice(p.length), note: t.slice(0, p.length).replace(/[\s-]+$/, "") }
  }
  for (const s of SUFFIXES) {
    if (l.endsWith(s) && l.length > s.length) return { film: t.slice(0, -s.length), note: t.slice(-s.length).trim() }
  }
  return { film: t }
}

/** "BROKER/BEBEK SERVİSİ" → ["BROKER", "BEBEK SERVİSİ"]; "8 1/2" stays whole. */
export function titleParts(film: string): string[] {
  return film
    .replace(/(\D)\/(?=\D)/g, "$1 / ")
    .split(/\s*\/\s+|\s+\/\s*/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/** The programs up to June 2023 write the original (or English) title first, those since November 2026 the
 * Turkish one; between them no title has two parts. Checked against all 70 such titles in the month files
 * (2026-12-22): one breaks the rule. */
const TURKISH_FIRST_SINCE = "2024"
const TURKISH_FIRST = new Set(["CESARETİN VAR MI AŞKA"])

/** A title's parts, the Turkish one first. `date`: when a program wrote it so. */
const turkishFirst = (parts: string[], date: string): string[] =>
  parts.length === 2 && date < TURKISH_FIRST_SINCE && !TURKISH_FIRST.has(parts[0]!) ? [parts[1]!, parts[0]!] : parts

/** A part compared across spellings: "WHO YOU THİNK I AM?" and "Who you think I am" match, "&" is "ve". */
export const partKey = (part: string): string =>
  fold(part)
    .replace(/&/g, " ve ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

export type FilmGroup = {
  /** The spelling shown: the one with the most parts, then the most screenings; parts joined by " / ", the Turkish one first. */
  title: string
  /** Every program title that is this film, as the cinema files write it. */
  titles: string[]
  /** In date and time order. */
  screenings: Screening[]
  first: string
  last: string
}

const byTime = (a: Screening, b: Screening) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "")

/** Every film in the screenings, grouped across spellings, most recently shown first. */
export function filmGroups(screenings: readonly Screening[]): FilmGroup[] {
  const byTitle = new Map<string, Screening[]>()
  for (const s of screenings) {
    const list = byTitle.get(s.title)
    if (list) list.push(s)
    else byTitle.set(s.title, [s])
  }
  // Union-find over titles, joined through the parts they share.
  const parent = new Map<string, string>([...byTitle.keys()].map((t) => [t, t]))
  const root = (t: string): string => {
    let r = t
    while (parent.get(r) !== r) r = parent.get(r)!
    parent.set(t, r)
    return r
  }
  const owner = new Map<string, string>()
  for (const title of byTitle.keys()) {
    for (const key of titleParts(stripMarker(title).film).map(partKey)) {
      const other = owner.get(key)
      if (other === undefined) owner.set(key, title)
      else parent.set(root(title), root(other))
    }
  }
  const groups = new Map<string, string[]>()
  for (const title of byTitle.keys()) {
    const r = root(title)
    groups.set(r, [...(groups.get(r) ?? []), title])
  }
  return [...groups.values()]
    .map((titles) => {
      const shown = titles
        .map((t) => ({ parts: titleParts(stripMarker(t).film), count: byTitle.get(t)!.length, last: byTitle.get(t)!.map((s) => s.date).sort().at(-1)! }))
        .sort((a, b) => b.parts.length - a.parts.length || b.count - a.count || b.last.localeCompare(a.last))[0]!
      const list = titles.flatMap((t) => byTitle.get(t)!).sort(byTime)
      return { title: turkishFirst(shown.parts, shown.last).join(" / "), titles: titles.sort(), screenings: list, first: list[0]!.date, last: list.at(-1)!.date }
    })
    .sort((a, b) => b.last.localeCompare(a.last) || a.title.localeCompare(b.title, "tr"))
}

export type MonthFilm = { film: FilmGroup; count: number; first: string; last: string }
export type ArchiveEntry =
  | { kind: "month"; month: string; screenings: number; films: MonthFilm[] }
  /** Months between two programs that no file covers, from and to inclusive. */
  | { kind: "gap"; from: string; to: string; months: number }

const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
const monthOf = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`

/** The months with screenings, newest first, each with its films in order of first screening;
 * between two of them, the months without a program as one gap. */
export function archive(groups: readonly FilmGroup[]): ArchiveEntry[] {
  const months = new Map<string, MonthFilm[]>()
  for (const film of groups) {
    const runs = new Map<string, Screening[]>()
    for (const s of film.screenings) runs.set(s.date.slice(0, 7), [...(runs.get(s.date.slice(0, 7)) ?? []), s])
    for (const [month, list] of runs) {
      months.set(month, [...(months.get(month) ?? []), { film, count: list.length, first: list[0]!.date, last: list.at(-1)!.date }])
    }
  }
  const out: ArchiveEntry[] = []
  let previous: number | undefined
  for (const month of [...months.keys()].sort().reverse()) {
    const i = monthIndex(month)
    if (previous !== undefined && previous - i > 1) out.push({ kind: "gap", from: monthOf(i + 1), to: monthOf(previous - 1), months: previous - i - 1 })
    const films = months.get(month)!.sort((a, b) => a.first.localeCompare(b.first) || a.film.title.localeCompare(b.film.title, "tr"))
    out.push({ kind: "month", month, screenings: films.reduce((n, f) => n + f.count, 0), films })
    previous = i
  }
  return out
}

/** Films whose title or any program spelling contains the query: at a word's start first, then the most screened. */
export function searchFilms(groups: readonly FilmGroup[], query: string): FilmGroup[] {
  const q = fold(query)
  if (!q) return []
  const hits: { film: FilmGroup; rank: number }[] = []
  for (const film of groups) {
    let rank: number | null = null
    for (const name of [film.title, ...film.titles].map(fold)) {
      const at = name.indexOf(q)
      if (at < 0) continue
      const r = at === 0 || /[\s(/-]/.test(name[at - 1]!) ? 0 : 1
      rank = rank === null ? r : Math.min(rank, r)
    }
    if (rank !== null) hits.push({ film, rank })
  }
  return hits
    .sort((a, b) => a.rank - b.rank || b.film.screenings.length - a.film.screenings.length)
    .map((h) => h.film)
}
