import { expect, settled, test } from "./test.ts"
test.use({ viewport: { width: 390, height: 844 } })
const say = (...a: unknown[]) => console.log("ZZ", ...a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))))
for (let n = 0; n < 40; n++) test(`marks ${n}`, async ({ page }) => {
  const seen: string[] = []
  page.on("request", (r) => new URL(r.url()).pathname === "/campus" && seen.push(`${r.resourceType()} ${r.isNavigationRequest()}`))
  page.on("requestfailed", (r) => seen.push(`failed ${new URL(r.url()).pathname} ${r.failure()?.errorText}`))
  await page.goto("/campus/")
  await expect(page.locator("nav [aria-current=page]")).toHaveText(["Kampüs"])
  await page.getByRole("navigation").getByRole("link", { name: "Kampüs" }).click()
  await page.waitForTimeout(400)
  say("marks", n, seen)
})

test("async", async ({ page }) => {
  await page.route("**/blank.html", (r) => r.fulfill({ contentType: "text/html", body: "<p>x" }))
  await page.goto("/blank.html")
  say("async", await page.evaluate(async () => {
    const nav = (window as unknown as { navigation?: { navigate: (u: string, o: object) => unknown; addEventListener: (t: string, f: (e: { info: unknown; canIntercept: boolean; intercept: (o: object) => void }) => void) => void } }).navigation
    if (!nav) return "no API"
    const log: unknown[] = []
    nav.addEventListener("navigate", (e) => { log.push(["event", e.info, e.canIntercept]); e.intercept({}) })
    nav.navigate(location.href, { info: "x", history: "replace" })
    log.push("navigate returned")
    await new Promise((r) => setTimeout(r, 300))
    return log
  }))
})
