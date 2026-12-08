// Bugün: what is served now on the student's campus, in Ramadan the
// announced hours, a new cafeteria announcement, then the day's meals (the
// one served now or next open, the others closed with what sets them
// apart), the next shuttle on the student's route, the campus weather, the
// next two dates on the academic calendar and tonight's SineBU films.
import { ChevronRight, Clapperboard, ExternalLink, Megaphone, Moon } from "lucide-react"
import { Suspense, lazy, use, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { newAnnouncements } from "../lib/announcements"
import { type Academic, type RamadanAnnouncement, academicYear, announcements, cinema, ramadan } from "../lib/api"
import { academicYearOf } from "../lib/campus"
import { type Clock, addDays, dayMonthYear, daysBetween, longDate, weekdayOf } from "../lib/dates"
import { type Day, MEALS, type Serving, type Slot, serving, windows } from "../lib/hours"
import { usePrefs } from "../lib/prefs"
import { isRamadan, ramadanAnnouncement, ramadanDay } from "../lib/ramadan"
import { useNow } from "../lib/useNow"
import { Load, Skeleton } from "../ui/Load"
import { MealFold } from "../ui/MealFold"
import { NextShuttle } from "../ui/Shuttle"
import { tapTarget } from "../ui/target"
import { Weather } from "../ui/Weather"

const FilmSheet = lazy(() => import("../ui/FilmSheet").then((m) => ({ default: m.FilmSheet })))

const stack = css({ display: "flex", flexDirection: "column", gap: "4", pb: "6" })

export function Today() {
  const now = useNow()
  // Only a Ramadan day, or the evening before one, can have other hours
  // (lib/ramadan.ts), so the rest of the year nothing waits for ramadan.json.
  const ramadanNear = isRamadan(now.date) || isRamadan(addDays(now.date, 1))

  return (
    <div className={stack}>
      {ramadanNear ? (
        <Load skeleton={<Skeleton height="236px" />}>
          <RamadanServing now={now} />
        </Load>
      ) : (
        <ServingNow now={now} />
      )}
      <Load skeleton={null}>
        <NextShuttle />
      </Load>
      <Weather />
      <Load skeleton={<Skeleton height="104px" />}>
        <Countdowns today={now.date} />
      </Load>
      <Load skeleton={null}>
        <Tonight today={now.date} />
      </Load>
    </div>
  )
}

function RamadanServing({ now }: { now: Clock }) {
  const doc = use(ramadan())
  const announcement = ramadanAnnouncement(doc, now.date) ?? ramadanAnnouncement(doc, addDays(now.date, 1))
  return <ServingNow now={now} announcement={announcement} />
}

/** The hero, in Ramadan the announced hours, the new announcements, and the meals of the day shown. */
function ServingNow({ now, announcement }: { now: Clock; announcement?: RamadanAnnouncement }) {
  const t = useStrings()
  const { campus, lang } = usePrefs()
  const hoursOn = (date: string): Day => {
    const usual = windows(campus, weekdayOf(date))
    return ramadanDay(usual, announcement, campus, date) ?? usual
  }
  // A day with a sahur window has the Ramadan hours: its dinner is the evening (iftar) window.
  const name = (date: string, m: Slot) => (m === "dinner" && hoursOn(date).sahur ? t.ramadan.iftar : t.meals[m])
  const today = hoursOn(now.date)
  const state = serving(today, now.minute)

  // After the last meal the list turns to tomorrow's first one. Sahur has no
  // menu of its own, so while it is served or next the day's first meal opens.
  const tomorrow = addDays(now.date, 1)
  const firstMeal = (day: Day) => MEALS.find((m) => day[m])
  const shown = state.state === "over"
    ? { date: tomorrow, meal: firstMeal(hoursOn(tomorrow)) }
    : { date: now.date, meal: state.meal === "sahur" ? firstMeal(today) : state.meal }
  // Every meal of the day, in order; the one served now or next is open.
  const hours = hoursOn(shown.date)
  const day = shown.date === now.date ? "" : shown.date === tomorrow ? `${t.tomorrow} · ` : `${longDate(shown.date, lang)} · `
  const inForce = announcement?.ramadan && announcement.ramadan.first_day <= now.date && now.date <= announcement.ramadan.last_day

  return (
    <>
      <Hero state={state} hasService={Object.keys(today).length > 0} label={state.state === "over" ? "" : name(now.date, state.meal)} />
      {inForce && <RamadanHours announcement={announcement} />}
      <Load skeleton={null}>
        <News today={now.date} />
      </Load>
      {shown.meal && (
        <Load skeleton={<Skeleton height="480px" />}>
          {MEALS.filter((m) => hours[m]).map((m) =>
            m === shown.meal ? (
              <MealFold
                key={`${shown.date} ${m} open`}
                open
                date={shown.date}
                meal={m}
                heading={`${shown.date === now.date ? (state.state === "open" && state.meal === m ? t.now : t.next) : shown.date === tomorrow ? t.tomorrow : longDate(shown.date, lang)} · ${name(shown.date, m)}`}
                link
              />
            ) : (
              <MealFold key={`${shown.date} ${m}`} open={false} date={shown.date} meal={m} heading={`${day}${name(shown.date, m)}`} hours={t.window(hours[m]!)} link />
            ),
          )}
        </Load>
      )}
    </>
  )
}

/** The Ramadan hours as the cafeteria announced them, with the announcement's date and link. One the
 * data job could not read is its link only, and the usual hours stand. */
function RamadanHours({ announcement: a }: { announcement: RamadanAnnouncement }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const rows = a.hours ? ([["sahur", a.hours.sahur], ["lunch", a.hours.lunch], ["dinner", a.hours.iftar]] as const) : []
  const note = css({ textStyle: "label-sm", color: "muted" })
  return (
    <section className={css({ bg: "surface", rounded: "xl", boxShadow: "card", p: "4", display: "flex", flexDirection: "column", gap: "2" })}>
      <h2 className={css({ display: "flex", alignItems: "center", gap: "2", textStyle: "label-md", fontWeight: "700" })}>
        <Moon size={17} aria-hidden className={css({ color: "accent" })} />
        {t.ramadan.title}
      </h2>
      {a.campuses && <p className={note}>{t.ramadan.campuses(a.campuses.join(", "))}</p>}
      {a.hours ? (
        <dl className={css({ display: "grid", gridTemplateColumns: "1fr auto", columnGap: "3", rowGap: "1", textStyle: "body-md" })}>
          {rows.map(([slot, w]) =>
            w && (
              <div key={slot} className={css({ display: "contents" })}>
                <dt>{slot === "dinner" ? t.ramadan.iftar : t.meals[slot]}</dt>
                <dd className={css({ fontWeight: "600", fontVariantNumeric: "tabular-nums" })}>{`${w.start}–${w.end}`}</dd>
              </div>
            ),
          )}
        </dl>
      ) : (
        <p className={note}>{t.ramadan.unread}</p>
      )}
      {a.hours && a.sahur_package?.includes("dinner") && <p className={note}>{t.ramadan.package(a.sahur_package.includes("kiosk") ? a.kiosk_closes : undefined)}</p>}
      <a
        href={a.url}
        target="_blank"
        rel="noreferrer"
        className={`${css({ display: "inline-flex", alignItems: "center", gap: "1.5", alignSelf: "flex-start", textStyle: "label-sm", color: "muted", textDecoration: "underline", textUnderlineOffset: "2px", "& > svg": { flexShrink: "0" } })} ${tapTarget}`}
      >
        {t.ramadan.source(dayMonthYear(a.date, lang))}
        <ExternalLink size={14} aria-hidden />
      </a>
    </section>
  )
}

function Hero({ state, hasService, label }: { state: Serving; hasService: boolean; label: string }) {
  const t = useStrings()
  const box = css({ bg: "hero", color: "hero-fg", rounded: "2xl", p: "5", display: "flex", flexDirection: "column", gap: "1" })
  const muted = css({ color: "hero-muted", textStyle: "label-md" })

  if (state.state === "over" || !hasService) {
    return (
      <section className={box}>
        <h1 className={css({ textStyle: "title-lg" })}>{hasService ? t.over : t.noService}</h1>
        <p className={muted}>{t.overHint}</p>
      </section>
    )
  }

  const open = state.state === "open"
  return (
    <section className={box} aria-live="polite">
      <div className={css({ display: "flex", justifyContent: "space-between", alignItems: "center" })}>
        <span className={css({ textStyle: "overline", textTransform: "uppercase", color: "hero-muted", display: "flex", alignItems: "center", gap: "1.5" })}>
          {open && <span aria-hidden className={css({ width: "8px", height: "8px", rounded: "full", bg: "hero-ok" })} />}
          {open ? t.now : t.next}
        </span>
        <span className={css({ textStyle: "label-md", color: "hero-muted", fontVariantNumeric: "tabular-nums" })}>{t.window(state.window)}</span>
      </div>
      <h1 className={css({ textStyle: "headline-lg" })}>{label}</h1>
      <p className={css({ textStyle: "display", fontVariantNumeric: "tabular-nums", mt: "2" })}>
        {open ? t.left(state.left) : t.startsIn(state.startsIn)}
      </p>
      <p className={muted}>{open ? t.closesAt(state.window[1]) : t.startsAt(state.window[0])}</p>
      {open && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(state.progress * 100)}
          aria-label={label}
          className={css({ height: "6px", rounded: "full", bg: "hero-track", mt: "3", overflow: "hidden" })}
        >
          <div className={css({ height: "100%", bg: "hero-fg", rounded: "full" })} style={{ width: `${state.progress * 100}%` }} />
        </div>
      )}
    </section>
  )
}

