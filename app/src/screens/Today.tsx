// Bugün: what is served now on the student's campus (or that no menu is
// published for it), in Ramadan the announced hours, a new cafeteria
// announcement, then the day's meals (the one served now or next open, the
// others closed with what sets them apart), the next shuttle on the
// student's route, the campus weather, the next two dates on the academic
// calendar and tonight's SineBU films.
import { ChevronRight, Clapperboard, ExternalLink, Megaphone, Moon } from "lucide-react"
import { type MouseEvent, Suspense, lazy, use, useState } from "react"
import { css } from "../../styled-system/css"
import { type Strings, useStrings } from "../i18n"
import { newAnnouncements } from "../lib/announcements"
import { type Academic, type RamadanAnnouncement, academicYear, announcements, cinema, ramadan } from "../lib/api"
import { academicYearOf, holidayOn } from "../lib/campus"
import { type Clock, addDays, dayMonthYear, daysBetween } from "../lib/dates"
import { type Day, MEALS, type Slot } from "../lib/hours"
import { usePrefs } from "../lib/prefs"
import { hoursOn, inForce, nearAnnouncement, ramadanNear } from "../lib/ramadan"
import { useNow } from "../lib/useNow"
import { Hold, Load, Skeleton, hint } from "../ui/Load"
import { MealFold } from "../ui/MealFold"
import { type Menus, type Shown, menusOf, notServed, shownAt } from "../ui/menus"
import { NextShuttle } from "../ui/Shuttle"
import { tapTarget } from "../ui/target"
import { Weather } from "../ui/Weather"

const FilmSheet = lazy(() => import("../ui/FilmSheet").then((m) => ({ default: m.FilmSheet })))

// Each part has its own offline note, since one file can fail alone. When several do, only the first shows.
const stack = css({ display: "flex", flexDirection: "column", gap: "4", pb: "6", "& > [role=status] ~ [role=status]": { display: "none" } })

/** The one note stands for every part that failed, so its button retries them all, as coming back online does. */
function retryAll(e: MouseEvent) {
  if ((e.target as Element).closest("[role=status] button")) dispatchEvent(new Event("online"))
}

