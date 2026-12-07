// A meal's dish list, shared by Bugün and Menü: the menu types offered
// (standard, vegan, take-away), the filters, the dishes as rows with a "+"
// for the tray, the tray bar, and the dish sheet.
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { Ban, Check, Coffee, Info, Plus, Salad, SlidersHorizontal, Soup, UtensilsCrossed, Wheat } from "lucide-react"
import { Suspense, lazy, use, useId, useState } from "react"
import { Link } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type Catalog, type Category, type Day, type Variant, catalog, day, dishIds, dishName, entryOf } from "../lib/api"
import { type DishFacts, type Reason, active, reasons } from "../lib/filters"
import type { Meal } from "../lib/hours"
import { usePrefs } from "../lib/prefs"
import { toggleDish, total, useTray } from "../lib/tray"
import { FilterPanel, count, reasonText, useFilters } from "./Filters"
import { hint } from "./Load"
import { tapTarget } from "./target"
import { TrayBar } from "./Tray"

// The sheet (and Base UI's drawer) is not needed for the first paint; it
// loads right after, while the list is read.
const DishSheet = lazy(() => import("./DishSheet").then((m) => ({ default: m.DishSheet })))

const VARIANTS: readonly Variant[] = ["standard", "vegan", "vegetarian", "package"]
const ICONS: Record<Category, typeof Soup> = { soup: Soup, main: UtensilsCrossed, side: Wheat, extra: Salad }
export const card = css({ bg: "surface", color: "fg", rounded: "xl", boxShadow: "card" })

/** A dish as the day lists it, filled in from the catalog: kcal and ingredients
 * where the day lacks them, and the allergen hints, which only the catalog has. */
function facts(d: Day, cat: Catalog, id: string): DishFacts | undefined {
  const dish = d.dishes[id]
  if (!dish) return undefined
  const entry = entryOf(cat, id)
  return {
    name: dish.name,
    kcal: dish.kcal ?? entry?.kcal,
    ingredients: dish.ingredients?.length ? dish.ingredients : entry?.ingredients,
    allergens: entry?.allergens,
  }
}

