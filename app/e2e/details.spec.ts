// What a student meets past the first screen, each one a mistake the live site
// had on 2026-12-22.
import AxeBuilder from "@axe-core/playwright"
import type { Locator, Page } from "@playwright/test"
import { NO_NETWORK, expect, goOffline, settled, test } from "./test.ts"

test.use({ viewport: { width: 390, height: 844 } })

const box = async (it: Locator) => (await it.boundingBox())!
const focused = (page: Page) => page.locator(":focus")

// The check was white on a white circle, so a photo gave no sign of the tray.
test("a dish on the tray looks the same on its photo as in the list", async ({ page }) => {
  await page.goto("/")
  const button = page.getByRole("button", { name: "Tepsiye ekle: Barbekü Soslu Tavuk" }).first()
  const circle = button.locator("span")
  const look = () => circle.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color])
  await circle.click()
  await expect(button).toHaveAttribute("aria-pressed", "true")
  await settled(page) // with less motion a colour still changes over 0.01ms (panda.config.ts), and look() does not wait
  const inList = await look()
  await page.getByRole("button", { name: "Fotoğraflı göster" }).first().click()
  await expect(button).toHaveAttribute("data-on-photo", "")
  await settled(page)
  expect(await look()).toEqual(inList)
  expect(inList[0]).not.toBe(inList[1])
})

// "overflow: hidden" still scrolls when the browser brings the button into view, and the photo slid left with it.
test("a photo tile stays put when its tray button is used", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Fotoğraflı göster" }).first().click()
  const button = page.getByRole("button", { name: "Tepsiye ekle: Barbekü Soslu Tavuk" }).first()
  await button.evaluate((el) => el.scrollIntoView({ inline: "nearest" }))
  await button.click()
  const tile = page.locator("li", { has: button }).last()
  expect(await tile.evaluate((el) => [el, ...el.querySelectorAll("*")].map((e) => e.scrollLeft).filter(Boolean))).toEqual([])
})

// The button was in the header, under the photo, and scrolled away with it: a
// long sheet had to be scrolled back up to be closed.
test("the dish sheet can be closed from its end", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 }) // so that the sheet scrolls well past its header
  await page.goto("/")
  await page.getByRole("button", { name: "Barbekü Soslu Tavuk" }).first().click()
  const sheet = page.getByRole("dialog")
  await settled(page)
  const top = (await box(sheet)).y
  await sheet.evaluate((el) => (el.scrollTop = el.scrollHeight))
  expect(await sheet.evaluate((el) => el.scrollTop)).toBeGreaterThan(200)
  const close = sheet.getByRole("button", { name: "Kapat" })
  const { x, y, width, height } = await box(close)
  expect(y).toBeGreaterThanOrEqual(top)
  expect(await close.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x!, y!)), [x + width / 2, y + height / 2])).toBe(true)
  await close.click()
  await expect(sheet).toBeHidden()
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

test.describe("with motion", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } })

  // The picture of the tab that fades out took the tap, so a quick second one was lost.
  test("a tab tapped while another one opens is not lost", async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "without a graphics card WebKit draws the fade for seconds (playwright.config.ts)")
    await page.goto("/")
    const tab = (name: string) => page.getByRole("navigation").getByRole("link", { name })
    for (const name of ["Menü", "Kampüs", "Bugün"]) await tab(name).click() // their code is here now
    await settled(page)
    const { x, y } = await box(tab("Kampüs"))
    await tab("Menü").click()
    await page.waitForFunction(() => document.getAnimations().some((a) => (a.effect as KeyframeEffect).pseudoElement?.startsWith("::view-transition")))
    await page.mouse.click(x + 30, y + 20)
    await expect(page).toHaveURL(/\/campus$/)
    await expect(page.locator("nav [aria-current=page]")).toHaveText(["Kampüs"])
  })
})

