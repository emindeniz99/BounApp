// A meal that can be shown closed: its name, its hours where the screen
// shows them, and what sets it apart today (lib/highlights.ts), so a closed
// meal still says something. A tap opens the full list (ui/Meal.tsx), whose
// heading closes it again. Nothing is remembered: each visit starts with
// the screen's own choice of which meal is open.
import { ChevronDown } from "lucide-react"
import { Component, type ReactNode, Suspense, use, useRef, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { all, day, dishName, entryOf } from "../lib/api"
import { highlightOf, historyOfAll } from "../lib/highlights"
import type { Meal } from "../lib/hours"
import { mealView } from "../lib/meal"
import { usePrefs } from "../lib/prefs"
import { MealList, card } from "./Meal"
import { dishesOf } from "./menus"

export function MealFold({ date, meal, heading, hours, open: openFirst, link = false }: { date: string; meal: Meal; heading: string; hours?: string; open: boolean; link?: boolean }) {
  const [open, setOpen] = useState(openFirst)
  // focus follows a tap to the heading that replaces the tapped one, never on the first paint
  const tapped = useRef(false)
  const toggle = (to: boolean) => {
    tapped.current = true
    setOpen(to)
  }
  if (open) return <MealList date={date} meal={meal} heading={heading} link={link} onFold={() => toggle(false)} focus={tapped.current} />
  return (
    <section>
      <h2>
        <button
          type="button"
          aria-expanded={false}
          autoFocus={tapped.current}
          onClick={() => toggle(true)}
          className={`${card} ${css({ display: "flex", alignItems: "center", gap: "3", width: "100%", minHeight: "54px", px: "4", py: "3", textAlign: "start" })}`}
        >
          <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
            <span className={css({ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "3", _largeText: { flexWrap: "wrap" } })}>
              <span className={css({ textStyle: "body-lg" })}>{heading}</span>
              {hours && <span className={css({ textStyle: "label-sm", color: "muted", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" })}>{hours}</span>}
            </span>
            <Quiet>
              <Suspense fallback={null}>
                <Suspense fallback={<Highlight date={date} meal={meal} guess />}>
                  <Highlight date={date} meal={meal} />
                </Suspense>
              </Suspense>
            </Quiet>
          </span>
          <ChevronDown size={18} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
        </button>
      </h2>
    </section>
  )
}

/** The dishes worth naming, as one muted line, or that the meal has no menu; nothing when no dish stands out
 * or the history is out of reach. guess: unseen, what the line would be without the history, which comes a second
 * after the meals. It takes the room of one or of two lines as the real one will, in 98 of 100 meals of 2026. */
function Highlight({ date, meal, guess = false }: { date: string; meal: Meal; guess?: boolean }) {
  const t = useStrings()
  const { lang, vegan } = usePrefs()
  const line = css({ textStyle: "label-md", fontWeight: "500", color: "muted" })
  const d = use(day(date))
  if (!d?.meals[meal]) return <span className={line}>{t.noMenu}</span>
  const history = guess ? null : use(all())
  const cat = dishesOf(date)
  if (!history && !guess) return null
  const ids = highlightOf(d, meal, mealView(d, meal), vegan, history ? historyOfAll(history) : { dates: [], meals: new Map() })
  if (ids.length === 0) return null
  // an English name's explanation ("Pişi (fried dough)") is for the list, not the summary
  const names = ids.map((id) => {
    const entry = entryOf(cat, id)
    return dishName({ name: d.dishes[id]!.name, display_name: entry?.display_name, name_en: entry?.name_en?.replace(/ \([^()]*\)$/, "") }, lang)
  })
  return <span className={guess ? `${line} ${css({ visibility: "hidden" })}` : line}>{names.join(" · ")}</span>
}

/** An extra that cannot load (offline, all.json missing) is left out: a closed meal's summary, a day's heart. */
export class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
