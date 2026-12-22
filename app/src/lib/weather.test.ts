// The weather card is a nicety: it must never show a wrong number or
// hammer a free service. So a malformed answer shows nothing, and an
// answer under 30 minutes old is reused instead of fetched again.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { COORDS } from "./coords"
import { forecastUrl, parse, sky, weather } from "./weather"

// The shape and values of a real answer for Güney (2026-12-07 15:15), trimmed.
const ANSWER = {
  latitude: 41.079758,
  longitude: 29.04134,
  timezone: "Europe/Istanbul",
  current_units: { time: "iso8601", interval: "seconds", temperature_2m: "°C", weather_code: "wmo code", is_day: "" },
  current: { time: "2026-12-07T15:15", interval: 900, temperature_2m: 2.1, weather_code: 3, is_day: 1 },
  daily_units: { time: "iso8601", temperature_2m_max: "°C", temperature_2m_min: "°C", precipitation_probability_max: "%" },
  daily: { time: ["2026-12-07"], temperature_2m_max: [2.5], temperature_2m_min: [1.2], precipitation_probability_max: [80] },
}

describe("parse", () => {
  test("reads the current temperature and the day's high, low and rain chance", () => {
    expect(parse(ANSWER, 1)).toEqual({ at: 1, temp: 2.1, code: 3, day: true, high: 2.5, low: 1.2, rain: 80 })
  })

  test("a day without a rain chance still shows the rest", () => {
    const answer = { ...ANSWER, daily: { ...ANSWER.daily, precipitation_probability_max: [null] } }
    expect(parse(answer, 1)?.rain).toBeNull()
  })

  test.each([null, {}, { error: true, reason: "Daily API request limit exceeded." }, { ...ANSWER, current: { temperature_2m: "2" } }])(
    "anything else is nothing: %j",
    (json) => {
      expect(parse(json, 1)).toBeNull()
    },
  )
})

test("asks for the campus's own coordinates in Istanbul time", () => {
  const url = new URL(forecastUrl("kilyos"))
  expect(url.origin).toBe("https://api.open-meteo.com")
  expect(url.searchParams.get("latitude")).toBe(String(COORDS.kilyos[0]))
  expect(url.searchParams.get("timezone")).toBe("Europe/Istanbul")
})

test("weather codes fall into the groups the card names", () => {
  expect([0, 2, 3, 45, 53, 63, 81, 73, 95].map(sky)).toEqual(["clear", "partly", "cloudy", "fog", "drizzle", "rain", "rain", "snow", "storm"])
})

describe("weather", () => {
  const store = new Map<string, string>()
  const fetch = vi.fn()
  beforeEach(() => {
    store.clear()
    fetch.mockReset()
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
    vi.stubGlobal("fetch", fetch)
  })
  afterEach(() => vi.unstubAllGlobals())

  const minutes = (n: number) => n * 60_000

  test("fetches once, then reuses the answer for 30 minutes per campus", async () => {
    fetch.mockResolvedValue(new Response(JSON.stringify(ANSWER)))
    expect((await weather("guney", 0))?.temp).toBe(2.1)
    expect((await weather("guney", minutes(29)))?.temp).toBe(2.1)
    expect(fetch).toHaveBeenCalledTimes(1)
    await weather("kuzey", minutes(29))
    expect(fetch).toHaveBeenCalledTimes(2)
    await weather("guney", minutes(30))
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  test("an error, a refusal or no network gives nothing", async () => {
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ error: true, reason: "Daily API request limit exceeded." }), { status: 429 }))
    expect(await weather("guney", 0)).toBeNull()
    fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    expect(await weather("guney", minutes(10))).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(store.size).toBe(0)
  })

  // An open tab asks again every few minutes and whenever it is shown; none of
  // that may reach a free service that has just said "too many requests".
  test("after a refusal Open-Meteo is left alone for ten minutes; a phone without network may ask at once", async () => {
    const start = minutes(1000)
    fetch.mockResolvedValue(new Response("", { status: 429 }))
    expect(await weather("guney", start)).toBeNull()
    expect(await weather("guney", start + minutes(9))).toBeNull()
    expect(await weather("kuzey", start + minutes(9))).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
    fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    expect(await weather("guney", start + minutes(10))).toBeNull()
    fetch.mockResolvedValue(new Response(JSON.stringify(ANSWER)))
    expect((await weather("guney", start + minutes(10)))?.temp).toBe(2.1)
  })
})
