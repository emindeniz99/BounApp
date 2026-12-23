// Daha's "Fotoğraflar": what the dish photos are, and every photo with its
// photographer, licence and source page, as the licences ask.
import { ExternalLink } from "lucide-react"
import { use } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { photos } from "../lib/photos"
import { usePrefs } from "../lib/prefs"
import { Fold } from "./Fold"
import { Load } from "./Load"
import { card } from "./Meal"

export function PhotoCredits() {
  const t = useStrings()
  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <h2 className={css({ textStyle: "title-md" })}>{t.photosTitle}</h2>
      <p className={css({ textStyle: "body-md" })}>{t.photosText}</p>
      <Load hold skeleton={null}>
        <List />
      </Load>
    </section>
  )
}

function List() {
  const t = useStrings()
  const { lang } = usePrefs()
  const list = Object.values(use(photos()).photos)
  if (list.length === 0) return null
  const title = (p: (typeof list)[number]) => (lang === "en" && p.name_en) || p.name
  // One row per photo: a photo shared by two spellings of a dish is listed once.
  const rows = [...new Map(list.map((p) => [p.file, p])).values()].sort((a, b) => title(a).localeCompare(title(b), lang))

  return (
    <Fold label={t.photosList(rows.length)}>
      <ul className={card}>
        {rows.map((p) => (
          <li key={p.file} className={css({ mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
            <a href={p.source} target="_blank" rel="noreferrer" className={css({ display: "flex", alignItems: "center", gap: "3", minHeight: "54px", py: "2" })}>
              <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" })}>
                <span className={css({ textStyle: "body-md", fontWeight: "600" })}>{title(p)}</span>
                <span className={css({ textStyle: "label-sm", color: "muted", overflowWrap: "anywhere" })}>
                  {p.author} · {p.license}
                </span>
              </span>
              <ExternalLink size={17} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
            </a>
          </li>
        ))}
      </ul>
    </Fold>
  )
}
