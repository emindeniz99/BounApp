// A card of links, one row each: a name, where it goes, and an arrow.
// Kampüs lists the university's sites; Daha lists boun.app's other pages.
// A mailto: link opens the mail app, so it gets no new tab.
import { ExternalLink } from "lucide-react"
import { css } from "../../styled-system/css"
import { card } from "./Meal"

export type LinkItem = { href: string; title: string; detail: string }

export function Links({ items }: { items: readonly LinkItem[] }) {
  return (
    <ul className={card}>
      {items.map((l) => (
        <li key={l.href} className={css({ mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
          <a href={l.href} target={l.href.startsWith("mailto:") ? undefined : "_blank"} rel="noreferrer" className={css({ display: "flex", alignItems: "center", gap: "3", minHeight: "54px", py: "2" })}>
            <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" })}>
              <span className={css({ textStyle: "body-md", fontWeight: "600" })}>{l.title}</span>
              <span className={css({ textStyle: "label-sm", color: "muted", overflowWrap: "anywhere" })}>{l.detail}</span>
            </span>
            <ExternalLink size={17} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
          </a>
        </li>
      ))}
    </ul>
  )
}
