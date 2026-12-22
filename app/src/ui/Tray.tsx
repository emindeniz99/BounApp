// The tray bar: sticks above the tab bar while its meal is on screen and
// says how many dishes the tray holds and what their kcal add up to.
import { X } from "lucide-react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import type { Meal } from "../lib/hours"
import { type Total, clearTray } from "../lib/tray"

export function TrayBar({ date, meal, total, onCleared }: { date: string; meal: Meal; total: Total; onCleared: () => void }) {
  const t = useStrings()
  if (total.count === 0) return null
  return (
    <div
      role="status"
      data-tray="" // panda.config.ts leaves room for it
      className={css({
        position: "sticky",
        bottom: "calc(64px + 1rem + env(safe-area-inset-bottom))",
        zIndex: "5",
        display: "flex",
        alignItems: "center",
        gap: "3",
        bg: "surface",
        color: "fg",
        rounded: "lg",
        boxShadow: "card",
        border: "1px solid token(colors.line)",
        pl: "4",
        pr: "1",
        py: "1",
      })}
    >
      <div className={css({ flex: "1", minWidth: "0", py: "1.5" })}>
        <p className={css({ textStyle: "overline", textTransform: "uppercase", color: "muted" })}>{t.trayTitle(t.meals[meal])}</p>
        <p className={css({ textStyle: "body-lg", fontVariantNumeric: "tabular-nums" })}>
          {t.trayCount(total.count)}
          {total.unknown < total.count && ` · ${total.kcal} ${t.kcal}`}
        </p>
        {total.unknown > 0 && <p className={css({ textStyle: "caption", color: "muted" })}>{t.trayUnknown(total.unknown)}</p>}
      </div>
      <button
        type="button"
        onClick={() => {
          clearTray(date)
          onCleared()
        }}
        className={css({ display: "flex", alignItems: "center", gap: "1", minHeight: "44px", px: "3", rounded: "md", color: "accent", textStyle: "label-md", fontWeight: "700", flexShrink: "0" })}
      >
        <X size={16} aria-hidden />
        {t.clearTray}
      </button>
    </div>
  )
}
