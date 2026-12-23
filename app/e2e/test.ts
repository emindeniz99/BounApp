// Playwright's test with the app's outside world fixed: the clock, the data
// (server.ts) and the weather. No request leaves the machine, and a test fails
// when the page logs an error, throws, or asks for a file that is not there.
import { type Page, test as base, expect } from "@playwright/test"

// api/ holds a few files of /api/v2 as published in December 2026, cut down to
// the days the tests open. The event is made up, as the calendar had none, and
// so is the one source in status.json that missed a run.
/** Wednesday, during lunch; SineBU has films that evening. */
const NOW = "2026-12-09T12:15:00+03:00"
const WEATHER = {
  current: { temperature_2m: 11.4, weather_code: 61, is_day: 1 },
  daily: { temperature_2m_max: [13.2], temperature_2m_min: [7.9], precipitation_probability_max: [70] },
}

export const test = base.extend<{ expected: RegExp; now: string; page: Page }>({
  /** Errors that are a normal part of the test. SineBU publishes a month at a time, so next month's 404 always is. */
  expected: [/\/api\/v2\/cinema\/2027-01\.json$/, { option: true }],
  /** The phone's clock, which stands still. */
  now: [NOW, { option: true }],
  page: async ({ page, context, baseURL, expected, now }, use) => {
    const problems: string[] = []
    const problem = (text: string) => void (expected.test(text) || problems.push(text))
    page.on("pageerror", (err) => problem(`page error: ${err.message}`))
    page.on("console", (msg) => msg.type() === "error" && problem(`console error: ${msg.text()} ${msg.location().url}`))
    // Only Date: page.clock also empties performance.getEntriesByType, which
    // main.tsx reads to keep the first visit's data for offline use.
    await page.addInitScript((now) => {
      // Firefox hands a logged error to the test as an object without its words
      const { error } = console
      console.error = (...args) => error.apply(console, args.map((arg) => (arg instanceof Error ? String(arg) : arg)))
      const Real = Date
      globalThis.Date = new Proxy(Real, {
        construct: (target, args) => (args.length ? Reflect.construct(target, args) : new Real(now)),
        get: (target, key) => (key === "now" ? () => now : Reflect.get(target, key)),
      })
    }, Date.parse(now))
    // on the context, so a service worker's requests pass here as well
    await context.route(
      (url) => url.origin !== baseURL,
      (route) => {
        const url = new URL(route.request().url())
        if (url.hostname === "api.open-meteo.com") return route.fulfill({ json: WEATHER, headers: { "access-control-allow-origin": "*" } })
        problem(`request to another host: ${url.href}`)
        return route.abort()
      },
    )
    await use(page)
    expect(problems).toEqual([])
  },
})

export { expect }

/** No answer from the network from now on, for the page and for its service worker. Firefox under
 * Playwright's setOffline refuses a page before asking the worker, so here the server hangs up instead. */
export const goOffline = (page: Page) => page.context().addCookies([{ name: "offline", value: "1", url: page.url() }])

/** What fetch() says without a network: Chromium, Firefox, WebKit. */
export const NO_NETWORK = "Failed to fetch|NetworkError when attempting|Load failed"

/** Waits until nothing on the page is loading or moving. */
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle") // parts without a skeleton show nothing while they load
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0)
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
}
