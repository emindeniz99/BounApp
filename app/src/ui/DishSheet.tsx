// The dish sheet: slides up over the list when a dish is tapped. It tells
// what the university's list says (kcal, ingredients, the allergens those
// and the name mention) and how often the dish was served, and links out. A dish with a
// representative photo (lib/photos.ts) shows it at the top.
import { Drawer } from "@base-ui/react/drawer"
import { ExternalLink, Heart, Search, X } from "lucide-react"
import { Suspense } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { allergenHints } from "../lib/allergens"
import { type CatalogDish, type Dish, dishName } from "../lib/api"
import { monthYear } from "../lib/dates"
import { isFavorite, nameKey, withoutDish } from "../lib/favorites"
import { photos } from "../lib/photos"
import { setPrefs, usePrefs } from "../lib/prefs"
import { DishPhoto } from "./DishPhoto"
import { Load, Skeleton } from "./Load"
import { ServedHistory } from "./ServedHistory"
import { Sheet } from "./Sheet"

const tile = css({ flex: "1", bg: "surface-2", rounded: "lg", p: "3", display: "flex", flexDirection: "column", gap: "0.5" })
const chip = css({ display: "inline-flex", alignItems: "center", minHeight: "30px", px: "3", rounded: "full", bg: "surface-2", textStyle: "label-sm" })
const action = css({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "2",
  minHeight: "48px",
  rounded: "md",
  bg: "surface-2",
  textStyle: "label-md",
  fontWeight: "600",
})

/** id: the dish's current id, to show its record from all.json; left out where that record cannot be trusted. */
export function DishSheet({ dish, history, id, onClose }: { dish: (Dish & Partial<CatalogDish>) | null; history: CatalogDish | undefined; id?: string; onClose: () => void }) {
  void photos() // read the photo list before a dish is tapped, so the sheet opens with its photo in place
  return (
    <Sheet open={dish !== null} onClose={onClose}>
      {dish && <Body dish={dish} history={history} id={id} />}
    </Sheet>
  )
}

function Body({ dish, history, id }: { dish: Dish & Partial<CatalogDish>; history: CatalogDish | undefined; id?: string }) {
  const t = useStrings()
  const prefs = usePrefs()
  const favorite = isFavorite(prefs.favorites, dish.name)
  const ingredients = dish.ingredients ?? []
  const allergens = allergenHints(dish.name, ingredients)

  return (
    <Drawer.Content className={css({ px: "5", pt: "3", display: "flex", flexDirection: "column", gap: "4" })}>
      <div aria-hidden className={css({ width: "40px", height: "5px", rounded: "full", bg: "line", mx: "auto" })} />
      <Suspense fallback={null}>
        <DishPhoto name={dish.name} alt={dishName(dish, prefs.lang)} />
      </Suspense>
      <div className={css({ display: "flex", alignItems: "flex-start", gap: "3", _largeText: { flexWrap: "wrap" } })}>
        <div className={css({ flex: "1", _largeText: { flexBasis: "100%", order: "1" } })}>
          <p className={css({ textStyle: "overline", textTransform: "uppercase", color: "muted" })}>{t.categories[dish.category]}</p>
          <Drawer.Title className={css({ textStyle: "title-lg" })}>{dishName(dish, prefs.lang)}</Drawer.Title>
          {/* The cafeteria's own boards and the university's page use the Turkish name. */}
          {dishName(dish, prefs.lang) !== dishName(dish, "tr") && <p lang="tr" className={css({ textStyle: "label-md", color: "muted" })}>{dishName(dish, "tr")}</p>}
        </div>
        <Drawer.Close aria-label={t.close} className={css({ display: "grid", placeItems: "center", width: "44px", height: "44px", rounded: "full", bg: "surface-2", color: "muted", flexShrink: "0", ml: "auto" })}>
          <X size={18} aria-hidden />
        </Drawer.Close>
      </div>

      <div className={css({ display: "flex", gap: "3", _largeText: { flexDirection: "column" } })}>
        <div className={tile}>
          <span className={css({ textStyle: "stat-sm", fontVariantNumeric: "tabular-nums" })}>{dish.kcal ?? "–"}</span>
          <span className={css({ textStyle: "caption", color: "muted" })}>{dish.kcal ? t.kcal : t.noKcal}</span>
        </div>
        {history?.times_served && history.first_served && (
          <div className={tile}>
            <span className={css({ textStyle: "stat-sm", fontVariantNumeric: "tabular-nums" })}>{history.times_served}</span>
            <span className={css({ textStyle: "caption", color: "muted" })}>
              {history.times_served > 1 ? t.servedSince(monthYear(history.first_served, prefs.lang)) : t.firstTime}
            </span>
          </div>
        )}
      </div>

      {id && (
        <Load skeleton={<Skeleton height="96px" />}>
          <ServedHistory id={id} />
        </Load>
      )}

      {allergens.length > 0 && (
        <section className={css({ display: "flex", flexDirection: "column", gap: "2" })}>
          <h3 className={css({ textStyle: "label-md", fontWeight: "700" })}>{ingredients.length > 0 ? t.mayContain : t.mayContainByName}</h3>
          <ul className={css({ display: "flex", flexWrap: "wrap", gap: "2" })}>
            {allergens.map((a) => (
              <li key={a} className={css({ display: "inline-flex", alignItems: "center", minHeight: "30px", px: "3", rounded: "full", bg: "accent-soft", color: "accent", textStyle: "label-sm", fontWeight: "600" })}>
                {t.allergens[a] ?? a}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={css({ display: "flex", flexDirection: "column", gap: "2" })}>
        <h3 className={css({ textStyle: "label-md", fontWeight: "700" })}>{t.ingredients}</h3>
        {ingredients.length > 0 ? (
          <ul className={css({ display: "flex", flexWrap: "wrap", gap: "2" })}>
            {ingredients.map((i) => (
              <li key={i} className={chip}>{i}</li>
            ))}
          </ul>
        ) : (
          <p className={css({ textStyle: "label-sm", color: "muted" })}>{t.noIngredients}</p>
        )}
      </section>

      <div className={css({ display: "grid", gap: "2" })}>
        <button
          type="button"
          aria-pressed={favorite}
          onClick={() => setPrefs({ favorites: favorite ? withoutDish(prefs.favorites, dish.name) : [...prefs.favorites, nameKey(dish.name)] })}
          className={css({ display: "flex", alignItems: "center", justifyContent: "center", gap: "2", minHeight: "48px", rounded: "md", textStyle: "label-md", fontWeight: "700", bg: "accent", color: "on-accent" })}
        >
          <Heart size={17} aria-hidden fill={favorite ? "currentColor" : "none"} />
          {favorite ? t.inFavorites : t.favorite}
        </button>
        <div className={css({ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2", _largeText: { gridTemplateColumns: "1fr" } })}>
          {dish.url && (
            <a href={dish.url} target="_blank" rel="noreferrer" className={action}>
              <ExternalLink size={16} aria-hidden />
              {t.uniPage}
            </a>
          )}
          <a href={`https://www.google.com/search?q=${encodeURIComponent(dish.name)}`} target="_blank" rel="noreferrer" className={action}>
            <Search size={16} aria-hidden />
            {t.google}
          </a>
        </div>
      </div>
    </Drawer.Content>
  )
}