// The link is 16px tall, the only one on the site under WCAG's 24px (2.5.8).
test("the weather's source is easy to tap", async ({ page }) => {
  await page.goto("/")
  await settled(page)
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
  await settled(page) // the link moved as the parts above it came, and Firefox tapped where it had been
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
  await expect(page.getByRole("link", { name: "Arşiv: geçmiş programlar" })).toBeVisible() // there, not only its address
  await expect(page.getByRole("link", { name: "Arşiv: geçmiş programlar" })).toBeFocused() // though Kampüs loads anew here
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

for (const width of [320, 390]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } })

    // "Tüm menü" stood 6px over "Filtre", and at 320px "Şimdi · Öğle" broke in two.
    test("a meal's heading is one line, and so are its buttons", async ({ page }) => {
      await page.goto("/")
      await settled(page)
      const heading = page.getByRole("button", { name: "Şimdi · Öğle" })
      const row = page.locator("section", { has: heading }).last()
      const middle = async (it: Locator) => ((b) => b.y + b.height / 2)(await box(it))
      const filter = await middle(row.getByRole("button", { name: "Filtre" }))
      expect(Math.abs((await middle(row.getByRole("link", { name: "Tüm menü" }))) - filter)).toBeLessThan(1)
      expect(Math.abs((await middle(row.getByRole("button", { name: "Fotoğraflı göster" }))) - filter)).toBeLessThan(1)
      expect((await box(heading)).height).toBeLessThan(30)
    })
  })
}

test.describe("the keyboard", () => {
  // The tab bar and the tray lie over the page, and the browser scrolls a focused
  // button only just into the window, so it stood behind them (WCAG 2.4.11).
  for (const tray of [false, true]) {
    test(`reaches nothing behind the ${tray ? "tray" : "tab bar"}`, async ({ page, browserName }) => {
      // Firefox leaves a control where it is as soon as any part of it shows, which WCAG allows
      const whole = browserName !== "firefox"
      await page.goto("/")
      await settled(page)
      if (tray) await page.getByRole("button", { name: "Tepsiye ekle: Barbekü Soslu Tavuk" }).first().click()
      await page.locator("body").evaluate(() => (document.activeElement as HTMLElement).blur())
      const top = (await box(page.getByRole("navigation"))).y
      const hidden: string[] = []
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press("Tab")
        const at = await focused(page).evaluate(async (el, whole) => {
          await new Promise(requestAnimationFrame) // WebKit scrolls to the focus with the next frame
          const bar = document.querySelector("[data-tray]")
          const { top, bottom } = el.getBoundingClientRect()
          const edge = whole ? bottom : top
          const under = bar && !bar.contains(el) && bar.getBoundingClientRect().top < edge && bar.getBoundingClientRect().bottom > top
          return { name: el.textContent, edge, under, main: !!el.closest("main"), nav: !!el.closest("nav") }
        }, whole)
        if (at.nav) break
        if (at.main && (at.edge > top || at.under)) hidden.push(`${at.name}`)
      }
      await expect(page.getByRole("navigation").locator(":focus")).toHaveCount(1)
      expect(hidden).toEqual([])
    })
  }
})

test.describe("the focus", () => {
  // The pressed button goes away with what it did, and the focus went with it, to the top of the page.
  test("stays with the meal when the tray is emptied", async ({ page }) => {
    await page.goto("/")
    await page.getByRole("button", { name: "Tepsiye ekle: Barbekü Soslu Tavuk" }).first().click()
    await page.getByRole("button", { name: "Boşalt" }).press("Enter")
    await expect(page.getByRole("button", { name: "Şimdi · Öğle" })).toBeFocused()
  })

  for (const [link, title] of [["Arşiv: geçmiş programlar", "SineBU arşivi"], ["Tarihçe: yıllar, yönetmenler, afişler", "SineBU tarihçesi"]] as const) {
    test(`goes on from the title of "${title}"`, async ({ page }) => {
      await page.goto("/campus/")
      await page.getByRole("link", { name: link }).press("Enter")
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeFocused()
    })

    // Both links sit two screens down Kampüs, and going back started the keyboard at the top again.
    test(`is back on the link after "${title}"`, async ({ page }) => {
      const opener = page.getByRole("link", { name: link })
      const heading = page.getByRole("heading", { name: title, level: 1 })
      await page.goto("/campus/")
      await settled(page)
      await opener.press("Enter")
      await expect(heading).toBeFocused() // or the title takes the focus between the button's and its key
      await page.getByRole("button", { name: "Kampüs, geri" }).press("Enter")
      await expect(opener).toBeFocused()
      await expect(opener).toBeInViewport()
      await opener.press("Enter")
      await expect(heading).toBeFocused()
      await page.goBack()
      await expect(opener).toBeFocused()
    })
  }
})

