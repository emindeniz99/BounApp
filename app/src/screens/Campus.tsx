// Kampüs: the academic calendar with countdowns, the SineBU program by day,
// the next university events,
// the cafeteria hours of the student's campus with the meal prices,
// the next shuttles on their route, the next planned İETT 59RK and 59HS
// buses, and the university's sites. ?view=sinebu shows SineBU's archive instead,
// ?view=sinebu-history its history in numbers and posters.
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { CalendarX, ChartColumn, ChevronRight, ExternalLink, History } from "lucide-react"
import { Suspense, lazy, use, useEffect, useRef, useState } from "react"
import { Link, useNavigationType, useSearchParams } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type AcademicEvent, type RamadanAnnouncement, academicYear, academicYears, announcements, cinema, prices, ramadan } from "../lib/api"
import { type ScreeningDay, academicYearOf, nextMonth, screeningDays, splitCalendar } from "../lib/campus"
import { type Clock, addDays, dateRange, dayMonthYear, daysBetween, longDate, monthYear, shortMonthYear, weekdayOf } from "../lib/dates"
import { FEEDS, academicEvent, academicUid } from "../lib/calendar"
import { HOURS_SOURCE, MEALS, type Slot, campus, serving } from "../lib/hours"
import { usePrefs } from "../lib/prefs"
import { type CurrentPrices, type PricePoint, currentPrices, lira, mainMealHistory, studentHistory, studentTiles } from "../lib/prices"
import { hoursOn, inForce, nearAnnouncement, ramadanDay, ramadanNear } from "../lib/ramadan"
import { useNow } from "../lib/useNow"
import { AddEventMenu, SubscribeMenu } from "../ui/CalendarMenu"
import { EventsSection } from "../ui/Events"
import { Fold } from "../ui/Fold"
import { IettSection } from "../ui/Iett"
import { Links } from "../ui/Links"
import { Load, Skeleton, hint } from "../ui/Load"
import { card } from "../ui/Meal"
import { type Menus, menusOf, notServed } from "../ui/menus"
import { ShuttleSection } from "../ui/Shuttle"
import { tapTarget } from "../ui/target"

// The sheet (and Base UI's drawer) is not needed for the first paint.
const FilmSheet = lazy(() => import("../ui/FilmSheet").then((m) => ({ default: m.FilmSheet })))
// The archive reads all.json (150 KB compressed), so it loads only when opened.
const SinebuArchive = lazy(() => import("../ui/SinebuArchive").then((m) => ({ default: m.SinebuArchive })))
const SinebuHistory = lazy(() => import("../ui/SinebuHistory").then((m) => ({ default: m.SinebuHistory })))

/** Upcoming dates shown before "show all". */
const FIRST = 6

const stack = css({ display: "flex", flexDirection: "column", gap: "6", pb: "6" })
const section = css({ display: "flex", flexDirection: "column", gap: "3" })
const h2 = css({ textStyle: "title-md" })
const row = css({ mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })
const caption = css({ textStyle: "caption", color: "muted" })
const badge = css({ textStyle: "badge", bg: "accent-soft", color: "accent", rounded: "sm", px: "1.5", py: "0.5", whiteSpace: "nowrap" })
const pill = css({ display: "flex", alignItems: "center", gap: "2", minHeight: "44px", px: "4", rounded: "full", bg: "surface-2", textStyle: "label-md", fontWeight: "600", color: "fg", "& > svg": { color: "muted" } })
const filmRow = css({ display: "flex", alignItems: "center", gap: "3", width: "100%", minHeight: "44px", textAlign: "start", textStyle: "body-md", _largeText: { flexWrap: "wrap", rowGap: "0", py: "2" } })

