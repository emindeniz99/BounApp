// İETT 59RK and 59HS on Kampüs, beside the mekik: the next planned buses
// from the student's end of each line, today's notices above them, and the
// route links. A round button flips a line to the other terminal's buses,
// and the choice stays per line. Planned times only, and the card says so: İETT cancels trips
// that a timetable still lists. Nothing shows while iett.json does not exist.
import { ArrowLeftRight, CalendarClock, ExternalLink, Megaphone } from "lucide-react"
import { use } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type IettLine, iett } from "../lib/api"
import { dayMonthYear } from "../lib/dates"
import { hhmm } from "../lib/hours"
import { dayType, nextPlanned, noticesOn, otherDirection, pickDirection, plannedOn, titleCase, towards } from "../lib/iett"
import { setPrefs, usePrefs } from "../lib/prefs"
import { useNow } from "../lib/useNow"
import { Fold } from "./Fold"
import { hint } from "./Load"
import { card } from "./Meal"
import { tapTarget } from "./target"

const caption = css({ textStyle: "caption", color: "muted" })
const mark = css({ ml: "0.5", textStyle: "label-sm", color: "muted" })
/** As a calendar row's "+": a 44px button around a 30px round tile. */
const swap = css({
  display: "grid",
  placeItems: "center",
  width: "44px",
  height: "44px",
  my: "-2",
  mr: "-7px", // the tile's edge lines up with the link above
  flexShrink: "0",
  rounded: "full",
  color: "accent",
  cursor: "pointer",
  "& > span": { display: "grid", placeItems: "center", width: "30px", height: "30px", rounded: "full", bg: "surface-2" },
})

export function IettSection() {
  const t = useStrings()
  const { lang } = usePrefs()
  const data = use(iett())
  if (!data || data.lines.length === 0) return null

  return (
    <section className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <h2 className={css({ textStyle: "title-md" })}>{t.iettTitle}</h2>
      <p className={hint}>
        <CalendarClock size={16} aria-hidden className={css({ flexShrink: "0", mt: "0.5" })} />
        <span>{t.iettPlanned}</span>
      </p>
      {data.lines.map((line) => (
        <LineCard key={line.code} line={line} />
      ))}
      <a href={data.source} target="_blank" rel="noreferrer" className={`${css({ textStyle: "caption", color: "muted", textDecoration: "underline", textUnderlineOffset: "2px" })} ${tapTarget}`}>
        {t.iettSource(dayMonthYear(data.read_on, lang))}
      </a>
    </section>
  )
}

function LineCard({ line }: { line: IettLine }) {
  const t = useStrings()
  const { campus, iettFrom } = usePrefs()
  const now = useNow()
  const direction = pickDirection(line, campus, iettFrom[line.code])
  if (!direction) return null
  const back = otherDirection(line, direction)
  const today = plannedOn(direction, now.weekday)
  const next = nextPlanned(direction, now.weekday, now.minute)
  const tomorrow = plannedOn(direction, (now.weekday + 1) % 7)[0]
  const notices = noticesOn(line, now.date)
  const marks = [...new Set(today.flatMap((d) => (d.mark ? [d.mark] : [])))].flatMap((m) => (line.marks?.[m] ? [line.marks[m]] : []))

  return (
    <div className={`${card} ${css({ p: "4", display: "flex", flexDirection: "column", gap: "3" })}`}>
      <div className={css({ display: "flex", flexDirection: "column", gap: "1" })}>
        <div className={css({ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "3", _largeText: { flexWrap: "wrap" } })}>
          <h3 className={css({ textStyle: "body-lg", fontWeight: "800" })}>{line.code}</h3>
          <a
            href={line.url}
            target="_blank"
            rel="noreferrer"
            aria-label={t.iettOpen(line.code)}
            className={`${css({ display: "flex", alignItems: "center", gap: "1", flexShrink: "0", textStyle: "label-sm", color: "accent" })} ${tapTarget}`}
          >
            iett.istanbul
            <ExternalLink size={14} aria-hidden />
          </a>
        </div>
        <div className={css({ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3" })}>
          <p className={css({ textStyle: "label-sm", color: "muted", minWidth: "0" })}>
            {titleCase(direction.from)} → {titleCase(towards(line, direction))}
          </p>
          {back && (
            <button type="button" aria-label={t.iettSwap(titleCase(back.from))} className={swap} onClick={() => setPrefs({ iettFrom: { ...iettFrom, [line.code]: back.from } })}>
              <span>
                <ArrowLeftRight size={16} aria-hidden />
              </span>
            </button>
          )}
        </div>
      </div>
      {notices.map((n) => (
        <p key={n} className={hint}>
          <Megaphone size={16} aria-hidden className={css({ flexShrink: "0", mt: "0.5", color: "accent" })} />
          <span>
            <strong className={css({ color: "fg" })}>{t.iettNotice}</strong> {n}
          </span>
        </p>
      ))}
      {next.length > 0 ? (
        <div>
          <h4 className={css({ textStyle: "overline", textTransform: "uppercase", color: "muted", mb: "2" })}>
            {t.iettNext} · {t.dayTypes[dayType(now.weekday)]}
          </h4>
          <ol className={css({ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "2", _largeText: { gridTemplateColumns: "1fr" } })}>
            {next.map((d, i) => (
              <li key={d.minute} className={css({ display: "flex", flexDirection: "column", gap: "0.5" })}>
                <span className={css({ textStyle: "stat-sm", fontVariantNumeric: "tabular-nums", color: i === 0 ? "accent" : "fg" })}>
                  {hhmm(d.minute % (24 * 60))}
                  {d.mark && <span className={mark}>{d.mark}</span>}
                </span>
                <span className={css({ textStyle: "label-sm", color: "muted" })}>{t.shuttleIn(d.in)}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className={hint}>
          {today.length > 0 ? t.iettNoMore : t.iettNoneToday}
          {tomorrow !== undefined && ` ${t.shuttleFirstTomorrow(tomorrow.minute)}`}
        </p>
      )}
      {marks.map((m) => (
        <p key={m} className={caption}>
          {m}
        </p>
      ))}
      {today.length > 0 && (
        <Fold label={t.iettAll(today.length)}>
          <ul className={css({ display: "flex", flexWrap: "wrap", gap: "2" })}>
            {today.map((d) => {
              const gone = d.minute < now.minute
              return (
                <li
                  key={d.minute}
                  className={css({ px: "3", py: "1.5", rounded: "full", bg: "surface-2", textStyle: "label-md", fontVariantNumeric: "tabular-nums", color: gone ? "muted" : "fg", fontWeight: gone ? "500" : "700" })}
                >
                  {hhmm(d.minute % (24 * 60))}
                  {d.mark && <span className={css({ fontWeight: "500", color: "muted" })}> {d.mark}</span>}
                </li>
              )
            })}
          </ul>
        </Fold>
      )}
    </div>
  )
}
