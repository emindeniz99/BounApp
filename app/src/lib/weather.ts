// The weather on the student's campus, from Open-Meteo (open-meteo.com: no
// key, CORS open, data under CC BY 4.0, so the card credits it). Read from
// the browser, kept on the phone for 30 minutes.
import { COORDS } from "./coords"
import type { CampusId } from "./hours"

export const CREDIT_URL = "https://open-meteo.com/"
const MAX_AGE = 30 * 60 * 1000
/** After this a reading no longer says what the weather is now, so the card goes. */
export const MAX_SHOWN = 2 * 60 * 60 * 1000
/** Open-Meteo is free: when it refuses or fails, it is left alone this long. */
const HOLD = 10 * 60 * 1000
let holdUntil = 0

export type Weather = {
  /** When it was fetched, ms since 1970. */
  at: number
  temp: number
  /** WMO weather code. */
  code: number
  day: boolean
  high: number
  low: number
  /** The day's highest chance of rain, percent; null when the model gives none. */
  rain: number | null
}

export function forecastUrl(campus: CampusId): string {
  const [lat, lon] = COORDS[campus]
  const q = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: "temperature_2m,weather_code,is_day",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "Europe/Istanbul",
    forecast_days: "1",
  })
  return `https://api.open-meteo.com/v1/forecast?${q}`
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x)

/** The fields the card shows, or null when the answer is not the shape asked for. */
export function parse(json: unknown, at: number): Weather | null {
  const j = json as { current?: Record<string, unknown>; daily?: Record<string, unknown[] | undefined> } | null
  const c = j?.current
  const d = j?.daily
  const high = d?.temperature_2m_max?.[0]
  const low = d?.temperature_2m_min?.[0]
  const rain = d?.precipitation_probability_max?.[0]
  if (!c || !num(c.temperature_2m) || !num(c.weather_code) || !num(high) || !num(low)) return null
  return { at, temp: c.temperature_2m, code: c.weather_code, day: c.is_day !== 0, high, low, rain: num(rain) ? rain : null }
}

export type Sky = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm"

/** WMO weather codes, as Open-Meteo documents them, in the groups the card names. */
export function sky(code: number): Sky {
  if (code <= 0) return "clear"
  if (code <= 2) return "partly"
  if (code === 3) return "cloudy"
  if (code === 45 || code === 48) return "fog"
  if (code >= 51 && code <= 57) return "drizzle"
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow"
  if (code >= 95) return "storm"
  return "rain" // 61-67, 80-82
}

const cacheKey = (campus: CampusId) => `boun.app:weather:${campus}`

function cached(campus: CampusId, now: number): Weather | null {
  try {
    const w = JSON.parse(localStorage.getItem(cacheKey(campus)) ?? "null") as Weather | null
    return w && now - w.at < MAX_AGE && now >= w.at ? w : null
  } catch {
    return null
  }
}

/** The campus's weather: from the phone if under 30 minutes old, else from Open-Meteo. Null on any failure. */
export async function weather(campus: CampusId, now = Date.now()): Promise<Weather | null> {
  const hit = cached(campus, now)
  if (hit) return hit
  if (now < holdUntil) return null
  try {
    const res = await fetch(forecastUrl(campus))
    if (!res.ok) {
      holdUntil = now + HOLD
      return null
    }
    const w = parse(await res.json(), now)
    if (w) {
      try {
        localStorage.setItem(cacheKey(campus), JSON.stringify(w))
      } catch {
        // no room: fetch again next time
      }
    }
    return w
  } catch {
    return null
  }
}
