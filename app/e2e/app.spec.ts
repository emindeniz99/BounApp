import AxeBuilder from "@axe-core/playwright"
import type { Page } from "@playwright/test"
import { TABS } from "../src/routes.ts"
import { expect, settled, test } from "./test.ts"

const PHONE = { width: 390, height: 844 }
const DESKTOP = { width: 1280, height: 800 }
// Text each tab shows only once it is there: from its data, or for Diğer, which
// may read none, from its links.
const LOADED = { today: "Barbekü Soslu Tavuk", menu: "Barbekü Soslu Tavuk", campus: "Deneme etkinliği", more: "Açık veri" } as const

// The price history's rows show "Eyl 2024" and are named "Eylül 2024: 30 ₺"
// for screen readers (Prices.test.ts), which WCAG 2.5.3 counts as a mismatch.
const KNOWN = /^label-content-name-mismatch: a\[aria-label=".* ₺/

const dish = (page: Page) => page.getByRole("button", { name: "Barbekü Soslu Tavuk" }).first()

/** What reaches past the screen's sides, except inside a row that scrolls by
 * itself. The page clips its sides (panda.config.ts), so such content does not
 * make it scroll sideways any more: it is cut off, which this finds. */
const cutOff = (page: Page) =>
  page.evaluate(() => {
    const scrolls = (el: Element | null): boolean => el !== null && el !== document.body && (getComputedStyle(el).overflowX !== "visible" || scrolls(el.parentElement))
    return [...document.querySelectorAll("#root *")]
      .filter((el) => {
        const { left, right, width } = el.getBoundingClientRect()
        return width > 0 && (left < 0 || right > document.documentElement.clientWidth) && !scrolls(el.parentElement)
      })
      .map((el) => `<${el.tagName.toLowerCase()}> ${el.textContent?.slice(0, 40)}`)
  })

for (const [size, viewport] of Object.entries({ phone: PHONE, desktop: DESKTOP })) {
  test.describe(size, () => {
    test.use({ viewport })
    for (const { key, path } of TABS) {
      test(`${key} opens and fits the ${size}`, async ({ page }) => {
        await page.goto(`/${path && `${path}/`}`)
        await expect(page.getByRole("main")).toContainText(LOADED[key])
        await settled(page)
        expect(await cutOff(page)).toEqual([])
      })
    }
  })
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ viewport: PHONE, colorScheme })

    const audit = async (page: Page) => {
      await settled(page)
      await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme)
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()
      const bad = violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`))
        .filter((problem) => !KNOWN.test(problem))
      expect(bad).toEqual([])
    }

    for (const { key, path } of TABS) {
      test(`${key} has no serious accessibility problem in ${colorScheme}`, async ({ page }) => {
        await page.goto(`/${path && `${path}/`}`)
        await expect(page.getByRole("main")).toContainText(LOADED[key])
        await audit(page)
      })
    }

    test(`the dish sheet has no serious accessibility problem in ${colorScheme}`, async ({ page }) => {
      await page.goto("/")
      await dish(page).click()
      await expect(page.getByRole("dialog")).toBeVisible()
      await audit(page)
    })
  })
}

test.describe("on a phone", () => {
  test.use({ viewport: PHONE })

  // A keyboard or screen reader user must not end up behind the open sheet,
  // and must come back to the dish they opened.
  test("the dish sheet keeps the focus inside and closes with Escape", async ({ page }) => {
    await page.goto("/")
    await dish(page).click()
    const sheet = page.getByRole("dialog", { name: "Barbekü Soslu Tavuk" })
    await expect(sheet).toBeVisible()
    await settled(page)
    const stops = await sheet.locator("a[href], button").count()
    expect(stops).toBeGreaterThan(1)
    for (const key of ["Tab", "Shift+Tab"]) {
      // once around and past the end
      for (let i = 0; i <= stops; i++) {
        await page.keyboard.press(key)
        await expect(sheet.locator(":focus")).toHaveCount(1)
      }
    }
    await page.keyboard.press("Escape")
    await expect(sheet).toBeHidden()
    await expect(dish(page)).toBeFocused()
  })

  test("the language switch turns the page to English and stays", async ({ page }) => {
    await page.goto("/")
    await expect(page.getByRole("link", { name: "Bugün" })).toBeVisible()
    await page.getByRole("button", { name: "Switch to English" }).click()
    const english = async () => {
      await expect(page.getByRole("link", { name: "Today" })).toBeVisible()
      await expect(page.locator("html")).toHaveAttribute("lang", "en")
      await expect(page.getByRole("main")).toContainText("Barbecue")
    }
    await english()
    await page.reload()
    await english()
  })

  // Shared links to a day must keep working, for a day outside the strip too.
  test("a past day opens by its link", async ({ page }) => {
    await page.goto("/menu/?date=2025-12-09")
    await expect(page.getByRole("heading", { name: "9 Aralık 2025" })).toBeVisible()
    await expect(page.getByRole("main")).toContainText("Macar Gulaş")
    await expect(page.getByRole("main")).not.toContainText("Barbekü Soslu Tavuk")
  })
})
