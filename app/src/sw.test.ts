// src/sw.js runs here against fake caches and a fake network, to pin the
// promises the app makes: the last menu opens offline, every tab opens
// offline, and nothing but the app's own files and pages and /api/v2/ is
// ever answered from a cache (/2019/, /api/ and the old root files keep
// their own behaviour). The worker also stands in for the classic page's
// workers and carries OneSignal's push code.
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import type { Plugin } from "vite"
import { describe, expect, it } from "vitest"
import { leftOutFont } from "./fonts"

type Req = { url: string; method?: string; mode?: string }
type Handler = (event: unknown) => void

const ORIGIN = "https://boun.app"
const SCOPE = `${ORIGIN}/`
const FILES = ["index.html", "assets/index-abc.js", "manifest.json"]
const PAGES = ["", "menu", "campus", "more"]
const ONESIGNAL = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js"

type Options = { script?: string; importScripts?: (url: string) => void }

function worker({ script = `${ORIGIN}/OneSignalSDKWorker.js`, importScripts = () => {} }: Options = {}) {
  const listeners = new Map<string, Handler>()
  const stores = new Map<string, Map<string, Response>>()
  const precached: string[] = []
  const key = (r: string | URL | Req) => (typeof r === "string" ? r : r instanceof URL ? r.href : r.url)
  const caches = {
    async open(name: string) {
      const store = stores.get(name) ?? new Map<string, Response>()
      stores.set(name, store)
      return {
        async addAll(reqs: Req[]) {
          for (const r of reqs) {
            precached.push(key(r))
            store.set(key(r), new Response(`file ${key(r)}`))
          }
        },
        async keys() {
          return [...store.keys()].map((url) => ({ url }))
        },
        async put(r: Req, res: Response) {
          store.set(key(r), res)
        },
        async match(r: string | URL | Req) {
          return store.get(key(r))?.clone()
        },
        async delete(r: string | URL | Req) {
          return store.delete(key(r))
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
    location: new URL(script),
    registration: { scope: SCOPE },
    addEventListener: (type: string, fn: Handler) => listeners.set(type, fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  const source = readFileSync(new URL("./sw.js", import.meta.url), "utf8").replace(
    "const BUILD = __BUILD__",
    `const BUILD = ${JSON.stringify({ version: "v1", files: FILES, pages: PAGES })}`,
  )
  new Function("self", "caches", "fetch", "importScripts", source)(self, caches, fetch, importScripts)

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
  return { net, stores, precached, lifecycle, request }
}

describe("service worker", () => {
  it("precaches every built file at the root", async () => {
    const w = worker()
    await w.lifecycle("install")
    expect([...w.stores.get("boun-app-shell-v1")!.keys()]).toEqual(FILES.map((f) => SCOPE + f))
  })

  // On boun.app the page and OneSignal each register the worker, with and
  // without OneSignal's query: the second install must not download the app again.
  it("downloads a build's files once, however often it installs", async () => {
    const w = worker()
    await w.lifecycle("install")
    w.stores.get("boun-app-shell-v1")!.delete(`${SCOPE}index.html`)
    await w.lifecycle("install")
    expect(w.precached).toEqual([...FILES.map((f) => SCOPE + f), `${SCOPE}index.html`])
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
    for (const page of ["/", "/index.html", "/menu/", "/menu", "/campus/?date=2026-12-08", "/more/index.html"]) {
      expect(await w.request(page, { mode: "navigate" })).toBe(`file ${SCOPE}index.html`)
    }
    expect(await w.request("/assets/index-abc.js")).toBe(`file ${SCOPE}assets/index-abc.js`)
  })

  it("prefers a fresh page while online, so a new build shows at once", async () => {
    const w = worker()
    await w.lifecycle("install")
    w.net.served.set(`${ORIGIN}/menu/`, "new page")
    expect(await w.request("/menu/", { mode: "navigate" })).toBe("new page")
  })

  // The worker's scope is the whole site: the pages that are not the app's
  // must behave as if there were no worker, online and offline.
  it("leaves the old pages, other files, other hosts and writes to the browser", async () => {
    const w = worker()
    await w.lifecycle("install")
    w.net.online = false
    for (const page of ["/2019/", "/api/", "/mnc.html", "/menux/", "/beta/menu/", "/of.html"]) {
      expect(await w.request(page, { mode: "navigate" })).toBe("browser")
    }
    expect(await w.request("/images/960.png")).toBe("browser")
    expect(await w.request("/favicon.ico")).toBe("browser")
    expect(await w.request("/api/v1/menu.json")).toBe("browser")
    expect(await w.request("/assets/index-other.js")).toBe("browser")
    expect(await w.request("https://cdn.example.com/assets/index-abc.js")).toBe("browser")
    expect(await w.request("/api/v2/dishes.json", { method: "POST" })).toBe("browser")
  })

  // A browser that has the classic page's worker (scope /) fetches its URL
  // to check for an update and gets this file: it must work from there too.
  it("works the same when served as one of the classic page's workers", async () => {
    for (const old of ["OneSignalSDKWorker.js?appId=16a94c8d&sdkVersion=151607", "OneSignalSDKUpdaterWorker.js", "pr-sw.js"]) {
      const w = worker({ script: `${ORIGIN}/${old}` })
      await w.lifecycle("install")
      expect([...w.stores.get("boun-app-shell-v1")!.keys()]).toEqual(FILES.map((f) => SCOPE + f))
      w.net.online = false
      expect(await w.request("/menu/", { mode: "navigate" })).toBe(`file ${SCOPE}index.html`)
    }
  })

  // OneSignal's push code must live in the one worker of the scope /, or
  // the classic page's subscribers stop getting notifications.
  it("loads OneSignal's worker on boun.app only", () => {
    const imported: string[] = []
    worker({ importScripts: (url) => imported.push(url) })
    worker({ script: "http://localhost:4173/OneSignalSDKWorker.js", importScripts: (url) => imported.push(url) })
    expect(imported).toEqual([ONESIGNAL])
  })

  it("still works offline when OneSignal's worker cannot load", async () => {
    const w = worker({
      importScripts: () => {
        throw new TypeError("NetworkError")
      },
    })
    await w.lifecycle("install")
    w.net.online = false
    expect(await w.request("/", { mode: "navigate" })).toBe(`file ${SCOPE}index.html`)
  })

  it("keeps a dish photo once seen and answers from the cache before the network", async () => {
    const w = worker()
    const photo = "/photos/ezogelin-corba.webp"
    w.net.served.set(ORIGIN + photo, "photo v1")
    expect(await w.request(photo)).toBe("photo v1")
    // cache first: a photo is never replaced under its name, so no second download
    w.net.served.set(ORIGIN + photo, "photo v2")
    expect(await w.request(photo)).toBe("photo v1")
    w.net.online = false
    expect(await w.request(photo)).toBe("photo v1")
  })

  it("keeps only the latest 60 photos, so the phone's storage stays small", async () => {
    const w = worker()
    for (let i = 0; i < 65; i++) {
      w.net.served.set(`${SCOPE}photos/dish-${i}.webp`, `photo ${i}`)
      await w.request(`/photos/dish-${i}.webp`)
    }
    const kept = [...w.stores.get("boun-app-photos")!.keys()]
    expect(kept).toHaveLength(60)
    expect(kept[0]).toBe(`${SCOPE}photos/dish-5.webp`)
  })

  it("does not keep a photo the server could not give", async () => {
    const w = worker()
    expect(await w.request("/photos/missing.webp")).toBe("")
    expect(w.stores.get("boun-app-photos")!.size).toBe(0)
  })

  it("drops the previous build's precache when it takes over", async () => {
    const w = worker()
    w.stores.set("boun-app-shell-v0", new Map())
    w.stores.set("boun-app-api", new Map())
    w.stores.set("boun-app-photos", new Map())
    await w.lifecycle("activate")
    expect([...w.stores.keys()].sort()).toEqual(["boun-app-api", "boun-app-photos"])
  })
})

// Inter ships one file per subset and the CSS lists all seven. Precaching
// all of them downloads about 85 kB that no Turkish or English page loads;
// precaching too few loses letters offline (ğ, ş and İ are in latin-ext).
describe("precached fonts", () => {
  const css = readFileSync(createRequire(import.meta.url).resolve("@fontsource-variable/inter"), "utf8")
  const faces = [...css.matchAll(/url\(\.\/files\/([^)]+)\.woff2\)[^;]*;\s*unicode-range:([^;]+);/g)].map(([, file, ranges]) => ({
    // the name Vite gives the file in the build
    built: `assets/${file}-Ab_c-123.woff2`,
    ranges: [...ranges!.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)].map(([, a, b]) => [parseInt(a!, 16), parseInt(b ?? a!, 16)]),
  }))
  const covers = (face: (typeof faces)[number], ch: string) => face.ranges.some(([a, b]) => ch.codePointAt(0)! >= a! && ch.codePointAt(0)! <= b!)

  // vite.config.ts's plugin, run on a bundle with the seven font files
  it("leaves every subset but latin and latin-ext out of BUILD.files", async () => {
    const { default: config } = await import("../vite.config")
    const plugin = (config.plugins ?? []).flat().find((p) => (p as Plugin | null)?.name === "boun-app-service-worker") as Plugin
    const app = new URL("..", import.meta.url).pathname
    ;(plugin.configResolved as (c: object) => void)({ root: app, publicDir: `${app}public` })
    const bundle: Record<string, object> = { "index.html": { type: "asset", source: "<html>" } }
    for (const f of faces) bundle[f.built] = { type: "asset", source: f.built }
    const emitted: { fileName: string; source: string }[] = []
    ;(plugin.generateBundle as (...a: unknown[]) => void).call({ emitFile: (f: { fileName: string; source: string }) => emitted.push(f) }, {}, bundle)
    const worker = emitted.find((f) => f.fileName === "OneSignalSDKWorker.js")!.source
    const files: string[] = JSON.parse(/const BUILD = (\{.*\})\n/.exec(worker)![1]!).files
    expect(faces).toHaveLength(7)
    expect(files.filter((f) => f.includes("inter-"))).toEqual([
      "assets/inter-latin-ext-wght-normal-Ab_c-123.woff2",
      "assets/inter-latin-wght-normal-Ab_c-123.woff2",
    ])
  })

  it("keeps every Inter letter Turkish, English and the app's own text use", () => {
    const text =
      "abcçdefgğhıijklmnoöprsştuüvyzABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZqwxQWX0123456789₺€.,:;!?'\"()-–—…" +
      readFileSync(new URL("./i18n.ts", import.meta.url), "utf8") +
      readFileSync(new URL("./meta.ts", import.meta.url), "utf8")
    const kept = faces.filter((f) => !leftOutFont(f.built))
    const lost = [...new Set(text)].filter((ch) => faces.some((f) => covers(f, ch)) && !kept.some((f) => covers(f, ch)))
    expect(lost).toEqual([])
  })
})

// /beta/sw.js: a phone that opened the app at /beta/ keeps the beta's worker
// for that scope until this file replaces it.
describe("the beta's retired worker", () => {
  it("removes itself, handles no request, and reloads the beta's pages", async () => {
    const listeners = new Map<string, Handler>()
    const navigated: string[] = []
    let unregistered = false
    const page = `${ORIGIN}/beta/menu/?date=2026-12-08`
    const self = {
      addEventListener: (type: string, fn: Handler) => listeners.set(type, fn),
      skipWaiting: async () => {},
      registration: {
        unregister: async () => {
          unregistered = true
          return true
        },
      },
      clients: { matchAll: async () => [{ url: page, navigate: async (url: string) => void navigated.push(url) }] },
    }
    new Function("self", readFileSync(new URL("./beta-sw.js", import.meta.url), "utf8"))(self)
    expect([...listeners.keys()].sort()).toEqual(["activate", "install"])
    const pending: Promise<unknown>[] = []
    listeners.get("activate")!({ waitUntil: (p: Promise<unknown>) => pending.push(p) })
    await Promise.all(pending)
    expect(unregistered).toBe(true)
    expect(navigated).toEqual([page])
  })
})
