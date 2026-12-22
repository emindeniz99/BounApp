// Mekik: the next departures on the student's route (Kampüs), and the very
// next one on Bugün once the student has picked a route. Nothing shows while
// shuttle.json does not exist.
import { Bus, ChevronDown, Repeat } from "lucide-react"
import { use } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type ShuttleRoute, shuttle } from "../lib/api"
import { dayMonthYear } from "../lib/dates"
import { campus, hhmm } from "../lib/hours"
import { setPrefs, usePrefs } from "../lib/prefs"
import { dayNames, departuresOn, minuteOf, nextDepartures, pickRoute, runsOn } from "../lib/shuttle"
import { useNow } from "../lib/useNow"
import { Fold } from "./Fold"
import { hint } from "./Load"
import { card } from "./Meal"
import { tapTarget } from "./target"

const caption = css({ textStyle: "caption", color: "muted" })

/** The Kampüs section: route picker, next three departures, every time behind a fold. */
export function ShuttleSection() {
  const t = useStrings()
  const prefs = usePrefs()
  const data = use(shuttle())
  if (!data || data.routes.length === 0) return null
  const route = pickRoute(data, prefs.shuttleRoute, campus(prefs.campus).name.tr)
  if (!route) return null
  const { lang } = prefs

  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <h2 className={css({ textStyle: "title-md" })}>{t.shuttleTitle}</h2>
      <div className={css({ position: "relative" })}>
        <select
          aria-label={t.shuttleRoute}
          value={route.id}
          onChange={(e) => setPrefs({ shuttleRoute: Number(e.target.value) })}
          className={css({
            width: "100%",
            minHeight: "44px",
            pl: "4",
            pr: "8",
            rounded: "full",
            bg: "surface-2",
            color: "fg",
            textStyle: "label-md",
            fontWeight: "600",
            appearance: "none",
            textOverflow: "ellipsis",
            cursor: "pointer",
          })}
        >
          {data.routes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name[lang]}
            </option>
          ))}
        </select>
        <ChevronDown size={18} aria-hidden className={css({ position: "absolute", right: "3", top: "50%", transform: "translateY(-50%)", color: "muted", pointerEvents: "none" })} />
      </div>
      <RouteCard route={route} />
      {route.departures.length > 0 && (
        <Fold label={t.shuttleAll(route.departures.length)}>
          <AllTimes route={route} />
        </Fold>
      )}
      <p className={caption}>{t.shuttleNote}</p>
      <a href={route.url[lang]} target="_blank" rel="noreferrer" className={`${css({ textStyle: "caption", color: "muted", textDecoration: "underline", textUnderlineOffset: "2px" })} ${tapTarget}`}>
        {t.shuttleSource(dayMonthYear(data.read_on, lang))}
      </a>
    </section>
  )
}

function Stops({ route }: { route: ShuttleRoute }) {
  const { lang } = usePrefs()
  return <p className={css({ textStyle: "label-sm", color: "muted" })}>{route.stops.map((s) => s.name[lang]).join(" → ")}</p>
}

function RouteCard({ route }: { route: ShuttleRoute }) {
  const t = useStrings()
  const now = useNow()
  const next = nextDepartures(route, now.weekday, now.minute)
  const tomorrow = departuresOn(route, (now.weekday + 1) % 7)[0]

  return (
    <div className={`${card} ${css({ p: "4", display: "flex", flexDirection: "column", gap: "3" })}`}>
      <Stops route={route} />
      {route.departures.length > 0 &&
        (next.length > 0 ? (
          <div>
            <h3 className={css({ textStyle: "overline", textTransform: "uppercase", color: "muted", mb: "2" })}>{t.shuttleNext}</h3>
            <ol className={css({ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "2", _largeText: { gridTemplateColumns: "1fr" } })}>
              {next.map((d, i) => (
                <li key={d.minute} className={css({ display: "flex", flexDirection: "column", gap: "0.5" })}>
                  <span className={css({ textStyle: "stat-sm", fontVariantNumeric: "tabular-nums", color: i === 0 ? "accent" : "fg" })}>{hhmm(d.minute)}</span>
                  <span className={css({ textStyle: "label-sm", color: "muted" })}>{t.shuttleIn(d.in)}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <p className={hint}>
            {t.shuttleNoMore}
            {tomorrow !== undefined && ` ${t.shuttleFirstTomorrow(tomorrow)}`}
          </p>
        ))}
      <Rings route={route} />
    </div>
  )
}

/** A ring route has no departure times: the university's own words for how often it runs. */
function Rings({ route }: { route: ShuttleRoute }) {
  const { lang } = usePrefs()
  if (!route.rings) return null
  return (
    <ul className={css({ display: "flex", flexDirection: "column", gap: "2" })}>
      {route.rings.map((r) => (
        <li key={r.start + r.end} className={css({ display: "flex", alignItems: "center", gap: "2", textStyle: "body-md", fontWeight: "600" })}>
          <Repeat size={17} aria-hidden className={css({ color: "accent", flexShrink: "0" })} />
          {r.text[lang]}
        </li>
      ))}
    </ul>
  )
}

function AllTimes({ route }: { route: ShuttleRoute }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const now = useNow()
  return (
    <ul className={`${card} ${css({ p: "4", display: "flex", flexWrap: "wrap", gap: "2" })}`}>
      {route.departures.map((d) => {
        const gone = !runsOn(d, now.weekday) || minuteOf(d.time) < now.minute
        return (
          <li
            key={d.time + (d.days ?? []).join()}
            className={css({ px: "3", py: "1.5", rounded: "full", bg: "surface-2", textStyle: "label-md", fontVariantNumeric: "tabular-nums", color: gone ? "muted" : "fg", fontWeight: gone ? "500" : "700" })}
          >
            {d.time}
            {d.days && <span className={css({ fontWeight: "500", color: "muted" })}> · {t.shuttleOnly(dayNames(d.days, lang))}</span>}
          </li>
        )
      })}
    </ul>
  )
}

/** Bugün: the very next bus on the route the student picked, or how often a ring runs; nothing before they
 * pick one, nor after the day's last bus. */
export function NextShuttle() {
  const t = useStrings()
  const { shuttleRoute, lang } = usePrefs()
  const now = useNow()
  if (shuttleRoute === null) return null // do not fetch the file for students who never chose a route
  const route = use(shuttle())?.routes.find((r) => r.id === shuttleRoute)
  const next = route && nextDepartures(route, now.weekday, now.minute, 1)[0]
  if (!route || (!next && !route.rings)) return null
  return (
    <section className={`${card} ${css({ p: "4", display: "flex", flexDirection: "column", gap: "1" })}`}>
      <h2 className={css({ display: "flex", alignItems: "center", gap: "2", textStyle: "label-md", fontWeight: "700" })}>
        <Bus size={17} aria-hidden className={css({ color: "accent" })} />
        {t.shuttleTitle}
      </h2>
      {next && (
        <p className={css({ display: "flex", alignItems: "baseline", gap: "2", _largeText: { flexWrap: "wrap" } })}>
          <span className={css({ textStyle: "stat-sm", color: "accent", fontVariantNumeric: "tabular-nums" })}>{hhmm(next.minute)}</span>
          <span className={css({ textStyle: "label-md", color: "muted" })}>{t.shuttleIn(next.in)}</span>
        </p>
      )}
      <Rings route={route} />
      <p className={css({ textStyle: "label-sm", color: "muted" })}>{route.stops.map((s) => s.name[lang]).join(" → ")}</p>
    </section>
  )
}
