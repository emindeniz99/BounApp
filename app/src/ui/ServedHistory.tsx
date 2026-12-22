// A dish's record in the dish sheet: when it was last served, when it comes
// next, and a column per year since its first serving. Reads all.json.
import { use } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { all } from "../lib/api"
import { dayMonthYear, daysBetween } from "../lib/dates"
import { usePrefs } from "../lib/prefs"
import { around, breakfastOn, perYear, servedOn } from "../lib/stats"
import { useNow } from "../lib/useNow"

const row = css({ display: "flex", justifyContent: "space-between", gap: "3", textStyle: "label-md", py: "2", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })
const srOnly = css({ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" })

export function ServedHistory({ id }: { id: string }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const { date: today } = useNow()
  const data = use(all())
  if (!data) return null
  const dates = servedOn(data, id)
  const breakfast = breakfastOn(data, id)
  const { last, next } = around(dates, today)
  const years = perYear(dates.filter((d) => d <= today))
  const max = Math.max(1, ...years.map((y) => y.count))
  const peak = years.reduce((a, b) => (b.count > a.count ? b : a), years[0] ?? { year: 0, count: 0 })

  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "2" })}>
      <h3 className={css({ textStyle: "label-md", fontWeight: "700" })}>{t.history}</h3>
      <div className={css({ bg: "surface-2", rounded: "lg", px: "3", py: "1" })}>
        <p className={row}>
          <span className={css({ color: "muted" })}>{t.lastServed}</span>
          <span className={css({ fontWeight: "600", textAlign: "end" })}>
            {last ? `${dayMonthYear(last, lang)} · ${t.daysAgo(daysBetween(last, today))}` : t.never}
          </span>
        </p>
        {next && (
          <p className={row}>
            <span className={css({ color: "muted" })}>{t.nextServed}</span>
            <span className={css({ fontWeight: "600" })}>{dayMonthYear(next, lang)}</span>
          </p>
        )}
      </div>

      {years.length > 1 && (
        <figure className={css({ display: "flex", flexDirection: "column", gap: "1", mt: "1" })}>
          <figcaption className={css({ textStyle: "caption", color: "muted" })}>{t.perYearLabel}</figcaption>
          <div aria-hidden className={css({ display: "flex", alignItems: "flex-end", height: "calc(88px + 1.5rem)", borderBottom: "1px solid token(colors.line)" })}>
            {years.map((y) => (
              <div
                key={y.year}
                className={css({
                  flex: "1",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: "1",
                  "& > span": { opacity: "0" },
                  "&[data-peak] > span, &:hover > span": { opacity: "1" },
                })}
                data-peak={y.year === peak.year ? "" : undefined}
              >
                <span className={css({ textStyle: "caption", color: "fg", fontVariantNumeric: "tabular-nums" })}>{y.count}</span>
                <div
                  className={css({ width: "min(24px, 70%)", bg: "chart", roundedTop: "xs", minHeight: "0" })}
                  style={{ height: `${(y.count / max) * 88}px` }}
                />
              </div>
            ))}
          </div>
          <div aria-hidden className={css({ display: "flex" })}>
            {years.map((y) => (
              <span key={y.year} className={css({ flex: "1", textAlign: "center", textStyle: "caption", color: "muted", fontVariantNumeric: "tabular-nums" })}>
                {`'${String(y.year).slice(2)}`}
              </span>
            ))}
          </div>
          {/* a box around it hides it: a table ignores a width under its content's */}
          <div className={srOnly}>
            <table>
              <caption>{t.perYearLabel}</caption>
              <tbody>
                {years.map((y) => (
                  <tr key={y.year}>
                    <th scope="row">{y.year}</th>
                    <td>{y.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>
      )}

      {breakfast.length > 0 && <p className={css({ textStyle: "caption", color: "muted" })}>{t.breakfastOnly(breakfast.length)}</p>}
    </section>
  )
}