export function Campus() {
  const t = useStrings()
  const { date: today } = useNow()
  const [params] = useSearchParams()
  const view = params.get("view")
  // Back from the archive or the history, the focus goes to the link that opened it, not to the top of
  // the page. Only for a step back (POP): the Kampüs tab keeps its own, and no link opened a shared one.
  const step = useNavigationType()
  const links = useRef<Record<string, HTMLAnchorElement | null>>({})
  const left = useRef(view)
  useEffect(() => {
    if (!view && left.current && step === "POP") {
      const link = links.current[left.current]
      left.current = view
      if (!link) return
      const back = () => {
        link.focus()
        // Safari scrolls to the focus a frame later, and its own way back can undo that: then the page stood at its top
        requestAnimationFrame(() => link.scrollIntoView({ block: "nearest" }))
      }
      if (link.offsetParent) return back()
      // after a reload of SineBU's page the link waits for the files above it (ui/Load.tsx, Hold)
      const shown = new ResizeObserver(() => {
        if (!link.offsetParent) return
        shown.disconnect()
        back()
      })
      shown.observe(link)
      return () => shown.disconnect()
    }
    left.current = view
  }, [view, step])
  if (view === "sinebu" || view === "sinebu-history") {
    return <Suspense fallback={<Skeleton height="640px" />}>{view === "sinebu" ? <SinebuArchive /> : <SinebuHistory />}</Suspense>
  }
  return (
    <div className={stack}>
      <h1 className={css({ textStyle: "headline-md" })}>{t.tabs.campus}</h1>

      <section className={section}>
        <div className={css({ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "3", _largeText: { flexWrap: "wrap", rowGap: "0" } })}>
          <h2 className={h2}>{t.academicTitle}</h2>
          <SubscribeMenu feed={FEEDS.academic} label={`${t.academicTitle}: ${t.addToCalendar}`} heading={t.calSubscribeAcademic} />
        </div>
        {/* about six dates, the "show all" button and the note; a shorter
            skeleton made SineBU's heading jump down when the dates came */}
        <Load hold skeleton={<Skeleton height="800px" />}>
          <Academic today={today} />
        </Load>
      </section>

      <section className={section}>
        <div className={css({ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "3", _largeText: { flexWrap: "wrap", rowGap: "0" } })}>
          <h2 className={h2}>SineBU</h2>
          <SubscribeMenu feed={FEEDS.sinebu} label={`SineBU: ${t.addToCalendar}`} heading={t.calSubscribe} />
        </div>
        <Load hold skeleton={<Skeleton height="320px" />}>
          <Cinema today={today} />
        </Load>
        <Link ref={(el) => void (links.current.sinebu = el)} to="?view=sinebu" state={{ fromCampus: true }} className={pill}>
          <History size={17} aria-hidden />
          <span className={css({ flex: "1" })}>{t.sinebuArchive}</span>
          <ChevronRight size={18} aria-hidden />
        </Link>
        <Link ref={(el) => void (links.current["sinebu-history"] = el)} to="?view=sinebu-history" state={{ from: "campus" }} className={pill}>
          <ChartColumn size={17} aria-hidden />
          <span className={css({ flex: "1" })}>{t.sinebuHistory}</span>
          <ChevronRight size={18} aria-hidden />
        </Link>
      </section>

      <Load hold skeleton={null}>
        <EventsSection />
      </Load>

      <Hours />

      <Load hold skeleton={null}>
        <Prices />
      </Load>

      <Load hold skeleton={null}>
        <ShuttleSection />
      </Load>

      <Load hold skeleton={null}>
        <IettSection />
      </Load>

      <section className={section}>
        <h2 className={h2}>{t.linksTitle}</h2>
        <Links
          items={[
            { href: "https://bucampus.bogazici.edu.tr/", title: t.links.bucampus, detail: `${t.links.bucampusDetail} · bucampus.bogazici.edu.tr` },
            { href: "https://moodle.bogazici.edu.tr/login/login.php", title: t.links.moodle, detail: "moodle.bogazici.edu.tr" },
            { href: "https://registration.bogazici.edu.tr/", title: t.links.registration, detail: "registration.bogazici.edu.tr" },
            { href: "https://yemekhane.bogazici.edu.tr/", title: t.links.cafeteria, detail: "yemekhane.bogazici.edu.tr" },
            { href: "https://yemekhane.bogazici.edu.tr/tr/calendar", title: t.links.cafeteriaCalendar, detail: "yemekhane.bogazici.edu.tr/tr/calendar" },
            { href: "https://yemekhane.bogazici.edu.tr/tr/pages/isteksikayet-bildirim-formu/11149", title: t.links.cafeteriaFeedback, detail: "yemekhane.bogazici.edu.tr" },
            { href: "https://sinebu.bogazici.edu.tr/", title: t.links.sinebu, detail: "sinebu.bogazici.edu.tr" },
            { href: "https://akademiktakvim.bogazici.edu.tr/", title: t.links.academic, detail: "akademiktakvim.bogazici.edu.tr" },
            { href: "https://mekik.bogazici.edu.tr/", title: t.links.shuttle, detail: "mekik.bogazici.edu.tr" },
            { href: "https://harita.bogazici.edu.tr/", title: t.links.map, detail: "harita.bogazici.edu.tr" },
            { href: "https://burehber.bogazici.edu.tr/", title: t.links.directory, detail: `${t.links.directoryDetail} · burehber.bogazici.edu.tr` },
            { href: "https://iett.istanbul/RouteDetail?hkod=59RK", title: t.links.bus("59RK"), detail: `${t.links.bus59RK} · iett.istanbul` },
            { href: "https://iett.istanbul/RouteDetail?hkod=59HS", title: t.links.bus("59HS"), detail: `${t.links.bus59HS} · iett.istanbul` },
            { href: "https://www.facebook.com/groups/bogazicibuddy/", title: t.links.buddy, detail: `${t.links.buddyDetail} · facebook.com/groups/bogazicibuddy` },
            { href: "https://bogazici.edu.tr/", title: t.links.university, detail: "bogazici.edu.tr" },
          ]}
        />
      </section>
    </div>
  )
}

