// /status/, opened from Diğer: are the menus up to date, when was the data
// last updated, and does each source work. For a student, so no error text
// (status.json and the run log have it).
import { ChevronLeft, CircleAlert, CircleCheck, Hourglass, RefreshCw } from "lucide-react"
import { use, useEffect } from "react"
import { useLocation, useNavigate } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { status } from "../lib/api"
import { istanbul, longDate } from "../lib/dates"
import { hhmm } from "../lib/hours"
import { usePrefs } from "../lib/prefs"
import { type SourceState, listed, minutesSince, noMenuAhead, runsMissed, stateOf, verdictOf } from "../lib/status"
import { useNow } from "../lib/useNow"
import { Load, Skeleton, hint } from "../ui/Load"
import { card } from "../ui/Meal"
import { tapTarget } from "../ui/target"

const ICONS: Record<SourceState, typeof CircleCheck> = { ok: CircleCheck, unpublished: Hourglass, missed: RefreshCw, failing: CircleAlert }
const iconColor: Record<SourceState, string> = { ok: css({ color: "accent" }), unpublished: css({ color: "muted" }), missed: css({ color: "muted" }), failing: css({ color: "fg" }) }

export function Status() {
  const t = useStrings()
  const navigate = useNavigate()
  const state = useLocation().state as { fromMore?: boolean } | null
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  // As the SineBU archive's: one step back when Diğer opened the page, so the
  // phone's back gesture agrees; otherwise (a shared link) to Diğer itself.
  const back = () => (state?.fromMore ? navigate(-1) : navigate("/more", { replace: true }))

  return (
    <div className={css({ display: "flex", flexDirection: "column", gap: "4", pb: "6" })}>
      <button type="button" onClick={back} aria-label={`${t.tabs.more}, ${t.back}`} className={`${css({ display: "flex", alignItems: "center", gap: "1", alignSelf: "flex-start", minHeight: "36px", ml: "-1.5", pr: "2", textStyle: "label-md", fontWeight: "600", color: "accent" })} ${tapTarget}`}>
        <ChevronLeft size={20} aria-hidden />
        {t.tabs.more}
      </button>
      <h1 className={css({ textStyle: "headline-md" })}>{t.statusTitle}</h1>
      <Load skeleton={<Skeleton height="640px" />}>
        <DataStatus />
      </Load>
    </div>
  )
}

export function DataStatus() {
  const t = useStrings()
  const { lang } = usePrefs()
  const now = useNow()
  const ahead = noMenuAhead(now.date) // asked for together with status.json, not after it
  const s = use(status())
  const noMenu = use(ahead)
  if (!s) return <p className={hint}>{t.statusMissing}</p>
  const run = istanbul(new Date(s.run_at))
  const verdict = verdictOf(s, noMenu, now)
  const Answer = verdict === "current" ? CircleCheck : CircleAlert
  const sources = listed(s.sources)

  return (
    <>
      <div className={`${card} ${css({ p: "4", display: "flex", alignItems: "flex-start", gap: "3" })}`}>
        <Answer size={24} aria-hidden className={css({ flexShrink: "0", color: "accent" })} />
        <div className={css({ display: "flex", flexDirection: "column", gap: "1" })}>
          <p className={css({ textStyle: "title-md" })}>{t.statusVerdict[verdict]}</p>
          <p className={css({ textStyle: "label-md", fontWeight: "500", color: "muted" })}>
            {t.lastUpdate(`${longDate(run.date, lang)}, ${hhmm(run.minute)}`, t.ago(minutesSince(s.run_at, now)).replaceAll(" ", "\u00a0"))}
          </p>
        </div>
      </div>

      <section className={css({ display: "flex", flexDirection: "column", gap: "3", mt: "2" })}>
        <h2 className={css({ textStyle: "title-md" })}>{t.sourcesTitle}</h2>
        {sources.some(([, src]) => ["missed", "failing"].includes(stateOf(src))) && <p className={hint}>{t.sourcesNote}</p>}
        <ul className={card}>
          {sources.map(([key, src]) => {
            const state = stateOf(src)
            const Icon = ICONS[state]
            return (
              <li key={key} className={css({ display: "flex", alignItems: "center", gap: "3", mx: "4", py: "2", minHeight: "54px", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })}>
                <Icon size={18} aria-hidden className={`${css({ flexShrink: "0" })} ${iconColor[state]}`} />
                <span className={css({ display: "flex", flexDirection: "column", minWidth: "0" })}>
                  <span className={css({ textStyle: "body-md", fontWeight: "600", overflowWrap: "anywhere" })}>{t.sources[key] ?? t.otherSource(src.url && new URL(src.url).hostname)}</span>
                  <span className={css({ textStyle: "label-sm", color: "muted" })}>
                    {state === "ok" ? t.sourceOk : state === "unpublished" ? t.sourceUnpublished : t[state === "missed" ? "sourceMissed" : "sourceFailing"](runsMissed(src), t.lasting(minutesSince(src.failing_since ?? s.run_at, now)))}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
        {s.run_url && (
          <a href={s.run_url} target="_blank" rel="noreferrer" className={css({ textStyle: "label-md", fontWeight: "600", color: "accent", alignSelf: "flex-start", minHeight: "44px", display: "flex", alignItems: "center" })}>
            {t.runLog}
          </a>
        )}
      </section>
    </>
  )
}
