// Playwright's test with the app's outside world fixed: the clock, the data
// and the weather. No request leaves the machine, and a test fails when the
// page logs an error, throws, or asks for something that has no fixture.
import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { type Page, test as base, expect } from "@playwright/test"

// api/ holds a few files of /api/v2 as published in December 2026, cut down to
// the days the tests open. The event is made up: the calendar had none.
const API = fileURLToPath(new URL("./api/", import.meta.url))
/** Wednesday, during lunch; SineBU has films that evening. */
export const NOW = "2026-12-09T12:15:00+03:00"
// SineBU publishes a month at a time, so next month's 404 is a normal answer.
const NOT_YET = "/api/v2/cinema/2027-01.json"
const WEATHER = {
  current: { temperature_2m: 11.4, weather_code: 61, is_day: 1 },
  daily: { temperature_2m_max: [13.2], temperature_2m_min: [7.9], precipitation_probability_max: [70] },
}

export const test = base.extend<{ page: Page }>({
  page: async ({ page, baseURL }, use) => {
    const problems: string[] = []
    page.on("pageerror", (err) => problems.push(`page error: ${err.message}`))
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.location().url.endsWith(NOT_YET)) problems.push(`console error: ${msg.text()} ${msg.location().url}`)
    })
    await page.clock.setFixedTime(NOW)
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url())
      if (url.hostname === "api.open-meteo.com") return route.fulfill({ json: WEATHER, headers: { "access-control-allow-origin": "*" } })
      if (url.origin !== baseURL) {
        problems.push(`request to another host: ${url.href}`)
        return route.abort()
      }
      if (!url.pathname.startsWith("/api/v2/")) return route.continue() // the build itself
      const file = API + url.pathname.slice("/api/v2/".length)
      if (existsSync(file)) return route.fulfill({ path: file })
      if (url.pathname !== NOT_YET) problems.push(`no fixture for ${url.pathname}`)
      return route.fulfill({ status: 404 })
    })
    await use(page)
    expect(problems).toEqual([])
  },
})

export { expect }

/** Waits until nothing on the page is loading or moving. */
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle") // parts without a skeleton show nothing while they load
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0)
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
}
