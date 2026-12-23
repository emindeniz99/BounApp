// The app in a browser whose text is set to twice the usual size (WCAG 1.4.4). No browser has such a
// setting for a page, so the size is given when it starts, which is why this is a file of its own.
import type { Page } from "@playwright/test"
import { expect, settled, test } from "./test.ts"

test.use({
  launchOptions: async ({ browserName, launchOptions }, use) =>
    use(browserName === "firefox" ? { ...launchOptions, firefoxUserPrefs: { "font.size.variable.x-western": 32 } } : { ...launchOptions, args: ["--blink-settings=defaultFontSize=32"] }),
})

/** Text that cannot be read: past the screen's side, cut by its box, or over another text. */
const unreadable = (page: Page) =>
  page.evaluate(() => {
    const found = new Set<string>()
    const seen: { name: string; layer: Element | undefined; left: number; right: number; top: number; bottom: number }[] = []
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const el = node.parentElement!
      const name = node.textContent!.trim().slice(0, 40)
      if (!name || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
      const up: Element[] = []
      for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) up.push(e)
      if (up.some((e) => e.clientWidth === 1)) continue // for screen readers only
      // the bar and a sheet lie over the page on purpose
      const layer = up.find((e) => ["fixed", "sticky"].includes(getComputedStyle(e).position))
      const scrolls = up.findIndex((e) => /auto|scroll/.test(getComputedStyle(e).overflowX))
      const cutting = up.slice(0, scrolls < 0 ? undefined : scrolls).filter((e) => getComputedStyle(e).overflowX === "hidden" || getComputedStyle(e).overflowX === "clip")
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const r of range.getClientRects()) {
        if (r.width < 1) continue
        // the letters: a line's box is taller than they are
        const middle = (r.top + r.bottom) / 2
        const half = parseFloat(getComputedStyle(el).fontSize) * 0.36
        const t = { left: r.left + 1, right: r.right - 1, top: middle - half, bottom: middle + half }
        if (scrolls < 0 && (t.left < 0 || t.right > innerWidth)) found.add(`off the screen: ${name}`)
        for (const e of cutting) {
          const box = e.getBoundingClientRect()
          if (t.left < box.left - 1 || t.right > box.right + 1 || t.top < box.top - 1 || t.bottom > box.bottom + 1) found.add(`cut: ${name}`)
        }
        for (const o of seen) {
          if (o.layer === layer && Math.min(o.right, t.right) - Math.max(o.left, t.left) > 1 && Math.min(o.bottom, t.bottom) - Math.max(o.top, t.top) > 1) found.add(`over each other: ${o.name} | ${name}`)
        }
        seen.push({ name, layer, ...t })
      }
    }
    return [...found]
  })

const SCREENS: Record<string, (page: Page) => Promise<unknown>> = {
  Bugün: (page) => page.goto("/"),
  "the dish ranking": (page) => page.goto("/menu/?view=dishes"),
  "a dish": async (page) => {
    await page.goto("/menu/")
    await page.getByRole("main").getByRole("listitem").getByRole("button").first().click()
    await expect(page.getByRole("dialog")).toBeVisible()
  },
  Kampüs: (page) => page.goto("/campus/"),
  "a film": async (page) => {
    await page.goto("/campus/")
    await page.getByRole("button", { name: /EN SEVDİĞİM/ }).first().click()
    await expect(page.getByRole("dialog")).toBeVisible()
  },
  "SineBU's history": (page) => page.goto("/campus/?view=sinebu-history"),
}

// 320px in English, whose words are the longer ones in the tab bar and the hours table
for (const [lang, width] of [["tr", 390], ["en", 320]] as const) {
  test.describe(`twice the text size at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } })
    for (const [name, open] of Object.entries(SCREENS)) {
      test(`${name} can all be read`, async ({ page }) => {
        await page.addInitScript((lang) => localStorage.setItem("boun.app:prefs", JSON.stringify({ lang })), lang)
        await open(page)
        await settled(page)
        // the app's text follows the browser's: the tab bar's 12px is 24px
        await expect(page.locator("nav a").first()).toHaveCSS("font-size", "24px")
        expect(await unreadable(page)).toEqual([])
      })
    }
  })
}
