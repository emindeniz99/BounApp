// What a student meets past the first screen, each one a mistake the live site
// had on 2026-12-22.
import AxeBuilder from "@axe-core/playwright"
import type { Locator } from "@playwright/test"
import { expect, test } from "./test.ts"

test.use({ viewport: { width: 390, height: 844 } })

const box = async (it: Locator) => (await it.boundingBox())!

// The check was white on a white circle, so a photo gave no sign of the tray.
test("a dish on the tray looks the same on its photo as in the list", async ({ page }) => {
  await page.goto("/")
  const circle = page.getByRole("button", { name: "Tepsiye ekle: Barbekü Soslu Tavuk" }).first().locator("span")
  const look = () => circle.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color])
  await circle.click()
  const inList = await look()
  await page.getByRole("button", { name: "Fotoğraflı göster" }).first().click()
  expect(await look()).toEqual(inList)
  expect(inList[0]).not.toBe(inList[1])
})

// A shared link and a reload open /menu/, while the tab itself links to /menu.
for (const [path, tab] of [["/", "Bugün"], ["/menu/", "Menü"], ["/campus/", "Kampüs"], ["/more/", "Diğer"]] as const) {
  test(`${path} marks its tab, and only that one`, async ({ page }) => {
    const marked = page.locator("nav [aria-current=page]")
    await page.goto(path)
    await expect(marked).toHaveText([tab])
    await page.getByRole("navigation").getByRole("link", { name: tab }).click()
    await expect(marked).toHaveText([tab])
  })
}

// The link is 16px tall, the only one on the site under WCAG's 24px (2.5.8).
test("the weather's source is easy to tap", async ({ page }) => {
  await page.goto("/")
  const link = page.getByRole("link", { name: /Open-Meteo/ })
  await link.evaluate((el) => el.scrollIntoView({ block: "center" }))
  const { x, y, height } = await box(link)
  for (const at of [y - 13, y + height + 13]) {
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("a")?.href, [x + 20, at])).toBe("https://open-meteo.com/")
  }
})

// Lunch's and dinner's take-away were two regions with one name.
test("a screen reader can tell the menu page's regions apart", async ({ page }) => {
  await page.goto("/menu/")
  await expect(page.getByRole("heading", { name: "Paket menü" })).toHaveCount(2)
  const { violations } = await new AxeBuilder({ page }).withRules(["landmark-unique"]).analyze()
  expect(violations.flatMap((v) => v.nodes.map((n) => n.target.join(" ")))).toEqual([])
})

// The search was lost on a reload and on the way back from the history page.
test("a SineBU archive search is in the address, as Menü's is", async ({ page }) => {
  await page.goto("/campus/")
  await page.getByRole("link", { name: "Arşiv: geçmiş programlar" }).click()
  await page.getByRole("searchbox").fill("sevdiğim")
  const found = page.getByRole("button", { name: /^EN SEVDİĞİM/ })
  await expect(found).toBeVisible()
  await expect(page).toHaveURL(/q=sevdi/)
  await page.reload()
  await expect(page.getByRole("searchbox")).toHaveValue("sevdiğim")
  await expect(found).toBeVisible()
  await page.getByRole("button", { name: "Kampüs, Geri" }).click()
  await expect(page).toHaveURL(/\/campus\/?$/)
  await page.goForward()
  await expect(page.getByRole("searchbox")).toHaveValue("sevdiğim") // one step back, not a new page
})

// A common word finds about 100 dishes, and the list stopped at 30 without a word.
test("a dish search says how many it found, and shows them all", async ({ page }) => {
  await page.goto("/menu/?view=dishes&q=e")
  const rows = page.getByRole("main").getByRole("listitem")
  await expect(rows).toHaveCount(30)
  const more = page.getByRole("button", { name: /^Tümünü göster \(\d+\)$/ })
  const found = Number((await more.textContent())!.match(/\d+/)![0])
  await more.click()
  await expect(rows).toHaveCount(found)
  await page.getByRole("button", { name: "Daha az göster" }).click()
  await expect(rows).toHaveCount(30)
})