function Countdowns({ today }: { today: string }) {
  const t = useStrings()
  const year = academicYearOf(today)
  const soon = (doc: Academic | null) => (doc?.events ?? []).filter((e) => e.start >= today && !e.gone_since).sort((a, b) => a.start.localeCompare(b.start))
  let events = soon(use(academicYear(year)))
  // Late in the academic year the next dates are in next year's file (404, null, until the calendar lists them).
  if (events.length < 2) events = [...events, ...soon(use(academicYear(year + 1)))]
  events = events.slice(0, 2)
  if (events.length === 0) return null
  return (
    <section className={css({ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3" })}>
      {events.map((e) => (
        <a
          key={e.url ?? e.title + e.start} // what academic.ics's UID is made of: two entries can share a title and start
          href={e.url}
          target="_blank"
          rel="noreferrer"
          className={css({ bg: "surface", rounded: "lg", boxShadow: "card", p: "4", display: "flex", flexDirection: "column", gap: "1" })}
        >
          <span className={css({ textStyle: "stat-sm", color: "accent", fontVariantNumeric: "tabular-nums" })}>{t.dayLeft(daysBetween(today, e.start))}</span>
          <span className={css({ textStyle: "label-sm", color: "muted", lineClamp: "3" })}>{e.title}</span>
        </a>
      ))}
    </section>
  )
}

/** Announcements first seen in the last week; a closure matters before the menu does. */
function News({ today }: { today: string }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const items = newAnnouncements(use(announcements()), today)
  if (items.length === 0) return null
  return (
    <section className={css({ bg: "surface", rounded: "xl", boxShadow: "card", px: "4", pt: "4", pb: "1", display: "flex", flexDirection: "column" })}>
      <h2 className={css({ display: "flex", alignItems: "center", gap: "2", textStyle: "label-md", fontWeight: "700" })}>
        <Megaphone size={17} aria-hidden className={css({ color: "accent" })} />
        {t.announcementTitle}
      </h2>
      <ul>
        {items.map((a) => (
          <li key={a.id} className={css({ borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
            <a href={a.url} target="_blank" rel="noreferrer" className={css({ display: "flex", alignItems: "center", gap: "3", minHeight: "54px", py: "2" })}>
              <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
                <span className={css({ textStyle: "body-md", fontWeight: "600", lineHeight: "1.35" })}>{a.title}</span>
                <span className={css({ textStyle: "label-sm", color: "muted" })}>{t.announcedOn(dayMonthYear(a.date, lang))}</span>
              </span>
              <ExternalLink size={17} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Tonight({ today }: { today: string }) {
  const t = useStrings()
  const month = use(cinema(today.slice(0, 7)))?.screenings ?? []
  const films = month.filter((s) => s.date === today)
  const [open, setOpen] = useState<string | null>(null)
  if (films.length === 0) return null
  return (
    <section className={css({ bg: "surface", rounded: "xl", boxShadow: "card", p: "4", display: "flex", flexDirection: "column", gap: "2" })}>
      <h2 className={css({ display: "flex", alignItems: "center", gap: "2", textStyle: "label-md", fontWeight: "700" })}>
        <Clapperboard size={17} aria-hidden className={css({ color: "accent" })} />
        {t.tonight}
      </h2>
      <ul className={css({ display: "flex", flexDirection: "column" })}>
        {films.map((f) => (
          <li key={f.date + f.time + f.title}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setOpen(f.title)}
              className={css({ display: "flex", alignItems: "center", gap: "3", width: "100%", minHeight: "44px", textAlign: "start", textStyle: "body-md" })}
            >
              <span className={css({ color: "muted", fontVariantNumeric: "tabular-nums", minWidth: "44px" })}>{f.time}</span>
              <span className={css({ flex: "1", minWidth: "0" })}>{f.title}</span>
              <ChevronRight size={16} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
            </button>
          </li>
        ))}
      </ul>
      <Suspense fallback={null}>
        <FilmSheet title={open} screenings={month} today={today} onClose={() => setOpen(null)} />
      </Suspense>
    </section>
  )
}
