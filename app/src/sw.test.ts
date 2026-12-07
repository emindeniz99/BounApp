// src/sw.js runs here against fake caches and a fake network, to pin the
// promises the beta makes: the last menu opens offline, every tab opens
// offline, and nothing outside /beta/ and /api/v2/ is ever answered from a
// cache (the classic site at / keeps its own behaviour).
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

type Req = { url: string; method?: string; mode?: string }
type Handler = (event: unknown) => void

const ORIGIN = "https://boun.app"
const SCOPE = `${ORIGIN}/beta/`
const FILES = ["index.html", "assets/index-abc.js", "manifest.webmanifest"]

function worker() {
  const listeners = new Map<string, Handler>()
  const stores = new Map<string, Map<string, Response>>()
  const key = (r: string | URL | Req) => (typeof r === "string" ? r : r instanceof URL ? r.href : r.url)
  const caches = {
    async open(name: string) {
      const store = stores.get(name) ?? new Map<string, Response>()
      stores.set(name, store)
      return {
        async addAll(reqs: Req[]) {
          for (const r of reqs) store.set(key(r), new Response(`file ${key(r)}`))
        },
        async put(r: Req, res: Response) {
          store.set(key(r), res)
        },
        async match(r: string | URL | Req) {
          return store.get(key(r))?.clone()
        },
      }
    },
    async keys() {
      return [...stores.keys()]
    },
    async delete(name: string) {
      return stores.delete(name)
    },
  }
  const net = { online: true, served: new Map<string, string>() }
  const fetch = async (r: string | Req) => {
    if (!net.online) throw new TypeError("Failed to fetch")
    const body = net.served.get(key(r))
    return new Response(body ?? "", { status: body === undefined ? 404 : 200 })
  }
  const self = {
    registration: { scope: SCOPE },
    addEventListener: (type: string, fn: Handler) => listeners.set(type, fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  const source = readFileSync(new URL("./sw.js", import.meta.url), "utf8").replace(
    "const BUILD = __BUILD__",
    `const BUILD = ${JSON.stringify({ version: "v1", files: FILES })}`,
  )
  new Function("self", "caches", "fetch", source)(self, caches, fetch)

  async function lifecycle(type: string, data?: unknown) {
    const pending: Promise<unknown>[] = []
    listeners.get(type)!({ data, waitUntil: (p: Promise<unknown>) => pending.push(p) })
    await Promise.all(pending)
  }
  /** The worker's answer, or "browser" when it lets the request through. */
  async function request(path: string, init: Partial<Req> = {}): Promise<string | Error> {
    let answer: Promise<Response> | undefined
    const pending: Promise<unknown>[] = []
    const url = path.startsWith("http") ? path : ORIGIN + path
    listeners.get("fetch")!({
      request: { method: "GET", mode: "cors", url, ...init },
      respondWith: (p: Promise<Response>) => (answer = p),
      waitUntil: (p: Promise<unknown>) => pending.push(p),
    })
    if (!answer) return "browser"
    const res = await answer.catch((e: Error) => e)
    await Promise.all(pending)
    return res instanceof Error ? res : res.text()
  }
  return { net, stores, lifecycle, request }
}

describe("service worker", () => {
  it("precaches every built file under /beta/", async () => {
    const w = worker()
    await w.lifecycle("install")
    expect([...w.stores.get("boun-app-shell-v1")!.keys()]).toEqual(FILES.map((f) => SCOPE + f))
  })

  it("opens the last menu offline", async () => {
    const w = worker()
    const day = "/api/v2/days/2026/2026-12-07.json"
    w.net.served.set(ORIGIN + day, '{"date":"2026-12-07"}')
    expect(await w.request(day)).toBe('{"date":"2026-12-07"}')
    w.net.online = false
    expect(await w.request(day)).toBe('{"date":"2026-12-07"}')
  })

  it("prefers fresh data while online", async () => {
    const w = worker()
    const file = "/api/v2/dishes.json"
    w.net.served.set(ORIGIN + file, "old")
    await w.request(file)
    w.net.served.set(ORIGIN + file, "new")
    expect(await w.request(file)).toBe("new")
  })

  it("keeps the data the first visit read before the worker took over", async () => {
    const w = worker()
    const day = `${ORIGIN}/api/v2/days/2026/2026-12-07.json`
    w.net.served.set(day, "menu")
    w.net.served.set(`${ORIGIN}/index.html`, "classic")
    await w.lifecycle("message", { type: "keep-api", urls: [day, `${ORIGIN}/index.html`, `${ORIGIN}/api/v2/missing.json`] })
    expect([...w.stores.get("boun-app-api")!.keys()]).toEqual([day])
    w.net.online = false
    expect(await w.request("/api/v2/days/2026/2026-12-07.json")).toBe("menu")
  })

  it("does not keep a missing day, so it is not shown as a menu later", async () => {
    const w = worker()
    await w.request("/api/v2/days/2026/2026-12-06.json")
    w.net.online = false
    expect(await w.request("/api/v2/days/2026/2026-12-06.json")).toBeInstanceOf(Error)
  })

  it("opens every tab offline from the cached index.html", async () => {
    const w = worker()
    await w.lifecycle("install")
    w.net.online = false
    for (const page of ["/beta/", "/beta/menu/", "/beta/kampus/?day=2026-12-08"]) {
      expect(await w.request(page, { mode: "navigate" })).toBe(`file ${SCOPE}index.html`)
    }
    expect(await w.request("/beta/assets/index-abc.js")).toBe(`file ${SCOPE}assets/index-abc.js`)
  })

  it("leaves the classic site, other hosts and writes to the browser", async () => {
    const w = worker()
    expect(await w.request("/", { mode: "navigate" })).toBe("browser")
    expect(await w.request("/images/960.png")).toBe("browser")
    expect(await w.request("/api/v1/menu.json")).toBe("browser")
    expect(await w.request("/betax/")).toBe("browser")
    expect(await w.request("https://cdn.example.com/beta/x.js")).toBe("browser")
    expect(await w.request("/api/v2/dishes.json", { method: "POST" })).toBe("browser")
  })

  it("drops the previous build's precache when it takes over", async () => {
    const w = worker()
    w.stores.set("boun-app-shell-v0", new Map())
    w.stores.set("boun-app-api", new Map())
    await w.lifecycle("activate")
    expect([...w.stores.keys()].sort()).toEqual(["boun-app-api"])
  })
})
