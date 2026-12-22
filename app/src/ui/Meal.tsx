// A meal's dish list, shared by Bugün and Menü: one list per meal (lib/meal.ts),
// the vegan or vegetarian dish under the dish it replaces or on a row of its
// own ("Vegan menüde") when it replaces none, take-away as its own
// list at the end, the filters, a "+" on each dish for the tray, the tray bar, and
// the dish sheet. The dishes show as a list or, by the student's choice
// (prefs.mealView), as photo tiles with the same marks and buttons.
import { Ban, Check, ChevronUp, Coffee, Heart, Image as ImageIcon, Leaf, Plus, Salad, SlidersHorizontal, Soup, TriangleAlert, Utensils, UtensilsCrossed, Wheat } from "lucide-react"
import { Suspense, lazy, use, useId, useRef, useState } from "react"
import { Link } from "react-router"
import { css } from "../../styled-system/css"
import { type Strings, useStrings } from "../i18n"
import { ANIMALS, NOT_VEGETARIAN, animals } from "../lib/animal"
import { type Category, type Day, catalog, day, dayDishName, entryOf } from "../lib/api"
import { isFavorite } from "../lib/favorites"
import { type DishFacts, type Reason, active, reasons } from "../lib/filters"
import type { Meal } from "../lib/hours"
import { type Entry, type Kind, type Line, facts, linesOf, mealView, sheetDish } from "../lib/meal"
import { setPrefs, usePrefs } from "../lib/prefs"
import { toggleDish, total, useTray } from "../lib/tray"
import { useNow } from "../lib/useNow"
import { TilePhoto } from "./DishPhoto"
import { FilterPanel, count, reasonText, useFilters } from "./Filters"
import { hint } from "./Load"
import { notYet } from "./menus"
import { tapTarget } from "./target"
import { TrayBar } from "./Tray"

// The sheet (and Base UI's drawer) is not needed for the first paint; it
// loads right after, while the list is read.
const DishSheet = lazy(() => import("./DishSheet").then((m) => ({ default: m.DishSheet })))

const ICONS: Record<Category, typeof Soup> = { soup: Soup, main: UtensilsCrossed, side: Wheat, extra: Salad }
export const card = css({ bg: "surface", color: "fg", rounded: "xl", boxShadow: "card" })

/** One meal of one day: its dishes as one list, take-away, and the dish sheet.
 * With onFold (ui/MealFold.tsx) the heading is a button that closes the meal. */