export function Today() {
  const now = useNow()
  return (
    <div className={stack} onClick={retryAll}>
      {ramadanNear(now.date) ? (
        <Load hold skeleton={<Skeleton height="236px" />}>
          <RamadanServing now={now} />
        </Load>
      ) : (
        <ServingNow now={now} />
      )}
      <Load hold skeleton={null}>
        <NextShuttle />
      </Load>
      <Weather />
      <Load hold skeleton={<Skeleton height="104px" />}>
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
  const announcement = nearAnnouncement(doc, now.date)
  return <ServingNow now={now} announcement={announcement} unannounced={!!doc && !announcement} />
}

/** The hero, in Ramadan the announced hours, the new announcements, and the meals of the day shown. */
function ServingNow({ now, announcement, unannounced = false }: { now: Clock; announcement?: RamadanAnnouncement; unannounced?: boolean }) {
  const t = useStrings()
  const { campus } = usePrefs()
  const windowsOn = (date: string): Day => hoursOn(campus, date, announcement)
  // A day with a sahur window has the Ramadan hours: its dinner is the evening (iftar) window.
  const name = (date: string, m: Slot) => (m === "dinner" && windowsOn(date).sahur ? t.ramadan.iftar : t.meals[m])
  const props = { now, windowsOn, name }
  const meals = <Skeleton height="480px" />

  return (
    <>
      {/* The usual hours stand until the day's file says otherwise, and when it is out of reach. One skeleton
          stands for all below: each of the Loads has it, and each holds back the next. */}
      <Suspense
        fallback={
          <>
            <Hero {...props} menusOn={() => undefined} />
            {meals}
            <Hold />
          </>
        }
      >
        <Hero {...props} menusOn={(date) => menusOf(date, now.date)} />
      </Suspense>
      {inForce(announcement, now.date) && <RamadanHours announcement={announcement} />}
      {unannounced && <p className={hint}>{t.ramadan.unannounced}</p>}
      <Load hold skeleton={meals}>
        <Holiday {...props} />
      </Load>
      <Load hold skeleton={meals}>
        <News today={now.date} />
      </Load>
      <Load hold skeleton={meals}>
        <Meals {...props} />
      </Load>
    </>
  )
}

type Props = { now: Clock; windowsOn: (date: string) => Day; name: (date: string, m: Slot) => string }

const ANNOUNCEMENTS = "https://yemekhane.bogazici.edu.tr/tr/site/announcements"

/** On an official holiday most campuses serve, but some closed or changed their hours, which only an
 * announcement tells. It speaks of the day whose meals are listed, which is tomorrow in the evening. */
function Holiday({ now, windowsOn }: Props) {
  const t = useStrings()
  const { open } = shownAt(now, windowsOn, (date) => menusOf(date, now.date))
  const date = open?.date ?? now.date
  if (!holidayOn(use(academicYear(academicYearOf(date)))?.events ?? [], date)) return null
  return (
    <p className={hint}>
      <span>
        {t.holiday(date !== now.date)} ·{" "}
        <a href={ANNOUNCEMENTS} target="_blank" rel="noreferrer" className={`${css({ textDecoration: "underline", textUnderlineOffset: "2px" })} ${tapTarget}`}>
          {t.holidayLink}
        </a>
      </span>
    </p>
  )
}

/** Every meal of the day, in order, the one served now or next open. After the last meal with a menu the
 * list turns to tomorrow; when tomorrow has none it stays on today's while a meal is still to come. */
function Meals({ now, windowsOn, name }: Props) {
  const t = useStrings()
  const { state, menus, open } = shownAt(now, windowsOn, (date) => menusOf(date, now.date))
  const date = open?.date ?? now.date
  if (!open && (state.state === "over" || menus?.meals.length === 0)) return null // the hero says it
  const hours = windowsOn(date)
  const today = date === now.date
  return MEALS.filter((m) => hours[m]).map((m) =>
    m === open?.meal ? (
      <MealFold key={`${date} ${m} open`} open date={date} meal={m} heading={`${!today ? t.tomorrow : state.state === "open" && state.meal === m ? t.now : t.next} · ${name(date, m)}`} link />
    ) : (
      <MealFold key={`${date} ${m}`} open={false} date={date} meal={m} heading={`${today ? "" : `${t.tomorrow} · `}${name(date, m)}`} hours={t.window(hours[m]!)} link />
    ),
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
        <dl className={css({ display: "grid", gridTemplateColumns: "1fr auto", columnGap: "3", rowGap: "1", textStyle: "body-md", _largeText: { gridTemplateColumns: "1fr" } })}>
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

/** The time left of the meal served now, or until the next one. Without a menu for that meal the card says
 * so instead of counting down, with the next meal that has one. */
function Hero({ now, windowsOn, name, menusOn }: Props & { menusOn: (date: string) => Menus | undefined }) {
  const t = useStrings()
  const shown = shownAt(now, windowsOn, menusOn)
  const { state, menus } = shown
  const label = state.state === "over" ? "" : name(now.date, state.meal)
  const none = notServed(t, windowsOn(now.date), state, menus, label)
  const box = css({ bg: "hero", color: "hero-fg", rounded: "2xl", p: "5", display: "flex", flexDirection: "column", gap: "1" })
  const muted = css({ color: "hero-muted", textStyle: "label-md" })

  if (none || state.state === "over") {
    const next = nextLine(t, now, windowsOn, name, shown)
    return (
      <section className={box}>
        <h1 className={css({ textStyle: "title-lg" })}>{none}</h1>
        {state.state !== "over" && (menus?.meals.length !== 0 || menus.notYet) && <p className={muted}>{t.usualHours(label, t.window(state.window))}</p>}
        {next && <p className={muted}>{next}</p>}
      </section>
    )
  }

  const open = state.state === "open"
  return (
    <section className={box} aria-live="polite">
      <div className={css({ display: "flex", justifyContent: "space-between", alignItems: "center", _largeText: { flexWrap: "wrap" } })}>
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

/** The hero's last line when nothing is served now: the next meal with a menu, or that tomorrow has none. */
function nextLine(t: Strings, now: Clock, windowsOn: Props["windowsOn"], name: Props["name"], { state, menus, open, tomorrow }: Shown): string | undefined {
  if (open) {
    const hours = windowsOn(open.date)
    if (state.state === "over" && open.meal === MEALS.find((m) => hours[m])) return t.overHint
    return t.nextMenu(name(open.date, open.meal), open.date !== now.date, hours[open.meal]![0])
  }
  // When today's menu is not out, neither is tomorrow's; and a campus without service tomorrow (Hisar at the
  // weekend) has no menu to wait for.
  if (!tomorrow || menus?.notYet || Object.keys(windowsOn(addDays(now.date, 1))).length === 0) return undefined
  return tomorrow.notYet ? t.notPublishedTomorrow : t.noMenuTomorrow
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
    <section className={css({ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3", _largeText: { gridTemplateColumns: "1fr" } })}>
      {events.map((e) => (
        <a
          key={e.url ?? e.title + e.start} // what academic.ics's UID is made of: two entries can share a title and start
          href={e.url}
          target="_blank"
          rel="noreferrer"
          className={css({ bg: "surface", rounded: "lg", boxShadow: "card", p: "4", display: "flex", flexDirection: "column", gap: "1" })}
        >
          <span className={css({ textStyle: "stat-sm", color: "accent", fontVariantNumeric: "tabular-nums" })}>{t.dayLeft(daysBetween(today, e.start))}</span>
          <span className={css({ textStyle: "label-sm", color: "muted" })}>{e.title}</span>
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
              className={css({ display: "flex", alignItems: "center", gap: "3", width: "100%", minHeight: "44px", textAlign: "start", textStyle: "body-md", _largeText: { flexWrap: "wrap", rowGap: "0", py: "2" } })}
            >
              <span className={css({ color: "muted", fontVariantNumeric: "tabular-nums", minWidth: "2.75rem" })}>{f.time}</span>
              <span className={css({ flex: "1", minWidth: "0", _largeText: { flexBasis: "100%", order: "1" } })}>{f.title}</span>
              <ChevronRight size={16} aria-hidden className={css({ color: "faint", flexShrink: "0", _largeText: { ml: "auto" } })} />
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
