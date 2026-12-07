// Bugün: what is served now on the student's campus, then what comes next,
// the next two dates on the academic calendar and tonight's SineBU films.
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { Toggle } from "@base-ui/react/toggle"
import { ChevronRight, Clapperboard, Coffee, Info, Salad, Soup, UtensilsCrossed, Wheat } from "lucide-react"
import { use, useState } from "react"
import { Link } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type Category, type Day, type Dish, type Variant, academic, catalog, cinema, day, dishIds } from "../lib/api"
import { addDays, daysBetween, longDate, weekdayOf } from "../lib/dates"
import { histories, isNew, nameKey } from "../lib/history"
import { MEALS, type Meal, type Serving, serving, windows } from "../lib/hours"
import { usePrefs } from "../lib/prefs"
import { useNow } from "../lib/useNow"
import { DishSheet } from "../ui/DishSheet"
import { Load, Skeleton, hint } from "../ui/Load"

const VARIANTS: readonly Variant[] = ["standard", "vegan", "vegetarian", "package"]
const ICONS: Record<Category, typeof Soup> = { soup: Soup, main: UtensilsCrossed, side: Wheat, extra: Salad }

const card = css({ bg: "surface", color: "fg", rounded: "xl", boxShadow: "card" })
const overline = css({ textStyle: "overline", textTransform: "uppercase", color: "muted" })
const stack = css({ display: "flex", flexDirection: "column", gap: "4", pb: "6" })

export function Today() {
  const now = useNow()
  const { campus } = usePrefs()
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
      {shown.meal && (
        <Load skeleton={<Skeleton height="360px" />}>
          <MealList date={shown.date} meal={shown.meal} today={now.date} />
        </Load>
      )}
      {state.state === "open" && <Later after={state.meal} date={now.date} campus={campus} weekday={now.weekday} />}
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

function MealList({ date, meal, today }: { date: string; meal: Meal; today: string }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const d = use(day(date))
  const cat = use(catalog()) ?? { dishes: {} }
  const history = histories(cat)
  const [picked, setPicked] = useState<Variant>("standard")
  const [openId, setOpenId] = useState<string | null>(null)

  const shown = openId ? d?.dishes[openId] : undefined
  const open = shown ? { ...cat.dishes[openId!], ...shown } : null
  const offered = VARIANTS.filter((v) => d?.meals[meal]?.[v]?.length)
  const variant = offered.includes(picked) ? picked : "standard"
  const when = date === today ? t.now : date === addDays(today, 1) ? t.tomorrow : longDate(date, lang)
  // Breakfast was not recorded before 2026-10, so its history would call old dishes new.
  const breakfast = meal === "breakfast"

  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <div className={css({ display: "flex", justifyContent: "space-between", alignItems: "baseline" })}>
        <h2 className={css({ textStyle: "title-md" })}>{`${when} · ${t.meals[meal]}`}</h2>
        <Link to={`/menu?date=${date}`} className={css({ textStyle: "label-md", color: "accent", fontWeight: "600", whiteSpace: "nowrap" })}>
          {t.fullMenu}
        </Link>
      </div>

      {!d || !d.meals[meal] ? (
        <p className={hint}>{t.noMenu}</p>
      ) : (
        <>
          {offered.length > 1 && (
            <ToggleGroup
              aria-label={t.variantLabel}
              value={[variant]}
              onValueChange={(v) => v[0] && setPicked(v[0] as Variant)}
              className={css({ display: "flex", gap: "2", overflowX: "auto" })}
            >
              {offered.map((v) => (
                <Toggle
                  key={v}
                  value={v}
                  className={css({
                    height: "34px",
                    px: "4",
                    rounded: "full",
                    bg: "surface-2",
                    color: "fg",
                    textStyle: "label-md",
                    fontWeight: "500",
                    whiteSpace: "nowrap",
                    _pressed: { bg: "accent", color: "on-accent", fontWeight: "700" },
                  })}
                >
                  {t.variants[v]}
                </Toggle>
              ))}
            </ToggleGroup>
          )}
          {variant === "vegan" && (
            <p className={hint}>
              <Info size={16} aria-hidden className={css({ flexShrink: "0", mt: "0.5" })} />
              {t.veganNote}
            </p>
          )}
          <DishList day={d} ids={dishIds(d, meal, variant)} breakfast={breakfast} isNew={(dish) => !breakfast && isNew(history.get(nameKey(dish.name)), date)} onOpen={setOpenId} />
        </>
      )}
      <DishSheet dish={open} history={open && !breakfast ? history.get(nameKey(open.name)) : undefined} onClose={() => setOpenId(null)} />
    </section>
  )
}

