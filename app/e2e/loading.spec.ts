// While a page loads, nothing on it may move once it shows: on a slow network the archive's link on Kampüs went
// up by 223 px when the academic dates came, and a tap in that moment missed it.
import type { Route } from "@playwright/test"
import { expect, settled, test } from "./test.ts"

test.use({ viewport: { width: 390, height: 844 } })

declare global {
  var seen: Map<string, number[]>
}

const DAY = "2026-12-09T12:15:00+03:00"
for (const { name, path, now = DAY, favorites = [] } of [
  { name: "Bugün", path: "/" },
  { name: "Bugün on a day without a menu", path: "/", now: "2026-12-10T12:15:00+03:00" },
  { name: "Bugün in Ramadan", path: "/", now: "2027-02-10T12:15:00+03:00" },
  { name: "Menü", path: "/menu/" },
  { name: "Kampüs", path: "/campus/" },
  { name: "Kampüs in a month without films", path: "/campus/", now: "2027-02-10T12:15:00+03:00" },
  { name: "Diğer", path: "/more/", favorites: ["barbekü soslu tavuk"] },
]) {
  test.describe(name, () => {
    test.use({ now, expected: /\/api\/v2\/\S+\.json$/ }) // days and months the few files here leave out

    test("moves nothing while its files arrive", async ({ page }) => {
      // Every file waits, and the one asked for last comes first: the lower parts before the ones over them.
      const waiting: Route[] = []
      await page.route("**/api/v2/**", (route) => void waiting.push(route))
      await page.addInitScript((favorites) => {
        localStorage.setItem("boun.app:prefs", JSON.stringify({ favorites }))
        globalThis.seen = new Map()
        const look = () => {
          const times: Record<string, number> = {}
          for (const el of document.querySelectorAll("main :is(h1, h2, h3, a, button, p, li, table)")) {
            const { top, height } = el.getBoundingClientRect()
            if (!height || getComputedStyle(el).visibility === "hidden") continue
            const text = `${el.tagName} ${(el.getAttribute("aria-label") ?? el.textContent)!.trim().slice(0, 40)}`
            times[text] = (times[text] ?? 0) + 1
            const key = `${text} #${times[text]}`
            const places = seen.get(key) ?? []
            seen.set(key, places)
            const y = Math.round(top + scrollY)
            if (places.at(-1) !== y) places.push(y)
          }
          requestAnimationFrame(look)
        }
        look()
      }, favorites)
      await page.goto(path)
      await expect(page.locator("main")).toBeVisible()
      for (let quiet = 0; quiet < 8; ) {
        await page.waitForTimeout(50) // all of them within the time a part is waited for (ui/Load.tsx)
        const route = waiting.pop()
        quiet = route ? 0 : quiet + 1
        await route?.continue()
      }
      await settled(page)
      const moved = await page.evaluate(() => [...seen].flatMap(([key, y]) => (Math.max(...y) - Math.min(...y) > 1 ? [`${key}: ${y.join(" → ")}`] : [])))
      expect(moved).toEqual([])
    })
  })
}

// The menu is what the page is for: a side file that never comes may hold it back for a moment only.
test("the menu shows although the announcements hang", async ({ page }) => {
  await page.route("**/api/v2/announcements.json", () => {})
  await page.goto("/")
  await expect(page.getByRole("button", { name: "Tepsiye ekle: Barbekü Soslu Tavuk" }).first()).toBeVisible({ timeout: 4_000 })
})
