import { expect, settled, test } from "./test.ts"
test.use({ viewport: { width: 390, height: 844 } })
for (const how of ["press", "tap"] as const) for (const [link, title] of [["Arşiv: geçmiş programlar", "SineBU arşivi"], ["Tarihçe: yıllar, yönetmenler, afişler", "SineBU tarihçesi"]] as const) for (const fix of ["base", "manual", "raf"]) for (const n of [1, 2, 3, 4])
  test(`${how} ${link} ${fix} ${n}`, async ({ page, browserName }) => {
    test.skip(browserName === "firefox")
    await page.addInitScript((fix) => {
      const log: unknown[] = []
      Object.assign(globalThis, { log })
      const t = () => Math.round(performance.now())
      const h = () => [Math.round(scrollY), document.documentElement.scrollHeight]
      addEventListener("popstate", () => log.push([t(), "pop", h()]), true)
      addEventListener("scroll", () => log.push([t(), "scroll", h()]), true)
      const { focus } = HTMLElement.prototype
      HTMLElement.prototype.focus = function (o) {
        const b = h()
        focus.call(this, o)
        log.push([t(), "focus", this.textContent?.slice(0, 8), b, h(), Math.round(this.getBoundingClientRect().top)])
        if (fix === "raf" && this.tagName === "A") requestAnimationFrame(() => (this.scrollIntoView({ block: "nearest" }), log.push([t(), "raf", h()])))
      }
      const to = window.scrollTo
      window.scrollTo = function (...a: unknown[]) {
        to.apply(window, a as [number, number])
        log.push([t(), "scrollTo", a, h()])
      }
      if (fix === "manual") history.scrollRestoration = "manual"
    }, fix)
    const opener = page.getByRole("link", { name: link })
    const back = page.getByRole("button", { name: "Kampüs, geri" })
    await page.goto("/campus/")
    await settled(page)
    await (how === "tap" ? opener.tap() : opener.press("Enter"))
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeFocused()
    await (how === "tap" ? back.tap() : back.press("Enter"))
    await expect(opener).toBeFocused()
    await page.waitForTimeout(1200)
    const top = await opener.evaluate((e) => Math.round(e.getBoundingClientRect().top))
    console.log("ZZ", how, link.slice(0, 5), fix, n, top >= 0 && top < 844 ? "ok" : "BAD", top, JSON.stringify(await page.evaluate(() => (globalThis as unknown as { log: unknown[] }).log)))
  })
