// A small card on Bugün: the weather on the student's campus now, and the
// day's high, low and chance of rain. Until the answer comes an empty card
// of the same height holds its place, so nothing below moves; when none
// comes the card goes. Asked again while the tab stays open; the last
// reading stays for up to two hours when no newer one comes.
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, Moon, Sun } from "lucide-react"
import { useEffect, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type CampusId, campus } from "../lib/hours"
import { usePrefs } from "../lib/prefs"
import { CREDIT_URL, MAX_SHOWN, type Sky, type Weather as W, sky, weather } from "../lib/weather"
import { tapTarget } from "./target"

const ICONS: Record<Sky, typeof Sun> = { clear: Sun, partly: CloudSun, cloudy: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: CloudSnow, storm: CloudLightning }
const NIGHT: Partial<Record<Sky, typeof Sun>> = { clear: Moon, partly: CloudMoon }

/** What the empty card is laid out with: ordinary values, so its lines break as the real ones do. */
const SAMPLE: W = { at: 0, temp: 12, code: 3, day: true, high: 14, low: 10, rain: 20 }
/** An answer this late is not waited for: it still shows, should it come. */
const PATIENCE = 5_000

export function Weather() {
  const t = useStrings()
  const prefs = usePrefs()
  const c = campus(prefs.campus)
  const [shown, setShown] = useState<{ campus: CampusId; w: W } | null>(null)
  const [without, setWithout] = useState<CampusId | null>(null)

  useEffect(() => {
    let live = true
    // weather() goes to Open-Meteo only when the reading kept on the phone is over 30 minutes old
    const ask = () => {
      if (document.visibilityState !== "hidden") void weather(c.id).then((w) => live && (w ? setShown({ campus: c.id, w }) : setWithout(c.id)))
    }
    ask()
    const id = setInterval(ask, 5 * 60_000)
    const late = setTimeout(() => setWithout(c.id), PATIENCE)
    document.addEventListener("visibilitychange", ask)
    return () => {
      live = false
      clearInterval(id)
      clearTimeout(late)
      document.removeEventListener("visibilitychange", ask)
    }
  }, [c.id])

  const reading = shown?.campus === c.id ? shown.w : null
  if (reading ? Date.now() - reading.at > MAX_SHOWN : without === c.id) return null
  const w = reading ?? SAMPLE
  const s = sky(w.code)
  const Icon = (!w.day && NIGHT[s]) || ICONS[s]
  const r = Math.round
  return (
    <section
      aria-label={t.weatherLabel}
      aria-busy={!reading}
      className={css({ bg: "surface", rounded: "xl", boxShadow: "card", p: "4", display: "flex", flexDirection: "column", gap: "2", "&[aria-busy=true]": { bg: "surface-2", boxShadow: "none", animation: "pulse 1.4s ease-in-out infinite", "& > *": { visibility: "hidden" } } })}
    >
      <div className={css({ display: "flex", alignItems: "center", gap: "3", _largeText: { flexWrap: "wrap" } })}>
        <span className={css({ display: "grid", placeItems: "center", width: "38px", height: "38px", flexShrink: "0", rounded: "md", bg: "accent-soft", color: "accent" })}>
          <Icon size={19} aria-hidden />
        </span>
        <span className={css({ textStyle: "stat-sm", fontVariantNumeric: "tabular-nums" })}>{r(w.temp)}°</span>
        <span className={css({ flex: "1", minWidth: "0", _largeText: { flexBasis: "100%" } })}>
          <span className={css({ display: "block", textStyle: "label-md", fontWeight: "600" })}>
            {c.name[prefs.lang]} · {t.sky[s]}
          </span>
          <span className={css({ display: "block", textStyle: "label-sm", color: "muted", fontVariantNumeric: "tabular-nums" })}>
            {/* a line breaks at a dot, never between a word and its number */}
            {t.highLow(r(w.high), r(w.low)).split(" · ").map((part) => part.replaceAll(" ", "\u00a0")).join(" · ")}
            {w.rain !== null && (
              <>
                {" · "}
                <span className={css({ whiteSpace: "nowrap" })}>{t.rainChance(r(w.rain))}</span>
              </>
            )}
          </span>
        </span>
      </div>
      <a href={CREDIT_URL} target="_blank" rel="noreferrer" className={`${css({ alignSelf: "flex-end", textStyle: "caption", color: "muted" })} ${tapTarget}`}>
        {t.weatherCredit}
      </a>
    </section>
  )
}