/** One meal of one day: its menu types, its dishes, and the dish sheet. */
export function MealList({ date, meal, heading, link = false }: { date: string; meal: Meal; heading: string; link?: boolean }) {
  const t = useStrings()
  const d = use(day(date))
  const cat = use(catalog()) ?? { dishes: {} }
  const [picked, setPicked] = useState<Variant>("standard")
  const [openId, setOpenId] = useState<string | null>(null)
  const filters = useFilters()
  const [filtering, setFiltering] = useState(false)
  const panelId = useId()
  const tray = useTray(date, meal)

  const shown = openId ? d?.dishes[openId] : undefined
  const entry = openId ? entryOf(cat, openId) : undefined
  const open = shown ? { ...entry, ...shown } : null
  const offered = VARIANTS.filter((v) => d?.meals[meal]?.[v]?.length)
  const variant = offered.includes(picked) ? picked : "standard"
  // Breakfast was not recorded before 2026-10, so its history would call old dishes new.
  const breakfast = meal === "breakfast"
  const ids = d ? dishIds(d, meal, variant).filter((id) => d.dishes[id]) : []
  const why = new Map(d ? ids.map((id) => [id, reasons(filters, facts(d, cat, id)!)]) : [])
  const matching = ids.filter((id) => why.get(id)?.length === 0).length
  const trayTotal = total(d ? tray.filter((id) => d.dishes[id]).map((id) => facts(d, cat, id)!.kcal) : [])
  const on = count(filters)

  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <div className={css({ display: "flex", justifyContent: "space-between", alignItems: "baseline" })}>
        <h2 className={css({ textStyle: "title-md" })}>{heading}</h2>
        <div className={css({ display: "flex", alignItems: "baseline", gap: "3" })}>
          <button
            type="button"
            aria-expanded={filtering}
            aria-controls={filtering ? panelId : undefined}
            onClick={() => setFiltering(!filtering)}
            className={`${css({
              display: "flex",
              alignItems: "center",
              gap: "1",
              alignSelf: "center",
              height: "32px",
              px: "2.5",
              rounded: "full",
              textStyle: "label-md",
              fontWeight: "600",
              color: "accent",
              whiteSpace: "nowrap",
              "&[data-on]": { bg: "accent-soft" },
            })} ${tapTarget}`}
            data-on={on > 0 ? "" : undefined}
          >
            <SlidersHorizontal size={15} aria-hidden />
            {on > 0 ? `${t.filter} · ${on}` : t.filter}
          </button>
          {link && (
            <Link to={`/menu?date=${date}`} className={`${css({ textStyle: "label-md", color: "accent", fontWeight: "600", whiteSpace: "nowrap" })} ${tapTarget}`}>
              {t.fullMenu}
            </Link>
          )}
        </div>
      </div>
      {filtering && <FilterPanel id={panelId} />}

      {!d || !d.meals[meal] ? (
        <p className={hint}>{t.noMenu}</p>
      ) : (
        <>
          {offered.length > 1 && (
            <ToggleGroup
              aria-label={t.variantLabel}
              value={[variant]}
              onValueChange={(v) => v[0] && setPicked(v[0] as Variant)}
              className={css({ display: "flex", gap: "2", overflowX: "auto", py: "5px", my: "-5px" })}
            >
              {offered.map((v) => (
                <Toggle
                  key={v}
                  value={v}
                  className={`${css({
                    height: "34px",
                    px: "4",
                    rounded: "full",
                    bg: "surface-2",
                    color: "fg",
                    textStyle: "label-md",
                    fontWeight: "500",
                    whiteSpace: "nowrap",
                    _pressed: { bg: "accent", color: "on-accent", fontWeight: "700" },
                  })} ${tapTarget}`}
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
          {active(filters) && <p className={css({ textStyle: "label-sm", color: "muted" })}>{t.matching(matching, ids.length)}</p>}
          <DishList
            day={d}
            ids={ids}
            breakfast={breakfast}
            isNew={(id) => !breakfast && entryOf(cat, id)?.first_served === date}
            englishName={(id) => entryOf(cat, id)?.name_en}
            kcal={(id) => facts(d, cat, id)?.kcal}
            why={(id) => why.get(id) ?? []}
            inTray={(id) => tray.includes(id)}
            onTray={(id) => toggleDish(date, meal, id)}
            onOpen={setOpenId}
          />
          <TrayBar date={date} meal={meal} total={trayTotal} />
        </>
      )}
      <Suspense fallback={null}>
        <DishSheet
          dish={open}
          history={breakfast ? undefined : entry}
          id={breakfast || !openId ? undefined : (cat.aliases?.[openId] ?? openId)}
          onClose={() => setOpenId(null)}
        />
      </Suspense>
    </section>
  )
}

type RowProps = {
  day: Day
  ids: string[]
  breakfast: boolean
  isNew: (id: string) => boolean
  englishName: (id: string) => string | undefined
  kcal: (id: string) => number | undefined
  why: (id: string) => Reason[]
  inTray: (id: string) => boolean
  onTray: (id: string) => void
  onOpen: (id: string) => void
}

function DishList({ day, ids, breakfast, isNew, englishName, kcal, why, inTray, onTray, onOpen }: RowProps) {
  const t = useStrings()
  const { lang } = usePrefs()
  return (
    <ul className={card}>
      {ids.map((id, i) => {
        const dish = day.dishes[id]
        if (!dish) return null
        const Icon = breakfast ? Coffee : ICONS[dish.category]
        const name = dishName({ name: dish.name, name_en: englishName(id) }, lang)
        const k = kcal(id)
        const out = why(id)
        const dimmed = out.length > 0
        const picked = inTray(id)
        return (
          <li key={id} className={css({ display: "flex", alignItems: "center", gap: "1", mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })} data-dimmed={dimmed ? "" : undefined}>
            <button
              type="button"
              onClick={() => onOpen(id)}
              className={css({ display: "flex", alignItems: "center", gap: "3", flex: "1", minWidth: "0", minHeight: "54px", py: "2", textAlign: "start" })}
            >
              <span
                className={css({ display: "grid", placeItems: "center", width: "38px", height: "38px", flexShrink: "0", rounded: "md", bg: "accent-soft", color: "accent", "[data-dimmed] &": { bg: "surface-2", color: "muted" } })}
              >
                <Icon size={19} aria-hidden />
              </span>
              <span className={css({ flex: "1", minWidth: "0" })}>
                <span className={css({ display: "flex", alignItems: "center", gap: "1.5", textStyle: "body-md", fontWeight: "600", "[data-dimmed] &": { color: "muted", fontWeight: "500" } })}>
                  {name}
                  {isNew(id) && <span className={css({ textStyle: "badge", bg: "accent-soft", color: "accent", rounded: "sm", px: "1.5", py: "0.5" })}>{t.newBadge}</span>}
                </span>
                {dimmed ? (
                  <span className={css({ display: "flex", alignItems: "flex-start", gap: "1", textStyle: "label-sm", color: "muted" })}>
                    <Ban size={13} aria-hidden className={css({ flexShrink: "0", mt: "0.5" })} />
                    {out.map((r) => reasonText(t, r)).join(" · ")}
                  </span>
                ) : (
                  <span className={css({ display: "block", textStyle: "label-sm", color: "muted" })}>
                    {[breakfast ? "" : t.categories[dish.category], k ? `${k} ${t.kcal}` : ""].filter(Boolean).join(" · ")}
                  </span>
                )}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={picked}
              aria-label={t.trayAdd(name)}
              onClick={() => onTray(id)}
              className={css({
                display: "grid",
                placeItems: "center",
                width: "44px",
                height: "44px",
                flexShrink: "0",
                mr: "-2",
                rounded: "full",
                color: "accent",
                "& > span": { display: "grid", placeItems: "center", width: "30px", height: "30px", rounded: "full", bg: "surface-2" },
                "&[aria-pressed=true] > span": { bg: "accent", color: "on-accent" },
              })}
            >
              <span>{picked ? <Check size={16} aria-hidden /> : <Plus size={16} aria-hidden />}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