export function MealList({ date, meal, heading, link = false, onFold, focus = false }: { date: string; meal: Meal; heading: string; link?: boolean; onFold?: () => void; focus?: boolean }) {
  const t = useStrings()
  const prefs = usePrefs()
  const { vegan, lang } = prefs
  const { date: today } = useNow()
  const photoView = prefs.mealView === "photos"
  const Dishes = photoView ? DishGrid : DishList
  const d = use(day(date))
  const cat = use(catalog()) ?? { dishes: {} }
  const [openId, setOpenId] = useState<string | null>(null)
  const filters = useFilters()
  const [filtering, setFiltering] = useState(false)
  const panelId = useId()
  const fold = useRef<HTMLButtonElement>(null)
  const tray = useTray(date, meal)

  const entry = openId ? entryOf(cat, openId) : undefined
  const open = d && openId ? sheetDish(d, cat, openId) : null
  // Breakfast was not recorded before 2026-10, so its history would call old dishes new.
  const breakfast = meal === "breakfast"
  const served = Boolean(d?.meals[meal])
  const view = d ? mealView(d, meal) : null
  const lines = view ? linesOf(view, vegan) : []
  const listed = lines.flatMap((l) => [l.main, l.sub].flatMap((e) => (e ? [e.id] : [])))
  const why = new Map(d && view ? [...listed, ...view.takeaway].map((id) => [id, reasons(filters, facts(d, cat, id)!)]) : [])
  const matching = listed.filter((id) => why.get(id)?.length === 0).length
  const trayTotal = total(d ? tray.filter((id) => d.dishes[id]).map((id) => facts(d, cat, id)!.kcal) : [])
  const on = count(filters)
  const rowProps: RowProps | null = d && {
    day: d,
    kind: view?.kind ?? null,
    breakfast,
    isNew: (id) => !breakfast && entryOf(cat, id)?.first_served === date,
    shownName: (id) => dayDishName(d, cat, id, lang),
    facts: (id) => facts(d, cat, id),
    why: (id) => why.get(id) ?? [],
    inTray: (id) => tray.includes(id),
    onTray: (id) => toggleDish(date, meal, id),
    onOpen: setOpenId,
  }

  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      {/* Filtre, photos and "Tüm menü" go to a line of their own when the heading leaves them no room */}
      <div className={css({ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", columnGap: "3", rowGap: "1" })}>
        <h2 className={css({ textStyle: "title-md" })}>
          {onFold ? (
            <button ref={fold} type="button" aria-expanded autoFocus={focus} onClick={onFold} className={`${css({ display: "flex", alignItems: "center", gap: "1.5", textAlign: "start" })} ${tapTarget}`}>
              {heading}
              <ChevronUp size={18} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
            </button>
          ) : (
            heading
          )}
        </h2>
        <div className={css({ display: "flex", alignItems: "center", gap: "3", ml: "auto", _largeText: { flexWrap: "wrap", justifyContent: "flex-end" } })}>
          {served && (
            <>
              <button
                type="button"
                aria-expanded={filtering}
                aria-controls={filtering ? panelId : undefined}
                onClick={() => setFiltering(!filtering)}
                className={`${css({
                  display: "flex",
                  alignItems: "center",
                  gap: "1",
                  minHeight: "32px",
                  rounded: "full",
                  textStyle: "label-md",
                  fontWeight: "600",
                  color: "accent",
                  whiteSpace: "nowrap",
                  "&[data-on]": { bg: "accent-soft", px: "2" }, // no space without a pill: Bugün's row needs it at 390px
                })} ${tapTarget}`}
                data-on={on > 0 ? "" : undefined}
              >
                <SlidersHorizontal size={15} aria-hidden />
                {on > 0 ? `${t.filter} · ${on}` : t.filter}
              </button>
              <button
                type="button"
                aria-pressed={photoView}
                aria-label={t.photoView}
                onClick={() => setPrefs({ mealView: photoView ? "list" : "photos" })}
                // a 32px circle with a 44px tap target, drawn into the gaps beside
                // it: Bugün's row also holds "Tüm menü", and a wider button made
                // "Şimdi · Kahvaltı" wrap at 390px (measured 2026-12-07)
                className={css({
                  position: "relative",
                  display: "grid",
                  placeItems: "center",
                  width: "32px",
                  height: "32px",
                  mx: "-1",
                  rounded: "full",
                  color: "accent",
                  "&[aria-pressed=true]": { bg: "accent-soft" },
                  _before: { content: '""', position: "absolute", inset: "-6px" },
                })}
              >
                <ImageIcon size={17} aria-hidden />
              </button>
            </>
          )}
          {link && (
            <Link to={`/menu?date=${date}`} className={`${css({ textStyle: "label-md", color: "accent", fontWeight: "600", whiteSpace: "nowrap" })} ${tapTarget}`}>
              {t.fullMenu}
            </Link>
          )}
        </div>
      </div>
      {served && filtering && <FilterPanel id={panelId} />}

      {!served || !view || !rowProps ? (
        <p className={hint}>{notYet(cat, date, today) ? t.notPublished : t.noMenu}</p>
      ) : (
        <>
          {active(filters) && <p className={css({ textStyle: "label-sm", color: "muted" })}>{t.matching(matching, listed.length)}</p>}
          {photoView && <p className={css({ textStyle: "caption", color: "muted" })}>{t.photoNote}</p>}
          <Dishes lines={lines} {...rowProps} />
          {view.takeaway.length > 0 && (
            <section className={css({ display: "flex", flexDirection: "column", gap: "2" })}>
              <h3 className={css({ textStyle: "overline", textTransform: "uppercase", color: "muted", px: "1" })}>{t.takeaway}</h3>
              <Dishes lines={view.takeaway.map((id) => ({ main: { id, side: "standard", missing: false }, sub: null }))} {...rowProps} />
            </section>
          )}
          {/* "Boşalt" goes with the bar, so the focus moves to the meal */}
          <TrayBar date={date} meal={meal} total={trayTotal} onCleared={() => fold.current?.focus({ preventScroll: true })} />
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
  kind: Kind | null // the meal's second menu, if it has one
  breakfast: boolean
  isNew: (id: string) => boolean
  shownName: (id: string) => string
  facts: (id: string) => DishFacts | undefined
  why: (id: string) => Reason[]
  inTray: (id: string) => boolean
  onTray: (id: string) => void
  onOpen: (id: string) => void
}

const leafMark = css({ flexShrink: "0", color: "accent" })
const warning = css({ display: "flex", alignItems: "flex-start", gap: "1", textStyle: "label-sm", color: "fg" })

function DishList({ lines, ...props }: { lines: Line[] } & RowProps) {
  return (
    <ul className={card}>
      {lines.map((l) => (
        <li key={l.main.id} className={css({ mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
          <DishRow entry={l.main} sub={false} {...props} />
          {l.sub && <DishRow entry={l.sub} sub {...props} />}
        </li>
      ))}
    </ul>
  )
}

/** What a dish's row or tile says, from the same rules in both views. */
function describe({ entry, sub, day, kind, breakfast, shownName, facts, why, inTray }: { entry: Entry; sub: boolean } & RowProps, t: Strings) {
  const { id, side, missing, alone, twin } = entry
  const dish = day.dishes[id]
  if (!dish) return null
  const name = shownName(id)
  const f = facts(id)
  const k = f?.kcal
  const out = why(id)
  const dimmed = missing || out.length > 0
  // The university's label is checked against its own ingredient list: the
  // second menu's entry, when it lists the dish under another id (twin).
  const labelled = kind && side !== "standard"
  const found = labelled ? animals((twin ? facts(twin) : f)?.ingredients, kind === "vegetarian" ? NOT_VEGETARIAN : ANIMALS) : []
  const only = alone && kind ? t.onlyOn[kind] : ""
  return {
    id,
    side,
    dish,
    name,
    dimmed,
    picked: inTray(id),
    found,
    // a category the data adds later, or a dish without one, must not take the day down with it
    Icon: breakfast ? Coffee : (ICONS[dish.category] ?? Utensils),
    prefix: sub && kind ? `${t.kinds[side === "alt" ? kind : "standard"]}: ` : "",
    detail: [only, sub || breakfast ? "" : t.categories[dish.category], k ? `${k} ${t.kcal}` : ""].filter(Boolean).join(" · "),
    reason: [...(missing && kind ? [t.notOn[kind]] : []), ...(only ? [only] : []), ...out.map((r) => reasonText(t, r))].join(" · "),
    // the leaf after a leading dish's name: on the second menu too, or only there
    leaf: !sub && kind && side !== "standard" ? (side === "both" ? t.alsoOn[kind] : only || t.kinds[kind]) : null,
  }
}

/** A dish of the list. A sub row is the smaller line under a dish: what the
 * other menu serves in its place, named with that menu ("Vegan: ..."). */
function DishRow(props: { entry: Entry; sub: boolean } & RowProps) {
  const t = useStrings()
  const { favorites } = usePrefs()
  const { sub, isNew, onTray, onOpen } = props
  const d = describe(props, t)
  if (!d) return null
  const { id, side, dish, name, dimmed, picked, found, Icon, prefix, detail, reason, leaf } = d
  const favorite = isFavorite(favorites, dish.name)
  const cut = name.lastIndexOf(" ") + 1

  return (
    <div className={css({ display: "flex", alignItems: "center", gap: "1", "&[data-sub]": { pl: "50px", mt: "-1.5", pb: "1" } })} data-dimmed={dimmed ? "" : undefined} data-sub={sub ? "" : undefined}>
      <button
        type="button"
        onClick={() => onOpen(id)}
        className={css({ display: "flex", alignItems: "center", gap: "3", flex: "1", minWidth: "0", minHeight: "54px", py: "2", textAlign: "start", "[data-sub] > &": { gap: "2", minHeight: "44px", py: "1.5", alignItems: "flex-start" } })}
      >
        {sub ? (
          <span className={css({ display: "grid", placeItems: "center", width: "20px", height: "20px", flexShrink: "0", color: side === "alt" ? "accent" : "muted", "[data-dimmed] &": { color: "muted" } })}>
            {side === "alt" ? <Leaf size={16} aria-hidden /> : <Icon size={15} aria-hidden />}
          </span>
        ) : (
          <span className={css({ display: "grid", placeItems: "center", width: "38px", height: "38px", flexShrink: "0", rounded: "md", bg: "accent-soft", color: "accent", "[data-dimmed] &": { bg: "surface-2", color: "muted" } })}>
            <Icon size={19} aria-hidden />
          </span>
        )}
        <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
          <span className={css({ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: "1.5", textStyle: "body-md", fontWeight: "600", "[data-sub] &": { textStyle: "label-md" }, "[data-dimmed] &": { color: "muted", fontWeight: "500" } })}>
            {/* one item, so a long name wraps after "Vegan:" instead of under it */}
            <span>
              {prefix && <span className={css({ color: side === "alt" ? "accent" : "muted", "[data-dimmed] &": { color: "muted" } })}>{prefix}</span>}
              {name.slice(0, cut)}
              {/* the marks stay with the last word, so they never sit alone on a line */}
              <span className={css({ whiteSpace: "nowrap" })}>
                {name.slice(cut)}
                {leaf && <Leaf size={15} role="img" aria-label={leaf} className={`${leafMark} ${inlineMark}`} />}
                {favorite && <Heart size={14} role="img" aria-label={t.inFavorites} fill="currentColor" className={`${leafMark} ${inlineMark}`} />}
              </span>
            </span>
            {isNew(id) && <span className={newBadge}>{t.newBadge}</span>}
          </span>
          <Detail dimmed={dimmed} reason={reason} detail={detail} found={found} />
        </span>
      </button>
      <TrayButton picked={picked} label={t.trayAdd(name)} onClick={() => onTray(id)} />
    </div>
  )
}

const newBadge = css({ textStyle: "badge", bg: "accent-soft", color: "accent", rounded: "sm", px: "1.5", py: "0.5" })

/** The line under a dish's name: its category and kcal, or why it is dimmed; and the ingredient warning. */
function Detail({ dimmed, reason, detail, found }: { dimmed: boolean; reason: string; detail: string; found: ReturnType<typeof animals> }) {
  const t = useStrings()
  return (
    <>
      {dimmed ? (
        <span className={css({ display: "flex", alignItems: "flex-start", gap: "1", textStyle: "label-sm", color: "muted" })}>
          <Ban size={13} aria-hidden className={css({ flexShrink: "0", mt: "0.5" })} />
          {reason}
        </span>
      ) : (
        detail && <span className={css({ display: "block", textStyle: "label-sm", color: "muted" })}>{detail}</span>
      )}
      {found.length > 0 && (
        <span className={warning}>
          <TriangleAlert size={13} aria-hidden className={css({ flexShrink: "0", mt: "0.5" })} />
          {t.contains(found.map((a) => t.animals[a]).join(", "))}
        </span>
      )}
    </>
  )
}

/** The round "+" that puts a dish on the tray, a check once it is there. onPhoto: on a photo, so on `surface`. */
function TrayButton({ picked, label, onClick, onPhoto = false }: { picked: boolean; label: string; onClick: () => void; onPhoto?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      aria-label={label}
      onClick={onClick}
      data-on-photo={onPhoto ? "" : undefined}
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
        "&[data-on-photo] > span": { boxShadow: "card" },
        // not once pressed: the two rules weigh the same, and this one won over the accent
        "&[data-on-photo]:not([aria-pressed=true]) > span": { bg: "surface" },
        "&[aria-pressed=true] > span": { bg: "accent", color: "on-accent" },
      })}
    >
      <span>{picked ? <Check size={16} aria-hidden /> : <Plus size={16} aria-hidden />}</span>
    </button>
  )
}

/** The photo view: each line of the list as a tile, two to a row, with the
 * dish's photo (or a placeholder) over its name. The dish under it in the
 * list (the other menu's) is the tile's last row, as in the list. */
function DishGrid({ lines, ...props }: { lines: Line[] } & RowProps) {
  return (
    <ul className={css({ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3", _largeText: { gridTemplateColumns: "1fr" } })}>
      {lines.map((l) => (
        <li key={l.main.id} className={`${card} ${css({ display: "flex", flexDirection: "column", rounded: "lg", overflow: "clip" })}`}>
          <DishTile entry={l.main} {...props} />
          {l.sub && <SubRow entry={l.sub} {...props} />}
        </li>
      ))}
    </ul>
  )
}

function DishTile(props: { entry: Entry } & RowProps) {
  const t = useStrings()
  const { favorites } = usePrefs()
  const { isNew, onTray, onOpen } = props
  const d = describe({ ...props, sub: false }, t)
  if (!d) return null
  const { id, dish, name, dimmed, picked, found, Icon, detail, reason, leaf } = d
  const favorite = isFavorite(favorites, dish.name)
  const cut = name.lastIndexOf(" ") + 1

  return (
    <div className={css({ position: "relative", flex: "1", display: "flex" })} data-dimmed={dimmed ? "" : undefined}>
      <button type="button" onClick={() => onOpen(id)} className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", textAlign: "start" })}>
        {/* fixed 3:2, the photos' own shape, so nothing moves when one arrives */}
        <span className={css({ position: "relative", display: "block", width: "100%", aspectRatio: "3 / 2", bg: "surface-2", overflow: "clip" })}>
          <Suspense fallback={null}>
            <TilePhoto
              name={dish.name}
              placeholder={
                <span className={css({ position: "absolute", inset: "0", display: "grid", placeItems: "center", bg: "accent-soft", color: "accent", "[data-dimmed] &": { bg: "surface-2", color: "muted" } })}>
                  <Icon size={30} strokeWidth={1.6} aria-hidden />
                </span>
              }
            />
          </Suspense>
        </span>
        <span className={css({ display: "flex", flexDirection: "column", gap: "0.5", px: "3", pt: "2", pb: "3" })}>
          <span className={css({ textStyle: "label-md", fontWeight: "600", "[data-dimmed] &": { color: "muted", fontWeight: "500" } })}>
            {name.slice(0, cut)}
            {/* the marks stay with the last word, so they never sit alone on a line */}
            <span className={css({ whiteSpace: "nowrap" })}>
              {name.slice(cut)}
              {leaf && <Leaf size={14} role="img" aria-label={leaf} className={`${leafMark} ${inlineMark}`} />}
              {favorite && <Heart size={13} role="img" aria-label={t.inFavorites} fill="currentColor" className={`${leafMark} ${inlineMark}`} />}
            </span>
          </span>
          {isNew(id) && <span className={`${newBadge} ${css({ alignSelf: "flex-start" })}`}>{t.newBadge}</span>}
          <Detail dimmed={dimmed} reason={reason} detail={detail} found={found} />
        </span>
      </button>
      <span className={css({ position: "absolute", top: "0", right: "0", p: "1" })}>
        <TrayButton picked={picked} label={t.trayAdd(name)} onClick={() => onTray(id)} onPhoto />
      </span>
    </div>
  )
}

const inlineMark = css({ display: "inline", verticalAlign: "-2px", ml: "1" })

/** A tile's last row: the dish the other menu serves in its place, as the list's sub row. */
function SubRow(props: { entry: Entry } & RowProps) {
  const t = useStrings()
  const { favorites } = usePrefs()
  const { onTray, onOpen } = props
  const d = describe({ ...props, sub: true }, t)
  if (!d) return null
  const { id, side, dish, name, dimmed, picked, found, Icon, prefix, detail, reason } = d
  const favorite = isFavorite(favorites, dish.name)
  const cut = name.lastIndexOf(" ") + 1

  return (
    <div className={css({ display: "flex", alignItems: "flex-start", mx: "3", borderTop: "1px solid token(colors.line)" })} data-dimmed={dimmed ? "" : undefined}>
      <button type="button" onClick={() => onOpen(id)} className={css({ flex: "1", minWidth: "0", display: "flex", minHeight: "44px", py: "2", textAlign: "start" })}>
        <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
          {/* the mark sits in the text, not in a column of its own, so the name has the tile's width */}
          <span className={css({ textStyle: "label-sm", fontWeight: "600", "[data-dimmed] &": { color: "muted", fontWeight: "500" } })}>
            <span className={css({ color: side === "alt" ? "accent" : "muted", "[data-dimmed] &": { color: "muted" } })}>
              {side === "alt" ? <Leaf size={14} aria-hidden className={css({ display: "inline", verticalAlign: "-2px", mr: "1" })} /> : <Icon size={13} aria-hidden className={css({ display: "inline", verticalAlign: "-2px", mr: "1" })} />}
              {prefix}
            </span>
            {name.slice(0, cut)}
            {/* the heart stays with the last word, as on the tile's name and the list's sub row */}
            <span className={css({ whiteSpace: "nowrap" })}>
              {name.slice(cut)}
              {favorite && <Heart size={13} role="img" aria-label={t.inFavorites} fill="currentColor" className={`${leafMark} ${inlineMark}`} />}
            </span>
          </span>
          <Detail dimmed={dimmed} reason={reason} detail={detail} found={found} />
        </span>
      </button>
      <TrayButton picked={picked} label={t.trayAdd(name)} onClick={() => onTray(id)} />
    </div>
  )
}