function DishList({ day, ids, breakfast, isNew, onOpen }: { day: Day; ids: string[]; breakfast: boolean; isNew: (d: Dish) => boolean; onOpen: (id: string) => void }) {
  const t = useStrings()
  return (
    <ul className={card}>
      {ids.map((id, i) => {
        const dish = day.dishes[id]
        if (!dish) return null
        const Icon = breakfast ? Coffee : ICONS[dish.category]
        return (
          <li key={id} className={i > 0 ? css({ borderTop: "1px solid token(colors.line)", mx: "4" }) : css({ mx: "4" })}>
            <button
              type="button"
              onClick={() => onOpen(id)}
              className={css({ display: "flex", alignItems: "center", gap: "3", width: "100%", minHeight: "54px", py: "2", textAlign: "start" })}
            >
              <span className={css({ display: "grid", placeItems: "center", width: "38px", height: "38px", flexShrink: "0", rounded: "md", bg: "accent-soft", color: "accent" })}>
                <Icon size={19} aria-hidden />
              </span>
              <span className={css({ flex: "1", minWidth: "0" })}>
                <span className={css({ display: "flex", alignItems: "center", gap: "1.5", textStyle: "body-md", fontWeight: "600" })}>
                  {dish.name}
                  {isNew(dish) && <span className={css({ textStyle: "badge", bg: "accent-soft", color: "accent", rounded: "sm", px: "1.5", py: "0.5" })}>{t.newBadge}</span>}
                </span>
                <span className={css({ display: "block", textStyle: "label-sm", color: "muted" })}>
                  {[breakfast ? "" : t.categories[dish.category], dish.kcal ? `${dish.kcal} ${t.kcal}` : ""].filter(Boolean).join(" · ")}
                </span>
              </span>
              <ChevronRight size={18} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
            </button>
          </li>
        )
      })}
    </ul>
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
  const d = use(day(date))
  const names = d ? dishIds(d, meal, "standard").map((id) => d.dishes[id]).filter((x) => x && (x.category === "soup" || x.category === "main")).map((x) => x!.name) : []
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

function Tonight({ today }: { today: string }) {
  const t = useStrings()
  const films = (use(cinema(today.slice(0, 7)))?.screenings ?? []).filter((s) => s.date === today)
  if (films.length === 0) return null
  return (
    <section className={css({ bg: "surface", rounded: "xl", boxShadow: "card", p: "4", display: "flex", flexDirection: "column", gap: "2" })}>
      <h2 className={css({ display: "flex", alignItems: "center", gap: "2", textStyle: "label-md", fontWeight: "700" })}>
        <Clapperboard size={17} aria-hidden className={css({ color: "accent" })} />
        {t.tonight}
      </h2>
      <ul className={css({ display: "flex", flexDirection: "column", gap: "1.5" })}>
        {films.map((f) => (
          <li key={f.date + f.time + f.title} className={css({ display: "flex", gap: "3", textStyle: "body-md" })}>
            <span className={css({ color: "muted", fontVariantNumeric: "tabular-nums", minWidth: "44px" })}>{f.time}</span>
            <span>{f.title}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
