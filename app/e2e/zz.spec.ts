import { expect, settled, test } from "./test.ts"
test.use({ viewport: { width: 390, height: 844 } })
const say = (...a: unknown[]) => console.log("ZZ", ...a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))))
for (const dsf of [1, 3]) for (const vt of ["vt", "novt"]) test.describe(`${dsf} ${vt}`, () => {
  test.use({ deviceScaleFactor: dsf })
  for (const [path, text] of [["/", "Barbekü Soslu Tavuk"], ["/campus/", "Deneme etkinliği"]] as const) for (const n of [1, 2, 3, 4, 5])
    test(`${path} ${n}`, async ({ page, browserName }) => {
      await page.addInitScript(([vt, text]) => {
        const log: unknown[] = []
        Object.assign(globalThis, { log })
        const t = () => Math.round(performance.now())
        const doc = Document.prototype as unknown as { startViewTransition?: (...a: unknown[]) => { ready: Promise<void>; finished: Promise<void> } }
        const start = doc.startViewTransition
        if (vt === "novt") delete doc.startViewTransition
        else if (start) doc.startViewTransition = function (...a) {
          const at = t()
          const v = start.apply(this, a)
          const row = [at, -1, -1]
          log.push(row)
          v.ready.then(() => (row[1] = t()), () => (row[1] = -t()))
          v.finished.then(() => (row[2] = t()), () => (row[2] = -t()))
          return v
        }
        const look = () => (document.querySelector("main")?.textContent?.includes(text!) && !document.querySelector("[aria-busy=true]") ? log.push(["shown", t()]) : requestAnimationFrame(look))
        look()
      }, [vt, text])
      await page.goto(path)
      await page.waitForFunction(() => (globalThis as unknown as { log: unknown[][] }).log.some((r) => r[0] === "shown"), null, { timeout: 25000 })
      await page.waitForTimeout(1500)
      say(browserName, dsf, vt, path, await page.evaluate(() => (globalThis as unknown as { log: unknown[] }).log))
    })
})
for (let n = 0; n < 12; n++) test(`marks ${n}`, async ({ page }) => {
  const seen: string[] = []
  page.on("request", (r) => new URL(r.url()).pathname === "/campus" && seen.push(`${r.resourceType()} ${r.isNavigationRequest()}`))
  page.on("requestfailed", (r) => seen.push(`failed ${new URL(r.url()).pathname} ${r.failure()?.errorText}`))
  await page.goto("/campus/")
  await expect(page.locator("nav [aria-current=page]")).toHaveText(["Kampüs"])
  await page.getByRole("navigation").getByRole("link", { name: "Kampüs" }).click()
  await page.waitForTimeout(500)
  say("marks", n, seen)
})
test("strict", async ({ page, browserName }) => {
  await page.goto("/")
  await settled(page)
  const top = (await page.getByRole("navigation").boundingBox())!.y
  const out: unknown[] = []
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab")
    const at = await page.locator(":focus").evaluate(async (el) => {
      const now = el.getBoundingClientRect().bottom
      const f = () => new Promise(requestAnimationFrame)
      await f()
      const one = el.getBoundingClientRect().bottom
      await new Promise((r) => setTimeout(r, 200))
      return [el.textContent, now, one, el.getBoundingClientRect().bottom, el.getBoundingClientRect().top, !!el.closest("nav"), !!el.closest("main")]
    })
    if (at[5]) break
    if (at[6] && ((at[1] as number) > top || (at[3] as number) > top)) out.push(at)
  }
  say("strict", browserName, top, out)
})