function Academic({ today }: { today: string }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const [expanded, setExpanded] = useState(false)
  // academic.json holds every year since 2014; the deploy splits it into one
  // file per academic year. This year's file starts loading beside the index,
  // next year's loads once the index says the calendar lists it, and an
  // earlier year's only when its fold opens.
  const year = academicYearOf(today)
  const thisYear = academicYear(year)
  const years = use(academicYears())?.years ?? []
  const nextYear = years.some((y) => y.year === `${year + 1}-${year + 2}`) ? use(academicYear(year + 1)) : null
  const { ongoing, upcoming, past } = splitCalendar([...(use(thisYear)?.events ?? []), ...(nextYear?.events ?? [])], today)
  const shown = expanded ? upcoming : upcoming.slice(0, FIRST)
  // Every earlier year is over: its count in the index is all past dates.
  const earlier = years.map((y) => ({ year: Number(y.year.slice(0, 4)), count: y.events })).filter((y) => y.year < year).reverse()
  const pastCount = past.length + earlier.reduce((n, y) => n + y.count, 0)

  return (
    <>
      {ongoing.length + upcoming.length === 0 ? (
        <p className={hint}>{t.noDates}</p>
      ) : (
        <ol className={card}>
          {ongoing.map((e) => (
            <EventRow key={academicUid(e)} event={e} lead={<span className={badge}>{t.ongoing}</span>} detail={`${dateRange(e.start, e.end, lang)} · ${t.endsIn(daysBetween(today, e.end))}`} />
          ))}
          {shown.map((e) => (
            <EventRow key={academicUid(e)} event={e} lead={<Countdown days={daysBetween(today, e.start)} />} detail={[dateRange(e.start, e.end, lang), e.category].filter(Boolean).join(" · ")} add />
          ))}
        </ol>
      )}
      {upcoming.length > FIRST && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className={css({ minHeight: "44px", rounded: "full", bg: "surface-2", textStyle: "label-md", fontWeight: "600", color: "accent" })}
        >
          {expanded ? t.showFewer : t.showAll(upcoming.length)}
        </button>
      )}
      {pastCount > 0 && (
        // One fold per academic year, the latest open, each date with its year.
        <Fold label={t.pastDates(pastCount)}>
          <div className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
            {past.length > 0 && (
              <Fold label={t.academicYear(year, past.length)} defaultOpen>
                <PastDates events={past} />
              </Fold>
            )}
            {earlier.map((y, i) => (
              <Fold key={y.year} label={t.academicYear(y.year, y.count)} defaultOpen={past.length === 0 && i === 0}>
                <Load skeleton={<Skeleton height="480px" />}>
                  <PastYear year={y.year} today={today} />
                </Load>
              </Fold>
            ))}
          </div>
        </Fold>
      )}
      <p className={caption}>{t.calendarNote}</p>
    </>
  )
}

function PastDates({ events }: { events: AcademicEvent[] }) {
  const { lang } = usePrefs()
  return (
    <ol className={card}>
      {events.map((e) => (
        <EventRow key={academicUid(e)} event={e} detail={dateRange(e.start, e.end, lang, true)} />
      ))}
    </ol>
  )
}

/** An earlier academic year's dates, loaded when its fold opens. */
function PastYear({ year, today }: { year: number; today: string }) {
  return <PastDates events={splitCalendar(use(academicYear(year))?.events ?? [], today).past} />
}

function Countdown({ days }: { days: number }) {
  const t = useStrings()
  if (days < 2) return <span className={css({ textStyle: "label-md", fontWeight: "800", color: "accent" })}>{days === 0 ? t.today : t.tomorrow}</span>
  return (
    <span className={css({ display: "flex", flexDirection: "column", alignItems: "center", color: "accent", _largeText: { flexDirection: "row", alignItems: "baseline", gap: "2" } })}>
      <span className={css({ textStyle: "stat-sm", fontVariantNumeric: "tabular-nums" })}>{days}</span>
      <span className={css({ textStyle: "caption" })}>{t.days}</span>
    </span>
  )
}

