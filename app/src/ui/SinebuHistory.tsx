// Kampüs ?view=sinebu-history: SineBU's history from its programs. Headline
// numbers, films per year as a column chart, the directors with the most
// films shown, and every film as a poster card under the year it was first
// shown. Reads screenings.json and films.json (lib/sinebuHistory.ts
// counts them); a film opens the film sheet.
import { ChevronLeft, Clapperboard } from "lucide-react"
import { Suspense, lazy, use, useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { all, screenings } from "../lib/api"
import { film, films } from "../lib/films"
import { usePrefs } from "../lib/prefs"
import { type HistoryFilm, type YearRow, byFirstYear, history } from "../lib/sinebuHistory"
import { useNow } from "../lib/useNow"
import { Load, Skeleton, hint } from "./Load"
import { card } from "./Meal"
import { tapTarget } from "./target"

const FilmSheet = lazy(() => import("./FilmSheet").then((m) => ({ default: m.FilmSheet })))

const caption = css({ textStyle: "caption", color: "muted" })
const h2 = css({ textStyle: "title-md" })
const section = css({ display: "flex", flexDirection: "column", gap: "3" })
const srOnly = css({ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" })

export function SinebuHistory() {
  const t = useStrings()
  const navigate = useNavigate()
  const { state } = useLocation()
  const opened = useRef(Boolean(state)) // from inside the app, not from a shared link
  const title = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    window.scrollTo(0, 0)
    // the tapped link is gone: the focus goes on from the title, not from the top of the page
    if (opened.current) title.current?.focus({ preventScroll: true })
  }, [])
  // One step back when Kampüs or the archive opened the page; a shared link goes to Kampüs.
  const back = () => (state?.from ? navigate(-1) : navigate({ search: "" }, { replace: true }))
  const origin = state?.from === "archive" ? t.archiveShort : t.tabs.campus

  return (
    <div className={css({ display: "flex", flexDirection: "column", gap: "6", pb: "6" })}>
      <div className={css({ display: "flex", flexDirection: "column", gap: "4" })}>
        <button type="button" onClick={back} aria-label={`${origin}, ${t.back}`} className={`${css({ display: "flex", alignItems: "center", gap: "1", alignSelf: "flex-start", minHeight: "36px", ml: "-1.5", pr: "2", textStyle: "label-md", fontWeight: "600", color: "accent" })} ${tapTarget}`}>
          <ChevronLeft size={20} aria-hidden />
          {origin}
        </button>
        <h1 ref={title} tabIndex={-1} className={css({ textStyle: "headline-md", _focusVisible: { outline: "none" } })}>{t.historyTitle}</h1>
      </div>
      <Load skeleton={<Skeleton height="900px" />}>
        <History />
      </Load>
    </div>
  )
}

function History() {
  const t = useStrings()
  const { date: today } = useNow()
  const read = films() // asked for beside the screenings, not after them
  const data = use(screenings()) ?? use(all())
  const facts = use(read)
  const h = useMemo(() => history(data?.screenings ?? [], facts, today), [data, facts, today])
  const [open, setOpen] = useState<HistoryFilm | null>(null)
  if (!data) return <p className={hint}>{t.offline}</p>

  const known = h.years.filter((y) => y.months > 0)
  const unknown = h.years.filter((y) => y.months === 0).map((y) => y.year)
  const span = known.length > 0 ? `${known[0]!.year}–${known.at(-1)!.year}` : "–"

  return (
    <>
      <section className={section}>
        <dl className={css({ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3", _largeText: { gridTemplateColumns: "1fr" } })}>
          <Stat label={t.statFilms} value={h.films.length} />
          <Stat label={t.statScreenings} value={h.screenings} />
          <Stat label={t.statSeasons} value={h.seasons.length} />
          <Stat label={t.statYears} value={span} />
        </dl>
        <p className={caption}>
          {t.historyCoverage(h.months.length, unknown)}
          {h.slots > 0 && ` ${t.slotsNote(h.slots)}`}
        </p>
      </section>

      <section className={section}>
        <h2 className={h2}>{t.perYearTitle}</h2>
        <PerYear years={h.years} today={today} />
      </section>

      {h.directors.length > 0 && (
        <section className={section}>
          <h2 className={h2}>{t.directorsTitle}</h2>
          <ol className={card}>
            {h.directors.slice(0, 10).map((d) => (
              <li key={d.name} className={css({ display: "flex", gap: "3", mx: "4", py: "3", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
                <span className={css({ width: "1.5rem", flexShrink: "0", textStyle: "body-lg", fontWeight: "800", color: "muted", fontVariantNumeric: "tabular-nums", pt: "0.5" })}>{d.rank}</span>
                <div className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "2" })}>
                  <div className={css({ display: "flex", flexDirection: "column", gap: "0.5" })}>
                    <span className={css({ textStyle: "body-lg" })}>{d.name}</span>
                    <span className={css({ textStyle: "label-sm", color: "muted" })}>{t.directorRun(d.films.length, d.screenings)}</span>
                  </div>
                  <ul className={css({ display: "flex", flexWrap: "wrap", gap: "2" })}>
                    {d.films.map((f) => (
                      <li key={f.group.title}>
                        <Thumb film={f} onOpen={() => setOpen(f)} />
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
          <p className={caption}>{t.directorsNote(h.directed, h.films.length)}</p>
        </section>
      )}

      <section className={section}>
        <div className={css({ display: "flex", flexDirection: "column", gap: "1" })}>
          <h2 className={h2}>{t.allFilmsTitle}</h2>
          <p className={caption}>{t.allFilmsNote}</p>
        </div>
        {byFirstYear(h.films).map((y) => (
          <div key={y.year} className={css({ display: "flex", flexDirection: "column", gap: "3", mt: "2" })}>
            <div className={css({ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "3" })}>
              <h3 className={css({ textStyle: "title-md", fontVariantNumeric: "tabular-nums" })}>{y.year}</h3>
              <span className={caption}>{t.yearFilms(y.films.length)}</span>
            </div>
            <ul className={css({ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", columnGap: "3", rowGap: "5", _largeText: { gridTemplateColumns: "repeat(auto-fill, minmax(5rem, 1fr))" } })}>
              {y.films.map((f) => (
                <li key={f.group.title}>
                  <PosterCard film={f} onOpen={() => setOpen(f)} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <p className={caption}>{t.historyCredit}</p>

      <Suspense fallback={null}>
        <FilmSheet title={open?.group.title ?? null} titles={open?.group.titles} screenings={open?.group.screenings ?? []} today={today} onClose={() => setOpen(null)} />
      </Suspense>
    </>
  )
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className={`${card} ${css({ display: "flex", flexDirection: "column", gap: "1.5", p: "4" })}`}>
      <dt className={caption}>{label}</dt>
      {/* proportional figures: a lone large number looks loose in tabular ones */}
      <dd className={css({ textStyle: "stat", whiteSpace: "nowrap", _largeText: { whiteSpace: "normal" } })}>{value}</dd>
    </div>
  )
}

/** Films per year as columns, one series in `chart`. A year with no program has no column but a
 * question mark: unknown, not zero. Hover, focus or a tap picks a year for the line under the
 * chart; the table under it is the same data for screen readers. */
function PerYear({ years, today }: { years: YearRow[]; today: string }) {
  const t = useStrings()
  const thisYear = Number(today.slice(0, 4))
  const known = years.filter((y) => y.months > 0)
  const [picked, setPicked] = useState(() => (known.some((y) => y.year === thisYear) ? thisYear : (known.at(-1)?.year ?? thisYear)))
  const max = Math.max(1, ...known.map((y) => y.films))
  const peak = known.reduce<YearRow | undefined>((a, b) => (!a || b.films > a.films ? b : a), undefined)
  const row = years.find((y) => y.year === picked)
  const PLOT = 132 // px from the baseline to the tallest column's top, its label above it

  return (
    <figure className={`${card} ${css({ display: "flex", flexDirection: "column", gap: "3", p: "4" })}`}>
      <figcaption className={css({ textStyle: "label-md", fontWeight: "700" })}>{t.perYearChart}</figcaption>
      <div className={css({ display: "flex", flexDirection: "column" })}>
        <div className={css({ display: "flex", alignItems: "stretch", borderBottom: "1px solid token(colors.line)" })}>
          {years.map((y) => {
            const on = y.year === picked
            const label = y.months === 0 ? `${y.year}: ${t.yearUnknown}` : `${y.year}: ${t.yearReadout(y.films, y.screenings, y.months, y.coming)}`
            return (
              <button
                key={y.year}
                type="button"
                aria-label={label}
                aria-pressed={on}
                onClick={() => setPicked(y.year)}
                onPointerEnter={(e) => e.pointerType === "mouse" && setPicked(y.year)}
                onFocus={() => setPicked(y.year)}
                className={css({
                  flex: "1",
                  minWidth: "0",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: "1",
                  pt: "1",
                  roundedTop: "sm",
                  cursor: "pointer",
                  "&[aria-pressed=true]": { bg: "surface-2" },
                  _focusVisible: { outline: "2px solid token(colors.accent)", outlineOffset: "-2px" },
                })}
                style={{ height: `calc(${PLOT}px + 1.5rem)` }}
              >
                {y.months === 0 ? (
                  <span aria-hidden className={css({ textStyle: "label-md", color: "muted", pb: "1" })}>
                    ?
                  </span>
                ) : (
                  <>
                    {/* in large text only the picked year's: two numbers side by side are wider than their columns */}
                    <span
                      aria-hidden
                      data-peak={y === peak ? "" : undefined}
                      className={css({ textStyle: "caption", color: "fg", fontVariantNumeric: "tabular-nums", visibility: "hidden", "&[data-peak]": { visibility: { base: "visible", _largeText: "hidden" } }, "[aria-pressed=true] > &": { visibility: "visible!" } })}
                    >
                      {y.films}
                    </span>
                    <span aria-hidden className={css({ display: "block", width: "min(24px, 64%)", bg: "chart", roundedTop: "xs" })} style={{ height: `${Math.max(2, (y.films / max) * PLOT)}px` }} />
                  </>
                )}
              </button>
            )
          })}
        </div>
        <div aria-hidden className={css({ display: "flex", pt: "1.5" })}>
          {years.map((y) => (
            <span key={y.year} className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", alignItems: "center", fontVariantNumeric: "tabular-nums", _largeText: { writingMode: "vertical-rl", flexDirection: "row", gap: "2" } })}>
              <span className={css({ textStyle: "caption", color: y.year === picked ? "fg" : "muted" })}>{y.year}</span>
              <span className={css({ textStyle: "caption", fontWeight: "500", color: "muted" })}>{t.monthsShort(y.months)}</span>
            </span>
          ))}
        </div>
      </div>
      {row && (
        <p aria-live="polite" className={css({ textStyle: "label-md", minHeight: "2.375rem" })}>
          <span className={css({ fontWeight: "800", fontVariantNumeric: "tabular-nums" })}>{row.year}</span>
          <span className={css({ color: "muted", fontWeight: "500" })}> · {row.months === 0 ? t.yearUnknown : t.yearReadout(row.films, row.screenings, row.months, row.coming)}</span>
        </p>
      )}
      <p className={caption}>{t.perYearNote}</p>
      {/* hidden by a box around it: a table ignores a width under its content's, and 517px of it made the page scroll sideways */}
      <div className={srOnly}>
        <table>
          <caption>{t.perYearChart}</caption>
          <thead>
            <tr>
              <th scope="col">{t.tableYear}</th>
              <th scope="col">{t.statFilms}</th>
              <th scope="col">{t.statScreenings}</th>
              <th scope="col">{t.tableMonths}</th>
            </tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.year}>
                <th scope="row">{y.year}</th>
                {y.months === 0 ? (
                  <td colSpan={3}>{t.yearUnknown}</td>
                ) : (
                  <>
                    <td>{y.films}</td>
                    <td>{y.screenings}</td>
                    <td>{y.months}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}

/** A poster in a 2:3 frame, or a typographic card when TMDB has none or it fails to load. */
function Frame({ src, title, small = false }: { src?: string; title: string; small?: boolean }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className={css({ position: "relative", display: "block", width: "100%", aspectRatio: "2 / 3", rounded: small ? "sm" : "md", overflow: "hidden", bg: "surface-2" })}>
      {src && !failed ? (
        <img
          src={src}
          alt=""
          width={185}
          height={278}
          loading="lazy"
          decoding="async"
          // No crossOrigin: a no-cors request, which the service worker leaves to the browser's
          // cache, so a hundred grid posters do not push the film sheet's out of its 30 (sw.js).
          onError={() => setFailed(true)}
          className={css({ display: "block", width: "100%", height: "100%", objectFit: "cover" })}
        />
      ) : small ? (
        <span aria-hidden className={css({ position: "absolute", inset: "0", display: "grid", placeItems: "center", color: "muted" })}>
          <Clapperboard size={18} />
        </span>
      ) : (
        <span aria-hidden className={css({ position: "absolute", inset: "0", display: "flex", flexDirection: "column", justifyContent: "space-between", p: "2" })}>
          <Clapperboard size={16} className={css({ color: "muted" })} />
          <span className={css({ lineClamp: { base: "5", _largeText: "4" }, overflowWrap: "anywhere", textStyle: "label-md", fontWeight: "800", lineHeight: "1.15", letterSpacing: "-0.01em", color: "fg" })}>{title}</span>
          {/* The cinema's own spelling, not set in capitals: Turkish would make it "SİNEBU". */}
          <span className={css({ textStyle: "badge", color: "muted" })}>SineBU</span>
        </span>
      )}
    </span>
  )
}

function PosterCard({ film: f, onOpen }: { film: HistoryFilm; onOpen: () => void }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const shown = film(f.group.title, f.facts, lang)
  const meta = [f.year, f.directors.join(", ")].filter(Boolean).join(" · ")
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen} className={css({ display: "flex", flexDirection: "column", gap: "1.5", width: "100%", textAlign: "start" })}>
      <Frame src={f.thumb} title={shown.title} />
      <span className={css({ display: "flex", flexDirection: "column", gap: "0.5" })}>
        <span className={css({ lineClamp: { base: "2", _largeText: "none" }, overflowWrap: "anywhere", textStyle: "label-sm", fontWeight: "700", lineHeight: "1.25" })}>{shown.title}</span>
        {shown.original && <span className={css({ lineClamp: { base: "1", _largeText: "none" }, overflowWrap: "anywhere", textStyle: "caption", fontWeight: "500", color: "muted" })}>{shown.original}</span>}
        {meta && <span className={css({ lineClamp: { base: "2", _largeText: "none" }, overflowWrap: "anywhere", textStyle: "caption", fontWeight: "500", color: "muted" })}>{meta}</span>}
        <span className={srOnly}>{t.filmRun(f.group.screenings.length, f.group.first.slice(0, 4))}</span>
      </span>
    </button>
  )
}

function Thumb({ film: f, onOpen }: { film: HistoryFilm; onOpen: () => void }) {
  const { lang } = usePrefs()
  const shown = film(f.group.title, f.facts, lang)
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen} className={css({ display: "flex", flexDirection: "column", gap: "1", width: "4.5rem", textAlign: "start" })}>
      <Frame src={f.thumb} title={shown.title} small />
      <span className={css({ lineClamp: { base: "2", _largeText: "none" }, overflowWrap: "anywhere", textStyle: "caption", fontWeight: "600", lineHeight: "1.2" })}>{shown.title}</span>
    </button>
  )
}
