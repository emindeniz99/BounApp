// Etkinlikler on Kampüs: the next few events of the university's event
// calendar, each linking to its official page, "Takvime ekle" for events.ics
// and for each event still to start, and a link to the whole calendar.
// Nothing shows while events.json is missing or has nothing ahead.
import { ExternalLink } from "lucide-react"
import { use } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type CampusEvent, events } from "../lib/api"
import { FEEDS, campusEvent, isAllDay } from "../lib/calendar"
import { inLang, upcomingEvents } from "../lib/campus"
import { dateRange } from "../lib/dates"
import { usePrefs } from "../lib/prefs"
import { useNow } from "../lib/useNow"
import { AddEventMenu, SubscribeMenu } from "./CalendarMenu"
import { card } from "./Meal"

/** Events shown; the official calendar has the rest. */
const SHOWN = 4

const row = css({ mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })

export function EventsSection() {
  const t = useStrings()
  const { lang } = usePrefs()
  const now = useNow()
  const data = use(events())
  const next = upcomingEvents(data?.events ?? [], now).slice(0, SHOWN)
  if (!data || next.length === 0) return null
  const at = `${now.date}T${String(Math.floor(now.minute / 60)).padStart(2, "0")}:${String(now.minute % 60).padStart(2, "0")}`

  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <div className={css({ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "3", _largeText: { flexWrap: "wrap", rowGap: "0" } })}>
        <h2 className={css({ textStyle: "title-md" })}>{t.eventsTitle}</h2>
        <SubscribeMenu feed={FEEDS.events} label={`${t.eventsTitle}: ${t.addToCalendar}`} heading={t.calSubscribeEvents} />
      </div>
      <ol className={card}>
        {next.map((e) => (
          // an event can be added until it starts, as a SineBU screening
          <EventRow key={e.start + inLang(e.url, "tr")} event={e} add={e.start.slice(0, 16) > at} />
        ))}
      </ol>
      {/* as SineBU's archive pill, under the list */}
      <a
        href={data.source[lang]}
        target="_blank"
        rel="noreferrer"
        className={css({ display: "flex", alignItems: "center", gap: "2", minHeight: "44px", px: "4", rounded: "full", bg: "surface-2", textStyle: "label-md", fontWeight: "600", color: "fg", "& > svg": { color: "muted" } })}
      >
        <span className={css({ flex: "1" })}>{t.eventsAll}</span>
        <ExternalLink size={16} aria-hidden />
      </a>
      <p className={css({ textStyle: "caption", color: "muted" })}>{t.eventsNote}</p>
    </section>
  )
}

function EventRow({ event: e, add }: { event: CampusEvent; add: boolean }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const locale = lang === "tr" ? "tr-TR" : "en-GB"
  const day = e.start.slice(0, 10)
  const last = (e.end ?? e.start).slice(0, 10)
  const noon = new Date(`${day}T12:00:00Z`)
  const when = last === day ? noon.toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" }) : dateRange(day, last, lang)
  // a day-long entry's midnight is no time to show
  const detail = [isAllDay(e) ? when : `${when} ${e.start.slice(11, 16)}`, e.place].filter(Boolean).join(" · ")

  return (
    <li className={`${row} ${css({ display: "flex", alignItems: "center", gap: "1" })}`}>
      <a href={inLang(e.url, lang)} target="_blank" rel="noreferrer" className={css({ flex: "1", minWidth: "0", display: "flex", alignItems: "center", gap: "3", minHeight: "54px", py: "3", _largeText: { flexDirection: "column", alignItems: "stretch", gap: "1" } })}>
        <span className={css({ width: "4.25rem", flexShrink: "0", display: "flex", flexDirection: "column", alignItems: "center", color: "accent", _largeText: { width: "auto", flexDirection: "row", alignItems: "baseline", gap: "2" } })}>
          <span className={css({ textStyle: "stat-sm", fontVariantNumeric: "tabular-nums" })}>{noon.getUTCDate()}</span>
          <span className={css({ textStyle: "caption" })}>{noon.toLocaleDateString(locale, { month: "short", timeZone: "UTC" })}</span>
        </span>
        <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
          <span className={css({ textStyle: "body-md", fontWeight: "600", lineHeight: "1.35" })}>{inLang(e.title, lang)}</span>
          <span className={css({ textStyle: "label-sm", color: "muted" })}>{detail}</span>
        </span>
      </a>
      {add && <AddEventMenu event={campusEvent(e)} label={`${inLang(e.title, lang)}: ${t.addToCalendar}`} heading={t.calThisEvent} />}
    </li>
  )
}
