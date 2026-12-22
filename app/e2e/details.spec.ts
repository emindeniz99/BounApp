// What a student meets past the first screen, each one a mistake the live site
// had on 2026-12-22.
import { expect, test } from "./test.ts"

test.use({ viewport: { width: 390, height: 844 } })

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
