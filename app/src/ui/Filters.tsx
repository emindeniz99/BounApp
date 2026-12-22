// The filter panel under a meal's heading, and the words for why a dish is
// dimmed. The choice is kept in prefs, so it holds on every meal list.
import { Toggle } from "@base-ui/react/toggle"
import { Info } from "lucide-react"
import { css } from "../../styled-system/css"
import { type Strings, useStrings } from "../i18n"
import { ALLERGENS, type Filters, NO_FILTERS, type Reason, active } from "../lib/filters"
import { setPrefs, usePrefs } from "../lib/prefs"
import { hint } from "./Load"
import { tapTarget } from "./target"

const chip = `${css({
  minHeight: "34px",
  px: "4",
  rounded: "full",
  bg: "surface-2",
  color: "fg",
  textStyle: "label-md",
  fontWeight: "500",
  whiteSpace: "nowrap",
  _largeText: { whiteSpace: "normal" },
  _pressed: { bg: "accent", color: "on-accent", fontWeight: "700" },
})} ${tapTarget}`
// 34px chips 10px apart: each row's 44px tap targets meet without overlapping
const chips = css({ display: "flex", flexWrap: "wrap", columnGap: "2", rowGap: "10px" })

/** The student's filters, with defaults for any a stored choice lacks. */
export function useFilters(): Filters {
  return { ...NO_FILTERS, ...usePrefs().filters }
}

/** How many filters are on: the number on the filter button. */
export const count = (f: Filters) => Number(f.noMeat) + Number(f.under600) + f.without.length

export function FilterPanel({ id }: { id: string }) {
  const t = useStrings()
  const f = useFilters()
  const set = (patch: Partial<Filters>) => setPrefs({ filters: { ...f, ...patch } })
  return (
    <div id={id} className={css({ bg: "surface", rounded: "xl", boxShadow: "card", p: "4", display: "flex", flexDirection: "column", gap: "3" })}>
      <div className={chips}>
        <Toggle pressed={f.noMeat} onPressedChange={(p) => set({ noMeat: p })} className={chip}>
          {t.noMeat}
        </Toggle>
        <Toggle pressed={f.under600} onPressedChange={(p) => set({ under600: p })} className={chip}>
          {t.under600}
        </Toggle>
      </div>
      <h3 className={css({ textStyle: "label-md", fontWeight: "700" })}>{t.withoutTitle}</h3>
      <div className={chips}>
        {ALLERGENS.map((a) => (
          <Toggle
            key={a}
            pressed={f.without.includes(a)}
            onPressedChange={(p) => set({ without: p ? [...f.without, a] : f.without.filter((x) => x !== a) })}
            className={chip}
          >
            {t.allergens[a] ?? a}
          </Toggle>
        ))}
      </div>
      <p className={hint}>
        <Info size={16} aria-hidden className={css({ flexShrink: "0", mt: "0.5" })} />
        {t.filterNote}
      </p>
      {active(f) && (
        <button type="button" onClick={() => setPrefs({ filters: NO_FILTERS })} className={css({ alignSelf: "flex-start", minHeight: "44px", color: "accent", textStyle: "label-md", fontWeight: "700" })}>
          {t.clearFilters}
        </button>
      )}
    </div>
  )
}

export function reasonText(t: Strings, r: Reason): string {
  switch (r.kind) {
    case "meat":
      // "Et Haşlama" needs no "et" repeated after it; "dana" or "tavuk" says what was found.
      return /^et(?:i|li|in|ler|leri)?$/.test(r.word) ? t.reasonMeat("") : t.reasonMeat(r.word)
    case "kcal":
      return t.reasonKcal(r.kcal)
    case "noKcal":
      return t.noKcal
    case "allergens":
      return t.reasonAllergens(r.allergens.map((a) => t.allergens[a] ?? a).join(", "))
    case "noList":
      return t.reasonNoList
  }
}
