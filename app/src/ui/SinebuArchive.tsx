// Kampüs ?view=sinebu: every SineBU program in the data, months newest first,
// the months without a program said as unknown, and search over every
// title. Reads screenings.json (lib/sinebu.ts groups them by film); a
// film opens the film sheet with its screenings of every year. A link leads to
// SineBU's history (ui/SinebuHistory.tsx).
import { ChartColumn, ChevronLeft, ChevronRight, CircleHelp, Search } from "lucide-react"
import { Suspense, lazy, use, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { all, screenings } from "../lib/api"
import { dateRange, dayMonthYear, monthYear } from "../lib/dates"
import { usePrefs } from "../lib/prefs"
import { type FilmGroup, archive, filmGroups, searchFilms } from "../lib/sinebu"
import { useNow } from "../lib/useNow"
import { Load, Skeleton, hint } from "./Load"
import { card } from "./Meal"
import { tapTarget } from "./target"

const FilmSheet = lazy(() => import("./FilmSheet").then((m) => ({ default: m.FilmSheet })))

const caption = css({ textStyle: "caption", color: "muted" })
const h2 = css({ textStyle: "title-md" })

export function SinebuArchive() {
  const t = useStrings()
  const navigate = useNavigate()
  const { state } = useLocation()
  const opened = useRef(Boolean(state)) // from inside the app, not from a shared link
  const title = useRef<HTMLHeadingElement>(null)
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState(params.get("q") ?? "")
  const deferred = useDeferredValue(query)

  const type = (q: string) => {
    setQuery(q)
    setParams((p) => {
      if (q) p.set("q", q)
      else p.delete("q")
      return p
    }, { replace: true, state }) // state: a step back still leads to Kampüs
  }

  // A new view starts at its top, as a new page would.
  useEffect(() => {
    window.scrollTo(0, 0)
    // the tapped link is gone: the focus goes on from the title, not from the top of the page
    if (opened.current) title.current?.focus({ preventScroll: true })
  }, [])
  // Back to Kampüs: one step back when Kampüs opened the archive, so the
  // phone's back gesture agrees; otherwise (a shared link) to Kampüs itself.
  const back = () => (state?.fromCampus ? navigate(-1) : navigate({ search: "" }, { replace: true }))

  return (
    <div className={css({ display: "flex", flexDirection: "column", gap: "4", pb: "6" })}>
      <button type="button" onClick={back} aria-label={`${t.tabs.campus}, ${t.back}`} className={`${css({ display: "flex", alignItems: "center", gap: "1", alignSelf: "flex-start", minHeight: "36px", ml: "-1.5", pr: "2", textStyle: "label-md", fontWeight: "600", color: "accent" })} ${tapTarget}`}>
        <ChevronLeft size={20} aria-hidden />
        {t.tabs.campus}
      </button>
      <h1 ref={title} tabIndex={-1} className={css({ textStyle: "headline-md", _focusVisible: { outline: "none" } })}>{t.archiveTitle}</h1>
      <label className={css({ display: "flex", alignItems: "center", gap: "2", height: "48px", px: "4", rounded: "full", bg: "surface", boxShadow: "card", color: "muted", _focusWithin: { outline: "2px solid token(colors.accent)", outlineOffset: "2px" } })}>
        <Search size={18} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => type(e.target.value)}
          placeholder={t.archiveSearchHint}
          aria-label={t.archiveSearchLabel}
          enterKeyHint="search"
          className={css({ flex: "1", minWidth: "0", height: "100%", bg: "transparent", color: "fg", textStyle: "body-lg", outline: "none" })}
        />
      </label>
      <Load skeleton={<Skeleton height="640px" />}>
        <Archive query={deferred} />
      </Load>
    </div>
  )
}

function Archive({ query }: { query: string }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const { date: today } = useNow()
  const data = use(screenings()) ?? use(all())
  const groups = useMemo(() => filmGroups(data?.screenings ?? []), [data])
  const entries = useMemo(() => archive(groups), [groups])
  const [open, setOpen] = useState<FilmGroup | null>(null)
  if (!data) return <p className={hint}>{t.offline}</p>

  const months = entries.filter((e) => e.kind === "month")
  const found = query.trim() ? searchFilms(groups, query) : null
  /** "5 Nisan 2019 – 13 Mayıs 2019", or one date. */
  const span = (first: string, last: string) => (first === last ? dayMonthYear(first, lang) : `${dayMonthYear(first, lang)} – ${dayMonthYear(last, lang)}`)

  return (
    <>
      {found ? (
        found.length === 0 ? (
          <p className={hint}>{t.noFilms}</p>
        ) : (
          <ul className={card}>
            {found.map((g) => (
              <FilmRow key={g.title} title={g.title} detail={t.filmRun(g.screenings.length, span(g.first, g.last))} onOpen={() => setOpen(g)} />
            ))}
          </ul>
        )
      ) : (
        <>
          <p className={caption}>
            {t.archiveSummary(months.length, groups.length, data.screenings.length)} {t.archiveNote}
          </p>
          <Link
            to="?view=sinebu-history"
            state={{ from: "archive" }}
            className={css({ display: "flex", alignItems: "center", gap: "2", minHeight: "44px", px: "4", rounded: "full", bg: "surface-2", textStyle: "label-md", fontWeight: "600", color: "fg", "& > svg": { color: "muted" } })}
          >
            <ChartColumn size={17} aria-hidden />
            <span className={css({ flex: "1" })}>{t.sinebuHistory}</span>
            <ChevronRight size={18} aria-hidden />
          </Link>
          {entries.map((e) =>
            e.kind === "gap" ? (
              <p key={e.from} className={hint}>
                <CircleHelp size={16} aria-hidden className={css({ flexShrink: "0", mt: "0.5" })} />
                <span>{t.archiveGap(e.from === e.to ? monthYear(`${e.from}-01`, lang) : `${monthYear(`${e.from}-01`, lang)} – ${monthYear(`${e.to}-01`, lang)}`, e.months)}</span>
              </p>
            ) : (
              <section key={e.month} className={css({ display: "flex", flexDirection: "column", gap: "2" })}>
                <div className={css({ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "3", _largeText: { flexWrap: "wrap", rowGap: "0" } })}>
                  <h2 className={h2}>{monthYear(`${e.month}-01`, lang)}</h2>
                  <span className={caption}>{t.monthSummary(e.screenings, e.films.length)}</span>
                </div>
                <ul className={card}>
                  {e.films.map((m) => (
                    <FilmRow key={m.film.title} title={m.film.title} detail={t.filmRun(m.count, dateRange(m.first, m.last, lang))} onOpen={() => setOpen(m.film)} />
                  ))}
                </ul>
              </section>
            ),
          )}
        </>
      )}
      <Suspense fallback={null}>
        <FilmSheet title={open?.title ?? null} titles={open?.titles} screenings={open?.screenings ?? []} today={today} onClose={() => setOpen(null)} />
      </Suspense>
    </>
  )
}

function FilmRow({ title, detail, onOpen }: { title: string; detail: string; onOpen: () => void }) {
  return (
    <li className={css({ mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
      <button type="button" aria-haspopup="dialog" onClick={onOpen} className={css({ display: "flex", alignItems: "center", gap: "3", width: "100%", minHeight: "54px", py: "2", textAlign: "start" })}>
        <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
          <span className={css({ textStyle: "body-md", fontWeight: "600", overflowWrap: "anywhere" })}>{title}</span>
          <span className={css({ textStyle: "label-sm", color: "muted" })}>{detail}</span>
        </span>
        <ChevronRight size={18} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
      </button>
    </li>
  )
}
