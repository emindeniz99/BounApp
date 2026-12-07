// The film sheet: slides up when a SineBU film is tapped on Kampüs or Bugün.
// The program gives the title and the screenings; films.json (lib/films.ts)
// adds what is known: year, director, runtime, genres, overview, a poster
// beside the title, and links out. The sheet opens at once with what the
// program says and fills in when films.json arrives. The archive (Kampüs,
// ?view=sinebu) opens it for a film of any year, with every spelling of its
// title; a screening still to come can be added to a calendar.
import { Drawer } from "@base-ui/react/drawer"
import { CalendarPlus, ExternalLink, Search, X } from "lucide-react"
import { Suspense, use, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import type { Screening } from "../lib/api"
import { download, eventIcs, googleEventUrl, icsName, type ScreeningEvent } from "../lib/calendar"
import { dayMonthYear, longDate } from "../lib/dates"
import { type FilmFacts, type LinkKey, film, films, screeningsOf } from "../lib/films"
import { usePrefs } from "../lib/prefs"
import { stripMarker } from "../lib/sinebu"
import { useNow } from "../lib/useNow"
import { CalendarMenu } from "./CalendarMenu"
import { Sheet } from "./Sheet"
import { tapTarget } from "./target"

const action = css({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "2",
  minHeight: "48px",
  rounded: "md",
  bg: "surface-2",
  textStyle: "label-md",
  fontWeight: "600",
})
const badge = css({ textStyle: "badge", bg: "accent-soft", color: "accent", rounded: "sm", px: "1.5", py: "0.5", whiteSpace: "nowrap" })

/** titles: every program spelling of the film (the archive groups them); just the title when left out. */
type Props = { title: string; titles?: readonly string[]; screenings: readonly Screening[]; today: string }

/** screenings: every screening the screen has read; the sheet picks the film's own. */
export function FilmSheet({ title, onClose, ...rest }: Omit<Props, "title"> & { title: string | null; onClose: () => void }) {
  void films() // read films.json before a film is tapped, so the sheet opens complete
  return (
    <Sheet open={title !== null} onClose={onClose}>
      {title !== null && (
        <Suspense fallback={<Body {...rest} title={title} facts={undefined} />}>
          <WithFacts {...rest} title={title} />
        </Suspense>
      )}
    </Sheet>
  )
}

function WithFacts(props: Props) {
  const all = use(films())
  const facts = [props.title, ...(props.titles ?? [])].map((t) => all?.films[t]).find(Boolean)
  return <Body {...props} facts={facts} />
}

function Body({ title, titles, screenings, today, facts }: Props & { facts: FilmFacts | undefined }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const now = useNow()
  const f = film(title, facts, lang)
  const days = screeningsOf(titles ?? title, screenings)
  const hhmm = `${String(Math.floor(now.minute / 60)).padStart(2, "0")}:${String(now.minute % 60).padStart(2, "0")}`
  // A screening can be added until it starts; one without a time cannot.
  const coming = (s: Screening) => Boolean(s.time) && (s.date > now.date || (s.date === now.date && s.time! >= hhmm))
  const line = [f.year, f.directors.length > 0 && t.directedBy(f.directors), f.minutes && t.minutes(f.minutes)].filter(Boolean).join(" · ")
  const label: Record<LinkKey, string> = { google: t.google, imdb: "IMDb", letterboxd: "Letterboxd", tmdb: "TMDB" }

  return (
    <Drawer.Content className={css({ px: "5", pt: "3", display: "flex", flexDirection: "column", gap: "4" })}>
      <div aria-hidden className={css({ width: "40px", height: "5px", rounded: "full", bg: "line", mx: "auto" })} />
      <div className={css({ display: "flex", alignItems: "flex-start", gap: "3" })}>
        {f.poster && <Poster key={f.poster} src={f.poster} alt={t.posterOf(f.title)} />}
        <div className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "1" })}>
          {/* The cinema's own spelling, not set in capitals: Turkish would make it "SİNEBU". */}
          <p className={css({ textStyle: "overline", color: "muted" })}>SineBU</p>
          <Drawer.Title className={css({ textStyle: "title-lg", overflowWrap: "anywhere" })}>{f.title}</Drawer.Title>
          {f.original && <p className={css({ textStyle: "label-md", color: "muted" })}>{f.original}</p>}
          {line && <p className={css({ textStyle: "label-sm", color: "muted" })}>{line}</p>}
          {f.genres.length > 0 && <p className={css({ textStyle: "label-sm", color: "muted" })}>{f.genres.join(", ")}</p>}
        </div>
        <Drawer.Close aria-label={t.close} className={css({ display: "grid", placeItems: "center", width: "44px", height: "44px", rounded: "full", bg: "surface-2", color: "muted", flexShrink: "0" })}>
          <X size={18} aria-hidden />
        </Drawer.Close>
      </div>

      {f.overview && (
        <p lang={f.overview.lang} className={css({ textStyle: "body-md" })}>
          {f.overview.text}
        </p>
      )}

      {days.length > 0 && (
        <section className={css({ display: "flex", flexDirection: "column", gap: "2" })}>
          <h3 className={css({ textStyle: "label-md", fontWeight: "700" })}>{t.screenings}</h3>
          <ul className={css({ display: "flex", flexDirection: "column", bg: "surface-2", rounded: "lg", px: "3" })}>
            {days.map((d) => (
              <li
                key={d.date}
                data-past={d.date < today ? "" : undefined}
                className={css({
                  display: "flex",
                  alignItems: "center",
                  gap: "3",
                  minHeight: "44px",
                  py: "2",
                  textStyle: "label-md",
                  borderTop: "1px solid token(colors.line)",
                  _first: { borderTop: "none" },
                  "&[data-past]": { color: "muted", fontWeight: "500" },
                })}
              >
                <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" })}>
                  <span className={css({ display: "flex", alignItems: "center", gap: "2" })}>
                    {d.date.slice(0, 4) === today.slice(0, 4) ? longDate(d.date, lang) : dayMonthYear(d.date, lang)}
                    {d.date === today && <span className={badge}>{t.today}</span>}
                  </span>
                  {/* The program's own words for a special screening: a series, a talk. */}
                  {[...new Set(d.shows.flatMap((s) => stripMarker(s.title).note ?? []))].map((note) => (
                    <span key={note} className={css({ textStyle: "label-sm", fontWeight: "500", color: "muted" })}>
                      {note}
                    </span>
                  ))}
                </span>
                <span className={css({ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: "1.5", fontVariantNumeric: "tabular-nums" })}>
                  {d.shows.some((s) => s.time && !coming(s)) && (
                    <span>
                      {d.shows
                        .filter((s) => s.time && !coming(s))
                        .map((s) => s.time)
                        .join(" · ")}
                    </span>
                  )}
                  {d.shows.filter(coming).map((s, i) => (
                    <AddScreening key={`${s.time}${i}`} event={{ title: s.title, date: s.date, time: s.time!, minutes: s.minutes ?? f.minutes }} label={t.addScreening(`${longDate(s.date, lang)} ${s.time}`)} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={css({ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2" })}>
        {f.links.map((l) => (
          <a key={l.key} href={l.href} target="_blank" rel="noreferrer" className={action}>
            {l.key === "google" ? <Search size={16} aria-hidden /> : <ExternalLink size={16} aria-hidden />}
            {label[l.key]}
          </a>
        ))}
      </div>

      {f.sources.length > 0 && <p className={css({ textStyle: "caption", color: "muted" })}>{t.filmSources(f.sources)}</p>}
    </Drawer.Content>
  )
}

/** A screening's time as a button: Google Calendar, or an .ics file made here (offline too). */
function AddScreening({ event, label }: { event: ScreeningEvent; label: string }) {
  const t = useStrings()
  return (
    <CalendarMenu
      label={label}
      heading={t.calThisScreening}
      choices={[
        { key: "google", label: t.calGoogle, href: googleEventUrl(event) },
        { key: "ics", label: t.calFile, icon: "download", onSelect: () => download(eventIcs(event, new Date()), icsName(event)) },
      ]}
      trigger={
        <>
          <CalendarPlus size={14} aria-hidden />
          {event.time}
        </>
      }
      className={`${css({ display: "flex", alignItems: "center", gap: "1", height: "30px", px: "2.5", rounded: "full", bg: "surface", color: "accent", textStyle: "label-md", fontWeight: "700", fontVariantNumeric: "tabular-nums" })} ${tapTarget}`}
    />
  )
}

/** The poster beside the title; a poster that fails to load leaves no frame. */
function Poster({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <div className={css({ width: "96px", flexShrink: "0", aspectRatio: "2 / 3", rounded: "md", overflow: "hidden", bg: "surface-2" })}>
      <img
        src={src}
        alt={alt}
        width={342}
        height={513}
        loading="lazy"
        decoding="async"
        // CORS, so the service worker may keep a copy for offline (sw.js)
        crossOrigin="anonymous"
        onError={() => setFailed(true)}
        className={css({ display: "block", width: "100%", height: "100%", objectFit: "cover" })}
      />
    </div>
  )
}
