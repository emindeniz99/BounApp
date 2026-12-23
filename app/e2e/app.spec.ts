import AxeBuilder from "@axe-core/playwright"
import type { Page } from "@playwright/test"
import { PAGES } from "../src/routes.ts"
import { NO_NETWORK, expect, goOffline, settled, test } from "./test.ts"

const PHONE = { width: 390, height: 844 }
const DESKTOP = { width: 1280, height: 800 }
// Text each page shows only once it is there: from its data, or for Diğer, which
// may read none, from its links.
const LOADED = { today: "Barbekü Soslu Tavuk", menu: "Barbekü Soslu Tavuk", campus: "Deneme etkinliği", more: "Açık veri", status: "9 Aralık" } as const

/** The note a part of a page shows when its file cannot be read. */
const OFFLINE = "Bağlantı yok."

const dish = (page: Page) => page.getByRole("button", { name: "Barbekü Soslu Tavuk" }).first()

/** The data files the page has read that would not open offline. */
const lacking = (page: Page) =>
  page.evaluate(async () => {
    const files = performance.getEntriesByType("resource").map((e) => e.name).filter((url) => url.includes("/api/v2/"))
    const kept = await Promise.all(files.map((url) => caches.match(url)))
    return files.length ? files.filter((_, i) => !kept[i]) : ["everything"]
  })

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
    for (const { key, path } of PAGES) {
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
      expect(bad).toEqual([])
    }

    for (const { key, path } of PAGES) {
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

  // React drops every tap while the browser takes its picture for a view transition, which a slow phone can
  // take long over: a button did nothing, and a tab loaded the whole page again.
  test("a tap just as the menu arrives is not lost", async ({ page }) => {
    await page.addInitScript(() => {
      const doc = Document.prototype as unknown as { startViewTransition?: (how: { update: () => unknown }) => unknown }
      const start = doc.startViewTransition
      if (start) doc.startViewTransition = function (how) {
        return start.call(this, { ...how, update: () => new Promise((done) => setTimeout(done, 1500)).then(how.update) })
      }
    })
    let arrive = () => {}
    const asked = new Promise<void>((done) => (arrive = done))
    await page.route("**/days/2026/2026-12-09.json", async (route) => {
      await asked
      await route.fallback()
    })
    await page.goto("/", { waitUntil: "commit" })
    const english = page.getByRole("button", { name: "Switch to English" })
    await expect(english).toBeVisible()
    await page.waitForTimeout(500) // the other files are in
    arrive()
    await page.waitForTimeout(500)
    await english.evaluate((el: HTMLElement) => el.click()) // at once: click() waits for the next frame
    await expect(page.getByRole("link", { name: "Today" })).toBeVisible()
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

  // The cafeteria corrects a menu during the day, and the image on "Paylaş" is drawn before the tap:
  // it once kept the dishes of the first reading while the list under it had the new ones.
  test("a menu corrected while the page is open is what gets shared", async ({ page }) => {
    await page.addInitScript(() => {
      const { fillText } = CanvasRenderingContext2D.prototype
      const drawn: string[] = []
      Object.assign(globalThis, { drawn })
      CanvasRenderingContext2D.prototype.fillText = function (...args) {
        drawn.push(args[0])
        fillText.apply(this, args)
      }
    })
    /** The words on the image the button hands over; headless Chromium cannot share, so it downloads. */
    const shared = async () => {
      const file = page.waitForEvent("download")
      await page.getByRole("button", { name: /resim olarak paylaş$/ }).click()
      await file
      return page.evaluate(() => (globalThis as unknown as { drawn: string[] }).drawn.splice(0).join(" "))
    }
    await page.goto("/menu/")
    await expect(dish(page)).toBeVisible()
    expect(await shared()).toContain("Barbekü Soslu Tavuk")

    await page.route("**/days/2026/2026-12-09.json", async (route) => {
      const day = await (await route.fetch()).json()
      const { standard } = day.meals.lunch
      const wrong = standard.findIndex((id: string) => day.dishes[id].name === "Barbekü Soslu Tavuk")
      standard[wrong] = "new"
      day.dishes.new = { name: "Izgara Köfte", category: "main" }
      await route.fulfill({ json: day })
    })
    await page.evaluate(() => {
      const Frozen = Date
      const later = Date.now() + 16 * 60_000 // past FRESH_MS (lib/api.ts)
      globalThis.Date = new Proxy(Frozen, {
        construct: (target, args) => Reflect.construct(target, args.length ? args : [later]),
        get: (target, key) => (key === "now" ? () => later : Reflect.get(target, key)),
      })
      document.dispatchEvent(new Event("visibilitychange")) // back to the tab
    })
    await expect(page.getByRole("button", { name: "Izgara Köfte" }).first()).toBeVisible()
    await expect(async () => { // the image follows the list a moment later
      const image = await shared()
      expect(image).toContain("Izgara Köfte")
      expect(image).not.toContain("Barbekü Soslu Tavuk")
    }).toPass()
  })

  // index.html asks for the opening files before the app does (link rel=preload). If the two requests differ in
  // the smallest thing, the phone downloads each file twice, and Safari has its own idea of what is the same.
  test("the opening files are downloaded once", async ({ page }) => {
    const asked: string[] = []
    page.on("request", (request) => asked.push(new URL(request.url()).pathname.replace("/api/v2/", "")))
    for (const [path, text] of [["/", LOADED.today], ["/menu/", LOADED.menu], ["/campus/", LOADED.campus], ["/status/", LOADED.status]] as const) {
      asked.length = 0
      await page.goto(path)
      await expect(page.getByRole("main")).toContainText(text)
      await settled(page)
      const opening = await page.evaluate(() => (globalThis as unknown as { opening: string[] }).opening)
      expect(opening.length).toBeGreaterThan(0)
      expect(asked.filter((file) => opening.includes(file)).sort()).toEqual([...opening].sort())
    }
  })

  test.describe("the short address for /status/", () => {
    test.use({ expected: /\/durum\/$/ }) // GitHub Pages serves the app there as its 404 page

    test("/durum/ opens /status/", async ({ page }) => {
      await page.goto("/durum/")
      await expect(page).toHaveURL("/status/")
      await expect(page.getByRole("main")).toContainText(LOADED.status)
    })
  })

  test.describe("an address with no page of its own", () => {
    test.use({ expected: /\/(beta\/menu\/\?date=2025-12-09|yok)$/ }) // the 404 page, as above

    // The app was at /beta/, and its links to a day are still in chats.
    test("opens the same day at the root when it is the beta's", async ({ page }) => {
      await page.goto("/beta/menu/?date=2025-12-09")
      await expect(page).toHaveURL("/menu/?date=2025-12-09")
      await expect(page.getByRole("heading", { name: "9 Aralık 2025" })).toBeVisible()
    })

    // Its page is a copy of the first one, which alone belongs in a search.
    test("opens Bugün, and only its own page tells search engines to leave it out", async ({ page, request }) => {
      const noindex = '<meta name="robots" content="noindex" />'
      expect(await (await request.get("/yok")).text()).toContain(noindex)
      for (const { path } of PAGES) expect(await (await request.get(`/${path && `${path}/`}`)).text()).not.toContain(noindex)
      await page.goto("/yok")
      await expect(page).toHaveURL("/")
      await expect(page.getByRole("main")).toContainText(LOADED.today)
    })
  })

  test.describe("with a service worker", () => {
    test.use({ serviceWorkers: "allow" })

    // One visit is all it may take: a student opens the app once on campus
    // Wi-Fi, then again in a basement cafeteria without signal.
    test("a page seen once opens offline with today's menu", async ({ page }) => {
      await page.goto("/")
      await expect(dish(page)).toBeVisible()
      await settled(page)
      // The worker installs and keeps the data after the page has loaded.
      await expect.poll(() => lacking(page)).toEqual([])
      await goOffline(page)
      await page.reload()
      await expect(dish(page)).toBeVisible()
      await settled(page)
      await expect(page.getByText(OFFLINE)).toHaveCount(0)
    })

    // On a slow phone a file can still be on its way when the worker has already kept the others.
    test("a file that comes last is kept as well", async ({ page, context }) => {
      const day = "/api/v2/days/2026/2026-12-09.json"
      await context.route("**/api/v2/cinema/2026-12.json", async (route) => {
        await expect.poll(() => page.evaluate(async (day) => Boolean(await caches.match(day)), day)).toBe(true)
        await route.continue()
      })
      await page.goto("/")
      await expect(page.getByRole("heading", { name: "SineBU bugün" })).toBeVisible()
      await expect.poll(() => lacking(page)).toEqual([])
    })
  })

  test.describe("without the data", () => {
    test.use({ expected: new RegExp(`/api/v2/|TypeError: (${NO_NETWORK})`) })

    // The app once asked again for as long as it got no answer, and never
    // showed the note.
    test("a first visit says so and does not keep asking", async ({ page }) => {
      const asked: Record<string, number> = {}
      await page.route("**/api/v2/**", (route) => {
        const { pathname } = new URL(route.request().url())
        asked[pathname] = (asked[pathname] ?? 0) + 1
        return route.abort()
      })
      await page.goto("/")
      await expect(page.getByText(OFFLINE).first()).toBeVisible()
      await page.waitForTimeout(2000) // long enough for a loop to show
      expect(Object.keys(asked)).toContain("/api/v2/days/2026/2026-12-09.json")
      expect(Object.entries(asked).filter(([, times]) => times > 2)).toEqual([])
    })

    // Each part of Bugün fails on its own, and five notes said the same thing.
    test("Bugün says it once, and its button brings every part back", async ({ page }) => {
      await page.route("**/api/v2/**", (route) => route.abort())
      await page.goto("/")
      const notes = page.getByText(OFFLINE).filter({ visible: true })
      await expect(notes).toHaveCount(1)
      await settled(page)
      await expect(notes).toHaveCount(1)
      expect(await page.getByText(OFFLINE).count()).toBeGreaterThan(1) // the others are there, unseen
      await page.unroute("**/api/v2/**")
      await notes.locator("..").getByRole("button", { name: "Yeniden dene" }).click()
      await expect(dish(page)).toBeVisible()
      await expect(page.getByRole("link", { name: /Derslerin son günü$/ })).toBeVisible()
      await expect(page.getByRole("button", { name: /AKIRA/ })).toBeVisible()
      await expect(page.getByText(OFFLINE)).toHaveCount(0)
    })
  })
})
