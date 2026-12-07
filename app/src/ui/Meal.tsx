// A meal's dish list, shared by Bugün and Menü: the menu types offered
// (standard, vegan, take-away), the dishes as rows, and the dish sheet.
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { ChevronRight, Coffee, Info, Salad, Soup, UtensilsCrossed, Wheat } from "lucide-react"
import { use, useState } from "react"
import { Link } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type Category, type Day, type Variant, catalog, day, dishIds, dishName, entryOf } from "../lib/api"
import type { Meal } from "../lib/hours"
import { usePrefs } from "../lib/prefs"
import { DishSheet } from "./DishSheet"
import { hint } from "./Load"

const VARIANTS: readonly Variant[] = ["standard", "vegan", "vegetarian", "package"]
const ICONS: Record<Category, typeof Soup> = { soup: Soup, main: UtensilsCrossed, side: Wheat, extra: Salad }
export const card = css({ bg: "surface", color: "fg", rounded: "xl", boxShadow: "card" })

/** One meal of one day: its menu types, its dishes, and the dish sheet. */
export function MealList({ date, meal, heading, link = false }: { date: string; meal: Meal; heading: string; link?: boolean }) {
  const t = useStrings()
  const d = use(day(date))
  const cat = use(catalog()) ?? { dishes: {} }
  const [picked, setPicked] = useState<Variant>("standard")
  const [openId, setOpenId] = useState<string | null>(null)

  const shown = openId ? d?.dishes[openId] : undefined
  const entry = openId ? entryOf(cat, openId) : undefined
  const open = shown ? { ...entry, ...shown } : null
  const offered = VARIANTS.filter((v) => d?.meals[meal]?.[v]?.length)
  const variant = offered.includes(picked) ? picked : "standard"
  // Breakfast was not recorded before 2026-10, so its history would call old dishes new.
  const breakfast = meal === "breakfast"

  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <div className={css({ display: "flex", justifyContent: "space-between", alignItems: "baseline" })}>
        <h2 className={css({ textStyle: "title-md" })}>{heading}</h2>
        {link && (
          <Link to={`/menu?date=${date}`} className={css({ textStyle: "label-md", color: "accent", fontWeight: "600", whiteSpace: "nowrap" })}>
            {t.fullMenu}
          </Link>
        )}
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
          <DishList
            day={d}
            ids={dishIds(d, meal, variant)}
            breakfast={breakfast}
            isNew={(id) => !breakfast && entryOf(cat, id)?.first_served === date}
            englishName={(id) => entryOf(cat, id)?.name_en}
            onOpen={setOpenId}
          />
        </>
      )}
      <DishSheet
        dish={open}
        history={breakfast ? undefined : entry}
        id={breakfast || !openId ? undefined : (cat.aliases?.[openId] ?? openId)}
        onClose={() => setOpenId(null)}
      />
    </section>
  )
}

function DishList({ day, ids, breakfast, isNew, englishName, onOpen }: { day: Day; ids: string[]; breakfast: boolean; isNew: (id: string) => boolean; englishName: (id: string) => string | undefined; onOpen: (id: string) => void }) {
  const t = useStrings()
  const { lang } = usePrefs()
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
                  {dishName({ name: dish.name, name_en: englishName(id) }, lang)}
                  {isNew(id) && <span className={css({ textStyle: "badge", bg: "accent-soft", color: "accent", rounded: "sm", px: "1.5", py: "0.5" })}>{t.newBadge}</span>}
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

