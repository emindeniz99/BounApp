// Menü: any day's full menu ("Gün gün"), and every dish since 2019
// ("Yemekler"): search, the most served, and this day in earlier years.
// The dish view reads all.json, so it downloads only when opened.
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { CalendarDays, ChevronRight, Heart, Search, Share } from "lucide-react"
import { Suspense, lazy, use, useDeferredValue, useEffect, useRef, useState } from "react"
import { useSearchParams } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type Category, all, catalog, day, dayDishes, dishName, entryOf } from "../lib/api"
import { addDays, dateFormat, dayMonthYear, daysBetween, longDate } from "../lib/dates"
import { MEALS } from "../lib/hours"
import { isFavorite } from "../lib/favorites"
import { usePrefs } from "../lib/prefs"
import { around, onThisDay, search, servedOn, top } from "../lib/stats"
import type { Story } from "../lib/story"
import { useNow } from "../lib/useNow"
import { Load, Skeleton, hint } from "../ui/Load"
import { card } from "../ui/Meal"
import { MealFold, Quiet } from "../ui/MealFold"
import { notYet } from "../ui/menus"
import { tapTarget } from "../ui/target"

// With its drawer, 30 kB that no list needs to show (as in ui/Meal.tsx).
const DishSheet = lazy(() => import("../ui/DishSheet").then((m) => ({ default: m.DishSheet })))

