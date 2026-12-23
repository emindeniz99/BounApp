import { type IncomingMessage, createServer, request } from "node:http"
import type { AddressInfo } from "node:net"
import { expect, test } from "@playwright/test"
// what a browser really downloads, counted at the server, without Playwright between
for (const sw of ["block", "allow"] as const) test.describe(sw, () => {
  test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: sw })
  for (const path of ["/", "/menu/", "/campus/", "/status/"]) for (const delay of [0, 150]) test(`preload ${path} ${delay}`, async ({ page, browserName }) => {
    const asked: [string, IncomingMessage["headers"]][] = []
    const server = createServer((req, res) => {
      if (req.url!.includes("/api/v2/")) asked.push([req.url!.replace("/api/v2/", ""), req.headers])
      setTimeout(() => req.pipe(request({ port: Number(process.env.E2E_PORT ?? 4173), host: "127.0.0.1", path: req.url, method: req.method }, (r) => { res.writeHead(r.statusCode!, r.headers); r.pipe(res) })), req.url!.includes("/api/v2/") ? delay : 0)
    }).listen(0, "127.0.0.1")
    await new Promise((r) => server.once("listening", r))
    await page.addInitScript((now) => {
      const f = window.fetch
      window.fetch = (u, o) => (String(u).includes("open-meteo") ? Promise.reject(new Error("off")) : f(u, o))
      const Real = Date
      globalThis.Date = new Proxy(Real, { construct: (t, a) => (a.length ? Reflect.construct(t, a) : new Real(now)), get: (t, k) => (k === "now" ? () => now : Reflect.get(t, k)) })
    }, Date.parse("2026-12-09T12:15:00+03:00"))
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`)
    await page.waitForTimeout(2500)
    const opening = await page.evaluate(() => (globalThis as unknown as { opening: string[] }).opening)
    const entries = await page.evaluate(() => (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((e) => e.name.includes("/api/v2/")).map((e) => [e.name.split("/api/v2/")[1], e.initiatorType, e.workerStart, e.transferSize]))
    console.log("ZZ", browserName, sw, path, delay, JSON.stringify(opening.map((f) => [f, asked.filter(([a]) => a === f).length])), sw === "block" ? JSON.stringify(entries.filter((e) => opening.includes(e[0] as string))) : "")
    const twice = opening.map((f) => asked.filter(([a]) => a === f)).find((a) => a.length > 1)
    if (twice && sw === "block" && path === "/") console.log("ZZ headers", JSON.stringify(twice))
    server.closeAllConnections()
    server.close()
    expect(1).toBe(1)
  })
})