/**
 * add: a date still to come, which can be added to a calendar (as a SineBU screening until it starts).
 * A date the university removed (gone_since) is struck through, says so, and offers no countdown or add.
 */
function EventRow({ event, lead, detail, add = false }: { event: AcademicEvent; lead?: React.ReactNode; detail: string; add?: boolean }) {
  const t = useStrings()
  const gone = event.gone_since !== undefined
  const body = (
    <>
      {lead && (
        <span className={css({ width: "4.25rem", flexShrink: "0", display: "grid", placeItems: "center", textAlign: "center", _largeText: { width: "auto", justifyItems: "start" } })}>
          {gone ? <CalendarX size={22} aria-hidden className={css({ color: "muted" })} /> : lead}
        </span>
      )}
      <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
        <span className={css({ textStyle: "body-md", fontWeight: "600", lineHeight: "1.35", ...(gone && { textDecoration: "line-through", color: "muted" }) })}>{event.title}</span>
        <span className={css({ textStyle: "label-sm", color: "muted" })}>{gone ? `${t.removedDate} · ${detail}` : detail}</span>
      </span>
    </>
  )
  const layout = css({ flex: "1", minWidth: "0", display: "flex", alignItems: "center", gap: "3", minHeight: "54px", py: "3", _largeText: { flexDirection: "column", alignItems: "stretch", gap: "1" } })
  return (
    <li className={`${row} ${css({ display: "flex", alignItems: "center", gap: "1" })}`}>
      {event.url ? (
        <a href={event.url} target="_blank" rel="noreferrer" className={layout}>
          {body}
        </a>
      ) : (
        <div className={layout}>{body}</div>
      )}
      {add && !gone && <AddEventMenu event={academicEvent(event)} label={`${event.title}: ${t.addToCalendar}`} heading={t.calThisDate} />}
    </li>
  )
}

function Cinema({ today }: { today: string }) {
  const t = useStrings()
  const month = today.slice(0, 7)
  // Both files start downloading before either is awaited; next month's is often not out yet (404, null).
  const files = [cinema(month), cinema(nextMonth(month))] as const
  const thisMonth = use(files[0])
  const following = use(files[1])
  const all = [...(thisMonth?.screenings ?? []), ...(following?.screenings ?? [])]
  const days = screeningDays(all)
  const coming = days.filter((d) => d.date >= today)
  const earlier = days.filter((d) => d.date < today)
  const [open, setOpen] = useState<string | null>(null)

  return (
    <>
      {coming.length === 0 ? <p className={hint}>{t.noScreenings}</p> : <Program days={coming} today={today} onOpen={setOpen} />}
      {earlier.length > 0 && (
        <Fold label={t.earlierThisMonth(earlier.length)}>
          <Program days={earlier} today={today} onOpen={setOpen} />
        </Fold>
      )}
      <Suspense fallback={null}>
        <FilmSheet title={open} screenings={all} today={today} onClose={() => setOpen(null)} />
      </Suspense>
    </>
  )
}

function Program({ days, today, onOpen }: { days: ScreeningDay[]; today: string; onOpen: (title: string) => void }) {
  const t = useStrings()
  const { lang } = usePrefs()
  return (
    <ol className={card}>
      {days.map((d) => {
        const isToday = d.date === today
        return (
          <li key={d.date} className={row}>
            <h3 className={css({ display: "flex", alignItems: "center", gap: "2", pt: "3", pb: "1", textStyle: "label-md", fontWeight: "700", color: isToday ? "accent" : "fg" })}>
              {longDate(d.date, lang)}
              {isToday && <span className={badge}>{t.today}</span>}
            </h3>
            <ul className={css({ display: "flex", flexDirection: "column", pb: "2" })}>
              {d.screenings.map((s) => (
                <li key={(s.time ?? "") + s.title}>
                  {/* Opens the film sheet; a 44px row, as every tap target. */}
                  <button type="button" aria-haspopup="dialog" onClick={() => onOpen(s.title)} className={filmRow}>
                    <span className={css({ color: "muted", fontVariantNumeric: "tabular-nums", minWidth: "2.75rem" })}>{s.time ?? ""}</span>
                    <span className={css({ flex: "1", minWidth: "0", _largeText: { flexBasis: "100%", order: "1" } })}>
                      {s.title}
                      {s.minutes ? <span className={css({ color: "muted" })}> · {t.minutes(s.minutes)}</span> : null}
                    </span>
                    <ChevronRight size={16} aria-hidden className={css({ color: "faint", flexShrink: "0", _largeText: { ml: "auto" } })} />
                  </button>
                </li>
              ))}
            </ul>
          </li>
        )
      })}
    </ol>
  )
}