test.describe("the weather", () => {
  const under = (page: Page) => page.getByRole("link", { name: /Derslerin son günü$/ })

  const card = (page: Page) => page.getByRole("region", { name: "Kampüste hava" })

  test("moves nothing when it arrives", async ({ page, context }) => {
    let answer = () => {}
    const asked = new Promise<void>((done) => (answer = done))
    await context.route("https://api.open-meteo.com/**", async (route) => {
      await asked
      await route.fallback()
    })
    await page.goto("/")
    await expect(under(page)).toBeVisible()
    await expect(page.locator("[aria-busy=true]")).toHaveCount(1) // the meals above are in; only the weather is not
    await expect(page.getByText(/^Etli Taze Fasulye · /)).toBeVisible() // the closed meals' summaries wait for all.json
    await expect(card(page)).toHaveAttribute("aria-busy", "true")
    const before = await box(under(page))
    answer()
    await expect(page.getByText("Open-Meteo.com")).toBeVisible()
    expect(await box(under(page))).toEqual(before)
  })

  // "En yüksek 13° · en düşük 8°" did not break, and its end was past the card's edge.
  test("stays inside its card on the narrowest phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 })
    await page.goto("/")
    const line = card(page).getByText("En yüksek 13°")
    await expect(line).toBeVisible()
    // the end of the text, against the card's padding
    expect(await line.evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const card = el.closest("section")!
      return range.getBoundingClientRect().right - (card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight))
    })).toBeLessThan(1)
  })

  test.describe("out of reach", () => {
    test.use({ expected: /open-meteo|cinema\/2027-01/ })
    test("leaves no hole", async ({ page, context }) => {
      await context.route("https://api.open-meteo.com/**", (route) => route.abort())
      await page.goto("/")
      await expect(under(page)).toBeVisible()
      await settled(page)
      await expect(card(page)).toHaveCount(0)
    })
  })
})

test.describe("after the last meal", () => {
  test.use({ now: "2026-12-09T21:00:00+03:00", serviceWorkers: "allow", expected: new RegExp(`(days|dishes)/2026/2026-12-10|cinema/2027-01|all\\.json|${NO_NETWORK}`) })

  // Bugün turns to tomorrow by then, and once read tomorrow's file only, while Diğer promises the last
  // menu without internet. (all.json was not opened yet, so breakfast says nothing of itself.)
  test("today's menu still opens offline", async ({ page }) => {
    await page.goto("/")
    await settled(page)
    const kept = () => page.evaluate(async () => (await Promise.all(["days", "dishes"].map((dir) => caches.match(`/api/v2/${dir}/2026/2026-12-09.json`)))).every(Boolean))
    await expect.poll(kept).toBe(true)
    await goOffline(page)
    await page.goto("/menu/")
    await expect(page.getByRole("main")).toContainText("Barbekü Soslu Tavuk")
  })
})

test.describe("on a day with long titles", () => {
  test.use({ viewport: { width: 320, height: 844 }, now: "2026-12-12T12:15:00+03:00", expected: /(days|dishes)\/2026\/2026-12-1[23]|cinema\/2027-01/ })

  // Three lines cut "... 3. ve 4. slotlar Kültür ve Dil dersleri için kullanılacak" off an exam's date.
  test("a countdown shows its whole title", async ({ page }) => {
    await page.goto("/")
    const title = page.getByRole("link", { name: /^Bugün.*Kültür ve dil dersleri/ }).locator("span").last()
    await expect(title).toBeVisible()
    expect(await title.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThan(2)
  })
})

// "Wednesday 9 December" and the badge are wider than the room a 320px phone leaves beside the times.
test.describe("on the smallest phone, in English", () => {
  test.use({ viewport: { width: 320, height: 844 } })
  test("a film's Today mark does not cover its first time", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("boun.app:prefs", JSON.stringify({ lang: "en" })))
    await page.goto("/campus/")
    await page.getByRole("button", { name: /EN SEVDİĞİM/ }).first().click()
    const row = page.getByRole("dialog").getByRole("listitem").filter({ hasText: "Today" })
    const mark = await box(row.getByText("Today", { exact: true }))
    const time = await box(row.getByRole("button").first())
    expect(mark.x + mark.width <= time.x || mark.y >= time.y + time.height).toBe(true)
  })
})
