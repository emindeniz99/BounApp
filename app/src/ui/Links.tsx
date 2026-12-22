// A card of links, one row each: a name, where it goes, and an arrow.
// Kampüs lists the university's sites; Daha lists boun.app's other pages.
// A mailto: link opens the mail app, so it gets no new tab. A page of the app
// itself (from: the state its back link reads) opens in place.
import { ChevronRight, ExternalLink } from "lucide-react"
import { Link } from "react-router"
import { css } from "../../styled-system/css"
import { card } from "./Meal"

export type LinkItem = { href: string; title: string; detail: string; from?: object }

const link = css({ display: "flex", alignItems: "center", gap: "3", minHeight: "54px", py: "2" })
const icon = css({ color: "faint", flexShrink: "0" })

export function Links({ items }: { items: readonly LinkItem[] }) {
  return (
    <ul className={card}>
      {items.map((l) => {
        const text = (
          <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" })}>
            <span className={css({ textStyle: "body-md", fontWeight: "600" })}>{l.title}</span>
            <span className={css({ textStyle: "label-sm", color: "muted", overflowWrap: "anywhere" })}>{l.detail}</span>
          </span>
        )
        return (
          <li key={l.href} className={css({ mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
            {l.from ? (
              <Link to={l.href} state={l.from} className={link}>
                {text}
                <ChevronRight size={17} aria-hidden className={icon} />
              </Link>
            ) : (
              <a href={l.href} target={l.href.startsWith("mailto:") ? undefined : "_blank"} rel="noreferrer" className={link}>
                {text}
                <ExternalLink size={17} aria-hidden className={icon} />
              </a>
            )}
          </li>
        )
      })}
    </ul>
  )
}