/** The cafeteria hours of the student's campus. On a day of Ramadan, and the evening before the
 * first fast, the announced windows where the data job read them (lib/ramadan.ts, as on Bugün). */
export function Hours() {
  const t = useStrings()
  const { campus: id, lang } = usePrefs()
  const now = useNow()
  return (
    <section className={section}>
      <h2 className={h2}>
        {t.hoursTitle} · {campus(id).name[lang]}
      </h2>
      {ramadanNear(now.date) ? (
        // the status line, the five-row table and both sources, measured at 390px wide
        <Load hold skeleton={<Skeleton height="330px" />}>
          <RamadanHoursTable now={now} />
        </Load>
      ) : (
        <HoursTable now={now} />
      )}
    </section>
  )
}

function RamadanHoursTable({ now }: { now: Clock }) {
  const doc = use(ramadan())
  const announcement = nearAnnouncement(doc, now.date)
  return <HoursTable now={now} announcement={announcement} unannounced={!!doc && !announcement} />
}

function HoursTable({ now, announcement: a, unannounced = false }: { now: Clock; announcement?: RamadanAnnouncement; unannounced?: boolean }) {
  const t = useStrings()
  const { campus: id, lang } = usePrefs()
  const c = campus(id)
  const today = hoursOn(id, now.date, a)
  const state = serving(today, now.minute)
  // On the evening before the first fast, once the day's service is over, the table turns to
  // tomorrow's hours, as Bugün's meal list does, so tonight's sahur shows before it opens.
  const date = a && !inForce(a, now.date) && state.state === "over" ? addDays(now.date, 1) : now.date
  const weekend = [0, 6].includes(weekdayOf(date))
  const columns = [
    { key: "weekday", label: t.weekdays, day: ramadanDay(c.weekday, a, id, date) ?? c.weekday, current: !weekend },
    { key: "weekend", label: t.weekend, day: ramadanDay(c.weekend, a, id, date) ?? c.weekend, current: weekend },
  ] as const
  // A day with a sahur window has the Ramadan hours: its dinner is the evening (iftar) window.
  const ramadanHours = columns.some((col) => col.day.sahur)
  const slots: readonly Slot[] = ramadanHours ? ["sahur", ...MEALS] : MEALS
  const name = (m: Slot, sahur: boolean) => (m === "dinner" && sahur ? t.ramadan.iftar : t.meals[m])
  // As on Bugün: a day or a meal without a menu is not said to be served.
  const status = (menus: Menus | undefined) => {
    const meal = state.state === "over" ? "" : name(state.meal, !!today.sahur)
    const none = notServed(t, today, state, menus, meal)
    if (none || state.state === "over") return none
    return state.state === "open" ? `${t.now}: ${meal}, ${t.closesAt(state.window[1])}` : `${t.next}: ${meal}, ${t.startsAt(state.window[0])}`
  }
  const cell = css({ py: "3", px: "3", textAlign: "start", fontVariantNumeric: "tabular-nums", "&[data-current]": { bg: "accent-soft", color: "accent", fontWeight: "700" } })
  const source = css({ overflowWrap: "anywhere", textStyle: "caption", color: "muted", textDecoration: "underline", textUnderlineOffset: "2px" })
  // The announcement is the source of the windows it changed; one the job could not read is its link and a note.
  const announced = inForce(a, date) && (ramadanHours || !a.hours) ? a : undefined

  return (
    <>
      <p className={css({ textStyle: "body-md", fontWeight: "600" })}>
        <Suspense fallback={status(undefined)}>
          <Status date={now.date} text={status} />
        </Suspense>
      </p>
      <table className={`${card} ${css({ width: "100%", borderCollapse: "separate", borderSpacing: "0", overflow: "hidden", textStyle: "label-md", _largeText: { display: "block", "& > thead, & > tbody": { display: "block" }, "& tr": { display: "grid", gridTemplateColumns: "1fr 1fr" } } })}`}>
        <thead>
          <tr className={css({ "& > th": { textStyle: "caption", color: "muted", borderBottom: "1px solid token(colors.line)" } })}>
            <th scope="col" className={`${cell} ${css({ _largeText: { display: "none" } })}`}>{t.meal}</th>
            {columns.map((col) => (
              <th key={col.key} scope="col" className={cell} data-current={col.current ? "" : undefined}>
                {col.label}
                {col.current && <span className={css({ display: "block", textStyle: "badge" })}>{date === now.date ? t.today : t.tomorrow}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {slots.map((m) => (
            <tr key={m}>
              <th scope="row" className={`${cell} ${css({ _largeText: { gridColumn: "1 / -1", pb: "0" } })}`}>{name(m, ramadanHours)}</th>
              {columns.map((col) => {
                const w = col.day[m]
                return (
                  <td key={col.key} className={cell} data-current={col.current ? "" : undefined}>
                    {w ? t.window(w) : <span className={css({ color: "muted", fontWeight: "500" })}>{t.noServiceShort}</span>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {unannounced && <p className={caption}>{t.ramadan.unannounced}</p>}
      {announced && !announced.hours && <p className={caption}>{t.ramadan.unread}</p>}
      {announced && (
        <a href={announced.url} target="_blank" rel="noreferrer" className={`${source} ${tapTarget}`}>
          {`${t.ramadan.title}: ${t.ramadan.source(dayMonthYear(announced.date, lang))}`}
        </a>
      )}
      <a href={HOURS_SOURCE.url} target="_blank" rel="noreferrer" className={`${source} ${tapTarget}`}>
        {t.hoursSource(dayMonthYear(HOURS_SOURCE.checked, lang))}
      </a>
    </>
  )
}

/** The status line once the day's menus are known. */
function Status({ date, text }: { date: string; text: (menus: Menus | undefined) => string | undefined }) {
  return text(menusOf(date, date))
}

/** The current prices of each audience as numbers (lib/prices.ts): the newest
 * price announcement's, where the data job could read them, or the newer table
 * on the cafeteria's home page; else the announcement's link. Students get
 * one tile for lunch and dinner while the two cost the same. Then how the
 * student prices changed, breakfast or lunch and dinner. */
export function Prices() {
  const t = useStrings()
  const { lang } = usePrefs()
  const files = [announcements(), prices()] as const
  const listed = use(files[0])
  const read = use(files[1])
  const current = currentPrices(read, listed)
  if (current.length === 0) return null
  const shown = (c: CurrentPrices) => c.site?.table.prices ?? c.update?.prices
  const student = current.find((c) => c.audience === "student" && shown(c))
  const staff = current.find((c) => c.audience === "staff" && shown(c))
  const links = current.flatMap((c) => (c.announcement && !shown(c) ? [{ audience: c.audience, announcement: c.announcement }] : []))
  const series = { main: mainMealHistory(read), breakfast: studentHistory(read, "breakfast") }
  const studentPrices = student && shown(student)
  const tiles = studentPrices ? studentTiles(studentPrices) : []
  const staffPrices = staff && shown(staff)
  return (
    <section className={section}>
      <h2 className={h2}>{t.pricesTitle}</h2>
      {student && studentPrices && (
        <div className={`${card} ${css({ display: "flex", flexDirection: "column", gap: "3", p: "4" })}`}>
          <h3 className={css({ textStyle: "label-md", fontWeight: "700" })}>{t.priceAudiences.student}</h3>
          <dl className={css({ display: "grid", gap: "2", gridTemplateColumns: "repeat(var(--tiles), 1fr)", _largeText: { gridTemplateColumns: "1fr" } })} style={{ "--tiles": tiles.length } as React.CSSProperties}>
            {tiles.map((p) => (
              <div key={p.meal} className={css({ display: "flex", flexDirection: "column", gap: "0.5", bg: "surface-2", rounded: "lg", px: "3", py: "2" })}>
                <dt className={css({ textStyle: "caption", color: "muted" })}>{p.meal === "lunchDinner" ? t.lunchAndDinner : t.meals[p.meal]}</dt>
                <dd className={css({ textStyle: "stat-sm" })}>{lira(p.amount, lang)}</dd>
              </div>
            ))}
          </dl>
          <PriceSource current={student} />
        </div>
      )}
      {(series.main.length > 1 || series.breakfast.length > 1) && <PriceHistory series={series} />}
      {staff && staffPrices && (
        <Fold label={t.priceAudiences.staff}>
          <div className={`${card} ${css({ display: "flex", flexDirection: "column", gap: "2", px: "4", pt: "1", pb: "3" })}`}>
            <ul>
              {staffPrices.map((p) => (
                <li key={p.group} className={css({ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "3", py: "2", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
                  <span className={css({ textStyle: "body-md" })}>{p.group}</span>
                  <span className={css({ textStyle: "label-md", fontWeight: "700", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" })}>{lira(p.amount, lang)}</span>
                </li>
              ))}
            </ul>
            <p className={caption}>{staff.site ? t.pricesStaffNoteSite : t.pricesStaffNote}</p>
            <PriceSource current={staff} />
          </div>
        </Fold>
      )}
      {links.length > 0 && (
        <Links
          items={links.map(({ audience, announcement: a }) => ({
            href: a.url,
            title: t.priceAudiences[audience],
            detail: t.priceAnnouncement(dayMonthYear(a.date, lang)),
          }))}
        />
      )}
      <p className={caption}>{t.pricesNote}</p>
    </section>
  )
}

/** "1 Temmuz 2026 itibarıyla · 30 Haziran 2026 tarihli duyuru", linking the announcement; for the
 * home page's table "15 Ekim 2026 itibarıyla · yemekhane sitesi" when a university page states the
 * date, else "Yemekhane sitesinde, 9 Aralık 2026 tarihinden beri", linking the page. */
function PriceSource({ current }: { current: CurrentPrices }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const { announcement: a, update, site } = current
  const href = site?.url ?? a?.url
  if (!href) return null
  const stated = site?.table.stated
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`${css({ display: "inline-flex", alignItems: "center", gap: "1.5", alignSelf: "flex-start", textStyle: "label-sm", color: "muted", textDecoration: "underline", textUnderlineOffset: "2px", "& > svg": { flexShrink: "0" } })} ${tapTarget}`}
    >
      {site
        ? stated
          ? `${t.pricesFrom(dayMonthYear(stated.from, lang))} · ${t.priceSite}`
          : t.priceSiteSince(dayMonthYear(site.table.first_seen, lang))
        : a && (
            <>
              {update?.from && `${t.pricesFrom(dayMonthYear(update.from, lang))} · `}
              {t.priceAnnouncement(dayMonthYear(a.date, lang))}
            </>
          )}
      <ExternalLink size={14} aria-hidden />
    </a>
  )
}

/** More rows than this fold the ones from before the announcements behind "Daha eski". */
const HISTORY_OPEN = 8

/** "2017-2018" -> "2017–18". */
const schoolYear = (period: string) => `${period.slice(0, 4)}–${period.slice(7)}`

type Series = "main" | "breakfast"

/** Student prices over time, one series at a time behind a two-way toggle: "Öğle ve akşam" (the
 * default; lunch's amounts, as every source gives dinner the same) or "Kahvaltı". Both series are in
 * the page and the toggle hides one, so each keeps its own fold. Both share one linear scale from
 * zero, so switching does not stretch breakfast's 70 ₺ to the length of lunch's 85 ₺. */
function PriceHistory({ series }: { series: Record<Series, PricePoint[]> }) {
  const t = useStrings()
  const [shown, setShown] = useState<Series>("main")
  const both = series.main.length > 1 && series.breakfast.length > 1
  const active = both ? shown : series.main.length > 1 ? "main" : "breakfast"
  const max = Math.max(...series.main.map((p) => p.amount), ...series.breakfast.map((p) => p.amount))
  return (
    <figure className={`${card} ${css({ display: "flex", flexDirection: "column", gap: "2", px: "4", py: "3" })}`}>
      <figcaption className={css({ textStyle: "label-md", fontWeight: "700" })}>{t.priceHistoryTitle}</figcaption>
      {both && (
        <ToggleGroup aria-label={t.priceSeriesLabel} value={[active]} onValueChange={(v) => v[0] && setShown(v[0] as Series)} className={css({ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1", p: "1", bg: "surface-2", rounded: "full" })}>
          {(["breakfast", "main"] as const).map((v) => (
            <Toggle
              key={v}
              value={v}
              className={`${css({ minHeight: "32px", rounded: "full", textStyle: "label-md", fontWeight: "600", color: "muted", _pressed: { bg: "surface", color: "fg", boxShadow: "card" } })} ${tapTarget}`}
            >
              {v === "main" ? t.lunchAndDinner : t.meals.breakfast}
            </Toggle>
          ))}
        </ToggleGroup>
      )}
      {(["main", "breakfast"] as const).map((s) => (
        <div key={s} hidden={s !== active} data-series={s} className={css({ display: "flex", flexDirection: "column", gap: "1" })}>
          {series[s].length > 1 && <PriceRows points={series[s]} max={max} />}
        </div>
      ))}
    </figure>
  )
}

/** One bar per price, oldest first, every value printed at its bar's end, so
 * no value hides behind a hover; each row opens the announcement it came from,
 * or, naming its source kind after the price, the news article, report, guide
 * or blog for a row from before the announcements, or the cafeteria's home page
 * for a row from its price table. A row whose source gives no date of the
 * change says so: "≈ Kas 2016" (known to apply then) or "2017–18" (a school
 * year). A row for one campus names it ("Kilyos"), and in the lunch and dinner
 * line a dinner price that differs from lunch's is printed on its row.
 *
 * The scale is linear from zero: lunch went from 1,50 ₺ to 85 ₺, and the bars
 * should show that as 57 times, which a log scale would hide. The smallest bar
 * keeps 2px so it stays visible, and every value is printed beside it. Past
 * HISTORY_OPEN rows, the rows from before the announcements fold away; the
 * fold keeps them in the page (hidden until found), so find-in-page reaches them. */
function PriceRows({ points, max }: { points: PricePoint[]; max: number }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const first = points[0]
  const since = !first ? "" : first.period ? schoolYear(first.period) : first.approximate ? first.from.slice(0, 4) : monthYear(first.from, lang)
  const announcedAt = points.findIndex((p) => !p.source)
  const announced = points[announcedAt]
  const earlier = first?.source !== undefined && first.source !== "site"
  const folded = points.length > HISTORY_OPEN && announcedAt > 0 ? points.slice(0, announcedAt) : []
  const row = (p: PricePoint) => {
    const when = p.period ? schoolYear(p.period) : p.approximate ? `≈ ${shortMonthYear(p.from, lang)}` : shortMonthYear(p.from, lang)
    const spoken = p.period ? t.priceRowYear(schoolYear(p.period)) : p.approximate ? t.priceRowBy(monthYear(p.from, lang)) : monthYear(p.from, lang)
    const dinnerText = p.dinner !== undefined ? t.priceRowDinner(lira(p.dinner, lang)) : p.only ? t.priceRowDinnerOnly : undefined
    const notes = [p.approximate && t.priceApprox, p.campus && t.priceRowCampus(p.campus), p.unnamedMeal && t.priceRowUnnamedMeal]
      .filter(Boolean)
      .join(", ")
    const marks = [p.source && t.priceSources[p.source], p.campus, dinnerText].filter(Boolean).join(" · ")
    return (
      <li key={`${p.from} ${p.source ?? ""} ${p.amount} ${p.only ?? ""}`}>
        <a
          href={p.url}
          target="_blank"
          rel="noreferrer"
          // the row's text first, so saying it finds the row (WCAG 2.5.3), then the date in full
          aria-label={`${when} ${lira(p.amount, lang)}${marks ? ` ${marks}` : ""}, ${spoken}${notes ? ` (${notes})` : ""}`}
          className={css({ display: "flex", alignItems: "center", gap: "3", minHeight: "44px", mx: "-2", px: "2", rounded: "md", _hover: { bg: "surface-2" }, _focusVisible: { bg: "surface-2" }, _largeText: { flexDirection: "column", alignItems: "stretch", gap: "0", py: "2" } })}
        >
          <span className={css({ width: "4.75rem", flexShrink: "0", textStyle: "label-sm", color: "muted", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" })}>{when}</span>{" "}
          <span className={css({ flex: "1", minWidth: "0", display: "flex", alignItems: "center", gap: "2", _largeText: { flexWrap: "wrap", rowGap: "0" } })}>
            <span className={css({ height: "12px", bg: "chart", borderRadius: "0 3px 3px 0" })} style={{ width: `max(2px, calc((100% - 3.5rem) * ${p.amount / max}))` }} />
            <span className={css({ textStyle: "label-md", fontWeight: "700", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" })}>{lira(p.amount, lang)}</span>{" "}
            {marks && <span className={css({ textStyle: "caption", color: "muted", whiteSpace: "nowrap" })}>{marks}</span>}
          </span>
        </a>
      </li>
    )
  }
  return (
    <>
      <p className={css({ textStyle: "caption", color: "muted", pb: "1" })}>
        {earlier && announced ? t.priceHistoryNoteEarlier(monthYear(announced.from, lang)) : t.priceHistoryNote(since)}
      </p>
      {folded.length > 0 && (
        <Fold label={t.priceHistoryOlder(folded.length, folded[0]?.from.slice(0, 4) ?? "", folded.at(-1)?.from.slice(0, 4) ?? "")} hiddenUntilFound>
          <ol>{folded.map(row)}</ol>
        </Fold>
      )}
      <ol>{points.slice(folded.length).map(row)}</ol>
    </>
  )
}