/** A day that exists: not month 13 (an "Invalid Date" screen), nor 30 February (Date makes it 2 March). */
function isDate(text: string): boolean {
  const d = new Date(`${text}T12:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(text)
}
/** Dishes a search shows before "Tümünü göster". */
const FIRST = 30
const CATEGORIES: readonly Category[] = ["main", "soup", "side", "extra"]

const chip = `${css({
  minHeight: "34px",
  px: "4",
  rounded: "full",
  bg: "surface-2",
  color: "fg",
  textStyle: "label-md",
  fontWeight: "500",
  whiteSpace: "nowrap",
  flexShrink: "0",
  _pressed: { bg: "accent", color: "on-accent", fontWeight: "700" },
})} ${tapTarget}`
// the padding keeps the chips' tap targets (ui/target.ts) inside the scrolling row
const chipRow = css({ display: "flex", gap: "2", overflowX: "auto", scrollbarWidth: "none", py: "5px", my: "-5px" })
const stack = css({ display: "flex", flexDirection: "column", gap: "4", pb: "6" })

export function Menu() {
  const t = useStrings()
  const [params, setParams] = useSearchParams()
  const view = params.get("view") === "dishes" ? "dishes" : "day"
  const setView = (v: string) =>
    setParams((p) => {
      if (v === "dishes") p.set("view", "dishes")
      else p.delete("view")
      return p
    }, { replace: true })

  return (
    <div className={stack}>
      <h1 className={css({ textStyle: "headline-md" })}>{t.tabs.menu}</h1>
      <ToggleGroup aria-label={t.viewLabel} value={[view]} onValueChange={(v) => v[0] && setView(v[0])} className={css({ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1", p: "1", bg: "surface-2", rounded: "full" })}>
        {(["day", "dishes"] as const).map((v) => (
          <Toggle
            key={v}
            value={v}
            className={`${css({ minHeight: "36px", rounded: "full", textStyle: "label-md", fontWeight: "600", color: "muted", _pressed: { bg: "surface", color: "fg", boxShadow: "card" } })} ${tapTarget}`}
          >
            {v === "day" ? t.byDay : t.dishesView}
          </Toggle>
        ))}
      </ToggleGroup>
      {view === "day" ? <DayView /> : <DishesView />}
    </div>
  )
}

function DayView() {
  const t = useStrings()
  const { lang, vegan, favorites } = usePrefs()
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const asked = params.get("date") ?? ""
  const date = isDate(asked) ? asked : now.date
  const pick = (d: string) =>
    setParams((p) => {
      p.set("date", d)
      return p
    }, { replace: true })

  // The strip shows the days around today, or around a date picked outside them.
  const near = date >= addDays(now.date, -3) && date <= addDays(now.date, 10)
  const days = Array.from({ length: 14 }, (_, i) => addDays(near ? now.date : date, i - 3))
  const shortWeekday = (d: string) => dateFormat(lang, { weekday: "short" }).format(new Date(`${d}T12:00:00Z`))
  const title = date.slice(0, 4) === now.date.slice(0, 4) ? longDate(date, lang) : dayMonthYear(date, lang)
  const strip = useRef<HTMLDivElement>(null)
  // Centre the picked day by scrolling the strip alone: scrollIntoView also
  // scrolls the page, and iOS Safari then shifted the whole page sideways.
  useEffect(() => {
    const row = strip.current
    const day = row?.querySelector<HTMLElement>("[data-pressed]")
    if (!row || !day) return
    const [r, d] = [row.getBoundingClientRect(), day.getBoundingClientRect()]
    row.scrollLeft += d.left - r.left - (r.width - d.width) / 2
  }, [date])

  return (
    <>
      <div className={css({ display: "flex", gap: "2", alignItems: "center" })}>
        <ToggleGroup ref={strip} aria-label={t.pickDate} value={[date]} onValueChange={(v) => v[0] && pick(v[0])} className={css({ flex: "1", minWidth: "0", display: "flex", gap: "2", overflowX: "auto", scrollbarWidth: "none", py: "0.5" })}>
          {days.map((d) => (
            <Toggle
              key={d}
              value={d}
              // the text on the button first, so saying it finds the button (WCAG 2.5.3), then the date in full
              aria-label={`${shortWeekday(d)} ${Number(d.slice(8))}, ${longDate(d, lang)}`}
              className={css({
                position: "relative",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: "0",
                width: "3rem",
                height: "3.5rem",
                rounded: "md",
                bg: "surface",
                boxShadow: "card",
                color: "fg",
                _pressed: { bg: "accent", color: "on-accent" },
                "&[data-today]:not([data-pressed])": { color: "accent" },
              })}
              data-today={d === now.date ? "" : undefined}
              aria-describedby={favorites.length > 0 ? `favorite-${d}` : undefined}
            >
              <span className={css({ textStyle: "caption", opacity: "0.8" })}>
                {shortWeekday(d)}
              </span>{" "}
              <span className={css({ textStyle: "body-lg", fontWeight: "700", fontVariantNumeric: "tabular-nums" })}>{Number(d.slice(8))}</span>
              {favorites.length > 0 && (
                <Quiet>
                  <Suspense fallback={null}>
                    <FavoriteMark date={d} />
                  </Suspense>
                </Quiet>
              )}
            </Toggle>
          ))}
        </ToggleGroup>
        <label className={css({ position: "relative", display: "grid", placeItems: "center", width: "44px", height: "3.5rem", flexShrink: "0", rounded: "md", bg: "surface-2", color: "accent", cursor: "pointer" })}>
          <CalendarDays size={20} aria-hidden />
          <input
            type="date"
            aria-label={t.pickDate}
            min="2019-01-01"
            value={date}
            onChange={(e) => isDate(e.target.value) && pick(e.target.value)}
            className={css({ position: "absolute", inset: "0", opacity: "0", cursor: "pointer" })}
          />
        </label>
      </div>
      <div className={css({ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3", _largeText: { flexWrap: "wrap" } })}>
        <h2 className={css({ textStyle: "title-md" })}>{title}</h2>
        <ShareDay key={`${date} ${lang} ${vegan}`} date={date} title={title} />
      </div>
      <Load key={date} skeleton={<Skeleton height="420px" />}>
        <DayMeals date={date} />
      </Load>
    </>
  )
}

/** A small heart beside the number of a day with a favorite on its menu; screen readers hear it after the date.
 * It reads all.json, which this view already loads for the closed breakfast's line, so for a day the
 * published menus cover it costs no download, and without favorites it reads nothing. */
function FavoriteMark({ date }: { date: string }) {
  const t = useStrings()
  const { favorites } = usePrefs()
  const data = use(all())
  const ids = Object.values(data?.days[date] ?? {}).flatMap((meal) => Object.values(meal).flat())
  if (!ids.some((id) => data?.dishes[id] && isFavorite(favorites, data.dishes[id].name))) return null
  return (
    <Heart id={`favorite-${date}`} size={10} role="img" aria-label={t.favoriteThatDay} fill="currentColor" className={css({ position: "absolute", bottom: "0.875rem", right: "3px", color: "accent", "[data-pressed] &": { color: "on-accent" } })} />
  )
}

const shareButton = css({ display: "flex", alignItems: "center", gap: "1.5", minHeight: "44px", px: "4", flexShrink: "0", rounded: "full", bg: "surface-2", color: "accent", textStyle: "label-md", fontWeight: "700", _disabled: { opacity: "0.6" } })

/** Shares the day's lunch and dinner as a story-sized image. It shows once the
 * day's file has arrived with a lunch or dinner, and draws the image ahead of the
 * tap, because a phone allows the share sheet only right after the tap. The
 * drawing code (lib/story.ts) loads with the day's file, not with the tab. A file
 * read again while the tab stays open is a new promise, so the image is drawn anew. */
function ShareDay({ date, title }: { date: string; title: string }) {
  const t = useStrings()
  const { lang, vegan } = usePrefs()
  const [story, setStory] = useState<{ story: Story; lib: typeof import("../lib/story") } | null>(null)
  const [busy, setBusy] = useState(false)
  const png = useRef<Promise<Blob> | null>(null)
  const menu = day(date)
  const names = dayDishes(date)

  useEffect(() => {
    let live = true
    Promise.all([menu, names.catch(() => null).then((some) => some ?? catalog()).catch(() => null), import("../lib/story")])
      .then(([d, cat, lib]) => {
        const story = d && lib.storyOf(date, d, cat ?? { dishes: {} }, lang, t, title, vegan)
        if (!live) return
        png.current = null
        setStory(story && { story, lib })
      })
      .catch(() => undefined) // offline: the day view says so; no button
    return () => {
      live = false
    }
  }, [date, menu, names, lang, t, title, vegan])

  if (!story) {
    // its room, or the title and the meals below moved when it came
    return (
      <span aria-hidden className={`${shareButton} ${css({ visibility: "hidden" })}`}>
        <Share size={17} />
        {t.share}
      </span>
    )
  }
  const prepare = () => (png.current ??= story.lib.storyPng(story.story))
  const share = async () => {
    setBusy(true)
    try {
      await story.lib.shareImage(await prepare(), `boun-app-${date}.png`, `boun.app · ${title}`)
    } catch {
      png.current = null // try drawing again on the next tap
    } finally {
      setBusy(false)
    }
  }
  return (
    <button
      type="button"
      onPointerDown={prepare}
      onFocus={prepare}
      onClick={share}
      disabled={busy}
      aria-label={t.shareDay(title)}
      className={shareButton}
    >
      <Share size={17} aria-hidden />
      {t.share}
    </button>
  )
}

function DayMeals({ date }: { date: string }) {
  const t = useStrings()
  const { date: today } = useNow()
  const d = use(day(date))
  if (!d) return <p className={hint}>{notYet(use(catalog()), date, today) ? t.notPublished : t.noMenu}</p>
  return (
    <>
      {/* breakfast is mostly the same every day: closed, with what is different today */}
      {MEALS.filter((m) => d.meals[m]).map((m) => (
        <MealFold key={m} open={m !== "breakfast"} date={date} meal={m} heading={t.meals[m]} />
      ))}
    </>
  )
}

function DishesView() {
  const t = useStrings()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState(params.get("q") ?? "")
  const deferred = useDeferredValue(query)
  const [openId, setOpenId] = useState<string | null>(null)

  const type = (q: string) => {
    setQuery(q)
    setParams((p) => {
      if (q) p.set("q", q)
      else p.delete("q")
      return p
    }, { replace: true })
  }

  return (
    <>
      <label className={css({ display: "flex", alignItems: "center", gap: "2", height: "48px", px: "4", rounded: "full", bg: "surface", boxShadow: "card", color: "muted", _focusWithin: { outline: "2px solid token(colors.accent)", outlineOffset: "2px" } })}>
        <Search size={18} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => type(e.target.value)}
          placeholder={t.searchHint}
          aria-label={t.searchLabel}
          enterKeyHint="search"
          className={css({ flex: "1", minWidth: "0", height: "100%", bg: "transparent", color: "fg", textStyle: "body-lg", outline: "none" })}
        />
      </label>
      <Load skeleton={<Skeleton height="480px" />}>
        {deferred.trim() ? (
          <Results query={deferred} onOpen={setOpenId} />
        ) : (
          <>
            <Top onOpen={setOpenId} />
            <ThisDay onOpen={setOpenId} />
          </>
        )}
        {/* it reads dishes.json, which the lists above do without */}
        <Suspense fallback={null}>
          <Sheet id={openId} onClose={() => setOpenId(null)} />
        </Suspense>
      </Load>
    </>
  )
}

function Sheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const cat = use(catalog()) ?? { dishes: {} }
  const entry = id ? entryOf(cat, id) : undefined
  return <DishSheet dish={entry ?? null} history={entry} id={id ?? undefined} onClose={onClose} />
}

function DishRow({ id, detail, onOpen, children }: { id: string; detail: string; onOpen: (id: string) => void; children?: React.ReactNode }) {
  const { lang } = usePrefs()
  const data = use(all())
  const dish = data?.dishes[id]
  const name = dish ? dishName(dish, lang) : id
  return (
    <li className={css({ mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
      <button type="button" onClick={() => onOpen(id)} className={css({ display: "flex", alignItems: "center", gap: "3", width: "100%", minHeight: "54px", py: "2", textAlign: "start" })}>
        <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "1" })}>
          <span className={css({ textStyle: "body-md", fontWeight: "600" })}>{name}</span>
          {children}
          <span className={css({ textStyle: "label-sm", color: "muted" })}>{detail}</span>
        </span>
        <ChevronRight size={18} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
      </button>
    </li>
  )
}

function Results({ query, onOpen }: { query: string; onOpen: (id: string) => void }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const { date: today } = useNow()
  const data = use(all())
  const [expanded, setExpanded] = useState("") // the query whose every dish shows, so the next one starts short
  if (!data) return <p className={hint}>{t.offline}</p>
  const ids = search(data, query)
  if (ids.length === 0) return <p className={hint}>{t.noResults}</p>
  const open = expanded === query
  return (
    <>
      <ul className={card}>
        {(open ? ids : ids.slice(0, FIRST)).map((id) => {
          const { last } = around(servedOn(data, id), today)
          const times = data.dishes[id]?.times_served ?? 0
          return (
            <DishRow
              key={id}
              id={id}
              onOpen={onOpen}
              detail={[t.categories[data.dishes[id]!.category], t.timesShort(times), last ? `${t.lastServed.toLocaleLowerCase(lang === "tr" ? "tr" : "en")} ${dayMonthYear(last, lang)} (${t.daysAgo(daysBetween(last, today))})` : ""].filter(Boolean).join(" · ")}
            />
          )
        })}
      </ul>
      {ids.length > FIRST && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setExpanded(open ? "" : query)}
          className={css({ minHeight: "44px", rounded: "full", bg: "surface-2", textStyle: "label-md", fontWeight: "600", color: "accent" })}
        >
          {open ? t.showFewer : t.showAll(ids.length)}
        </button>
      )}
    </>
  )
}

function Top({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useStrings()
  const { date: today } = useNow()
  const data = use(all())
  const newYear = `${today.slice(0, 4)}-01-01`
  // Until the year's first menu its ranking is empty, so the list opens on every year.
  const [period, setPeriod] = useState<"year" | "all">(() => (data && top(data, { from: newYear, to: today, limit: 1 }).length === 0 ? "all" : "year"))
  const [category, setCategory] = useState<Category | "all">("main")
  if (!data) return <p className={hint}>{t.offline}</p>
  const rows = top(data, { from: period === "year" ? newYear : "2019-01-01", to: today, category: category === "all" ? undefined : category })
  const max = rows[0]?.count ?? 1

  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <div className={css({ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "2", _largeText: { flexWrap: "wrap" } })}>
        <h2 className={css({ textStyle: "title-md" })}>{t.topTitle}</h2>
        <ToggleGroup aria-label={t.topPeriod} value={[period]} onValueChange={(v) => v[0] && setPeriod(v[0] as "year" | "all")} className={css({ display: "flex", gap: "1", _largeText: { flexWrap: "wrap" } })}>
          <Toggle value="year" className={chip}>{t.thisYear}</Toggle>
          <Toggle value="all" className={chip}>{t.allTime}</Toggle>
        </ToggleGroup>
      </div>
      <ToggleGroup aria-label={t.topCategory} value={[category]} onValueChange={(v) => v[0] && setCategory(v[0] as Category | "all")} className={chipRow}>
        {CATEGORIES.map((c) => (
          <Toggle key={c} value={c} className={chip}>{t.categories[c]}</Toggle>
        ))}
        <Toggle value="all" className={chip}>{t.allCategories}</Toggle>
      </ToggleGroup>
      {rows.length === 0 ? (
        <p className={hint}>{t.noneThisYear}</p>
      ) : (
        <ol className={card}>
          {rows.map((r) => (
            <DishRow key={r.id} id={r.id} onOpen={onOpen} detail="">
              <span className={css({ display: "flex", alignItems: "center", gap: "2" })}>
                <span className={css({ height: "8px", bg: "chart", roundedRight: "xs" })} style={{ width: `${(r.count / max) * 80}%` }} />
                <span className={css({ textStyle: "label-sm", fontWeight: "700", fontVariantNumeric: "tabular-nums" })}>{r.count}</span>
              </span>
            </DishRow>
          ))}
        </ol>
      )}
      <p className={css({ textStyle: "caption", color: "muted" })}>{t.lunchDinnerNote}</p>
    </section>
  )
}

function ThisDay({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const { date: today } = useNow()
  const data = use(all())
  const years = data ? onThisDay(data, today) : []
  if (!data || years.length === 0) return null
  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <h2 className={css({ textStyle: "title-md" })}>{t.onThisDay}</h2>
      <ul className={css({ bg: "surface", rounded: "xl", boxShadow: "card", px: "4", py: "1" })}>
        {years.map((y) => (
          <li key={y.date} className={css({ display: "flex", gap: "3", py: "2", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" }, _largeText: { flexDirection: "column", gap: "1" } })}>
            <span className={css({ textStyle: "label-md", fontWeight: "700", color: "muted", fontVariantNumeric: "tabular-nums", minWidth: "2.5rem", pt: "0.5" })}>{y.date.slice(0, 4)}</span>
            <span className={css({ display: "flex", flexWrap: "wrap", gap: "2" })}>
              {y.ids.map((id) => (
                <button key={id} type="button" onClick={() => onOpen(id)} className={`${css({ textStyle: "label-md", px: "3", minHeight: "36px", rounded: "full", bg: "surface-2", textAlign: "start" })} ${tapTarget}`}>
                  {data.dishes[id] && dishName(data.dishes[id], lang)}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
