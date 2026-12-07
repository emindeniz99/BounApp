// A small card on Bugün: the weather on the student's campus now, and the
// day's high, low and chance of rain. Shows nothing until the answer comes,
// and nothing if it does not.
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, Moon, Sun } from "lucide-react"
import { useEffect, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type CampusId, campus } from "../lib/hours"
import { usePrefs } from "../lib/prefs"
import { CREDIT_URL, type Sky, type Weather as W, sky, weather } from "../lib/weather"

const ICONS: Record<Sky, typeof Sun> = { clear: Sun, partly: CloudSun, cloudy: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: CloudSnow, storm: CloudLightning }
const NIGHT: Partial<Record<Sky, typeof Sun>> = { clear: Moon, partly: CloudMoon }

export function Weather() {
  const t = useStrings()
  const prefs = usePrefs()
  const c = campus(prefs.campus)
  const [shown, setShown] = useState<{ campus: CampusId; w: W } | null>(null)

  useEffect(() => {
    let live = true
    weather(c.id).then((w) => live && setShown(w ? { campus: c.id, w } : null))
    return () => {
      live = false
    }
  }, [c.id])

  if (!shown || shown.campus !== c.id) return null
  const { w } = shown
  const s = sky(w.code)
  const Icon = (!w.day && NIGHT[s]) || ICONS[s]
  const r = Math.round
  return (
    <section aria-label={t.weatherLabel} className={css({ bg: "surface", rounded: "xl", boxShadow: "card", p: "4", display: "flex", flexDirection: "column", gap: "2" })}>
      <div className={css({ display: "flex", alignItems: "center", gap: "3" })}>
        <span className={css({ display: "grid", placeItems: "center", width: "38px", height: "38px", flexShrink: "0", rounded: "md", bg: "accent-soft", color: "accent" })}>
          <Icon size={19} aria-hidden />
        </span>
        <span className={css({ textStyle: "stat-sm", fontVariantNumeric: "tabular-nums" })}>{r(w.temp)}°</span>
        <span className={css({ flex: "1", minWidth: "0" })}>
          <span className={css({ display: "block", textStyle: "label-md", fontWeight: "600" })}>
            {c.name[prefs.lang]} · {t.sky[s]}
          </span>
          <span className={css({ display: "block", textStyle: "label-sm", color: "muted", fontVariantNumeric: "tabular-nums" })}>
            {/* each part on one line; a narrow screen breaks between them */}
            <span className={css({ whiteSpace: "nowrap" })}>{t.highLow(r(w.high), r(w.low))}</span>
            {w.rain !== null && (
              <>
                {" · "}
                <span className={css({ whiteSpace: "nowrap" })}>{t.rainChance(r(w.rain))}</span>
              </>
            )}
          </span>
        </span>
      </div>
      <a href={CREDIT_URL} target="_blank" rel="noreferrer" className={css({ alignSelf: "flex-end", textStyle: "caption", color: "muted" })}>
        {t.weatherCredit}
      </a>
    </section>
  )
}
