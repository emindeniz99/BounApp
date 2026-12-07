// The tabs that are not built yet: a short note in the tab's own words.
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import type { TabKey } from "../routes"
import { hint } from "../ui/Load"

export function Soon({ tab }: { tab: TabKey }) {
  const t = useStrings()
  return (
    <div className={css({ display: "flex", flexDirection: "column", gap: "3", pb: "6" })}>
      <h1 className={css({ textStyle: "headline-md" })}>{t.tabs[tab]}</h1>
      <p className={hint}>{t.soon}</p>
    </div>
  )
}
