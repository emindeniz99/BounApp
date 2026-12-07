// Bugün: what is served now on the student's campus, a new cafeteria
// announcement, then what comes next, the next shuttle on the student's
// route, the campus weather, the next two dates on the academic calendar
// and tonight's SineBU films.
import { ChevronRight, Clapperboard, ExternalLink, Megaphone } from "lucide-react"
import { Suspense, lazy, use, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { newAnnouncements } from "../lib/announcements"
import { academic, announcements, catalog, cinema, day, dishName, entryOf } from "../lib/api"
import { addDays, dayMonthYear, daysBetween, longDate, weekdayOf } from "../lib/dates"
import { MEALS, type Meal, type Serving, serving, windows } from "../lib/hours"
import { leading, mealView } from "../lib/meal"
import { usePrefs } from "../lib/prefs"
import { useNow } from "../lib/useNow"
import { Load, Skeleton } from "../ui/Load"
import { MealList } from "../ui/Meal"
import { NextShuttle } from "../ui/Shuttle"
import { Weather } from "../ui/Weather"

const FilmSheet = lazy(() => import("../ui/FilmSheet").then((m) => ({ default: m.FilmSheet })))

const overline = css({ textStyle: "overline", textTransform: "uppercase", color: "muted" })
const stack = css({ display: "flex", flexDirection: "column", gap: "4", pb: "6" })

export function Today() {
  const t = useStrings()
  const now = useNow()
  const { campus, lang } = usePrefs()
  const today = windows(campus, now.weekday)
  const state = serving(today, now.minute)

  // After the last meal the list turns to tomorrow's first one.
  const tomorrow = addDays(now.date, 1)
  const shown = state.state === "over"
    ? { date: tomorrow, meal: MEALS.find((m) => windows(campus, weekdayOf(tomorrow))[m]) }
    : { date: now.date, meal: state.meal }

  return (
    <div className={stack}>
      <Hero state={state} hasService={Object.keys(today).length > 0} />
      <Load skeleton={null}>
        <News today={now.date} />
      </Load>
      {shown.meal && (
        <Load skeleton={<Skeleton height="480px" />}>
          <MealList
            date={shown.date}
            meal={shown.meal}
            heading={`${shown.date === now.date ? (state.state === "open" ? t.now : t.next) : shown.date === tomorrow ? t.tomorrow : longDate(shown.date, lang)} · ${t.meals[shown.meal]}`}
            link
          />
        </Load>
      )}
      {state.state === "open" && <Later after={state.meal} date={now.date} campus={campus} weekday={now.weekday} />}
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

function Hero({ state, hasService }: { state: Serving; hasService: boolean }) {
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
      <h1 className={css({ textStyle: "headline-lg" })}>{t.meals[state.meal]}</h1>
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
          aria-label={t.meals[state.meal]}
          className={css({ height: "6px", rounded: "full", bg: "hero-track", mt: "3", overflow: "hidden" })}
        >
          <div className={css({ height: "100%", bg: "hero-fg", rounded: "full" })} style={{ width: `${state.progress * 100}%` }} />
        </div>
      )}
    </section>
  )
}

function Later({ after, date, campus, weekday }: { after: Meal; date: string; campus: string; weekday: number }) {
  const t = useStrings()
  const today = windows(campus, weekday)
  const meal = MEALS.slice(MEALS.indexOf(after) + 1).find((m) => today[m])
  const window = meal && today[meal]
  if (!meal || !window) return null
  return (
    <Load skeleton={<Skeleton height="72px" />}>
      <LaterCard date={date} meal={meal} label={`${t.next} · ${t.meals[meal]}`} window={t.window(window)} />
    </Load>
  )
}

function LaterCard({ date, meal, label, window }: { date: string; meal: Meal; label: string; window: string }) {
  const { lang, vegan } = usePrefs()
  const d = use(day(date))
  const cat = use(catalog()) ?? { dishes: {} }
  // the soup and main the list leads with: the vegan one for a student who eats vegan
  const names = d
    ? leading(mealView(d, meal), vegan)
        .filter((id) => d.dishes[id]?.category === "soup" || d.dishes[id]?.category === "main")
        .map((id) => dishName({ name: d.dishes[id]!.name, name_en: entryOf(cat, id)?.name_en }, lang))
    : []
  return (
    <section className={css({ bg: "surface", rounded: "xl", boxShadow: "card", p: "4", display: "flex", flexDirection: "column", gap: "1" })}>
      <div className={css({ display: "flex", justifyContent: "space-between" })}>
        <h2 className={overline}>{label}</h2>
        <span className={css({ textStyle: "label-sm", color: "muted", fontVariantNumeric: "tabular-nums" })}>{window}</span>
      </div>
      {names.length > 0 && <p className={css({ textStyle: "body-md", fontWeight: "600" })}>{names.join(" · ")}</p>}
    </section>
  )
}

function Countdowns({ today }: { today: string }) {
  const t = useStrings()
  const events = (use(academic())?.events ?? []).filter((e) => e.start >= today).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 2)
  if (events.length === 0) return null
  return (
    <section className={css({ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3" })}>
      {events.map((e) => (
        <a
          key={e.title + e.start}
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
