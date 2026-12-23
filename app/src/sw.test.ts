// src/sw.js runs here against fake caches and a fake network, to pin the
// promises the app makes: the last menu opens offline, every tab opens
// offline, and nothing but the app's own files and pages and /api/v2/ is
// ever answered from a cache (/2019/, /api/ and the old root files keep
// their own behaviour). The worker also stands in for the classic page's
// workers and carries OneSignal's push code.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import type { Plugin } from "vite"
import { describe, expect, it, vi } from "vitest"
import { leftOutFont } from "./fonts"

type Req = { url: string; method?: string; mode?: string }
type Handler = (event: unknown) => void

const ORIGIN = "https://boun.app"
const SCOPE = `${ORIGIN}/`
const FILES = ["index.html", "assets/index-abc.js", "manifest.json"]
const PAGES = ["", "menu", "campus", "more"]
const ONESIGNAL = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js"

type Build = { version: string; files: string[]; hashes?: Record<string, string> }
type Stores = Map<string, Map<string, Response>>
// Two builds share one browser's caches, as an old worker and its update do.
type Options = { script?: string; importScripts?: (url: string) => void; build?: Build; stores?: Stores }

function worker({
  script = `${ORIGIN}/OneSignalSDKWorker.js`,
  importScripts = () => {},
  build = { version: "v1", files: FILES },
  stores = new Map(),
}: Options = {}) {
  const listeners = new Map<string, Handler>()
  const precached: string[] = []
  const key = (r: string | URL | Req) => (typeof r === "string" ? r : r instanceof URL ? r.href : r.url)
  const caches = {
    async open(name: string) {
      if (!net.disk) throw new DOMException("Unexpected internal error", "UnknownError")
      const store = stores.get(name) ?? new Map<string, Response>()
      stores.set(name, store)
      return {
        async addAll(reqs: Req[]) {
          if (!net.online) throw new TypeError("Failed to fetch")
          for (const r of reqs) {
            precached.push(key(r))
            store.set(key(r), new Response(net.served.get(key(r)) ?? `file ${key(r)}`))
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
  // status: the server's answer to everything; silent: a promise it waits for
  const net = { online: true, disk: true, status: 0, silent: undefined as Promise<void> | undefined, served: new Map<string, string>(), cacheModes: new Map<string, string | undefined>() }
  const fetch = async (r: string | Req, init?: { cache?: string }) => {
    net.cacheModes.set(key(r), init?.cache)
    await net.silent
    if (!net.online) throw new TypeError("Failed to fetch")
    if (net.status) return new Response("Service Unavailable", { status: net.status })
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
    `const BUILD = ${JSON.stringify({ hashes: {}, ...build, pages: PAGES })}`,
  )
  new Function("self", "caches", "fetch", "importScripts", source)(self, caches, fetch, importScripts)

  async function lifecycle(type: string, data?: unknown) {
    const pending: Promise<unknown>[] = []
    listeners.get(type)!({ data, waitUntil: (p: Promise<unknown>) => pending.push(p) })
    await Promise.all(pending)
  }
  /** The worker's answer, or "browser" when it lets the request through. */
  async function request(path: string, init: Partial<Req> = {}): Promise<string | Error> {
    const { res, done } = await respond(path, init)
    await done()
    return res instanceof Response ? res.text() : res
  }
  /** The same as the Response, with done() waiting for what the worker does after it. */
  async function respond(path: string, init: Partial<Req> = {}): Promise<{ res: Response | Error | "browser"; done: () => Promise<unknown> }> {
    let answer: Promise<Response> | undefined
    const pending: Promise<unknown>[] = []
    const url = path.startsWith("http") ? path : ORIGIN + path
    listeners.get("fetch")!({
      request: { method: "GET", mode: "cors", url, ...init },
      respondWith: (p: Promise<Response>) => (answer = p),
      waitUntil: (p: Promise<unknown>) => pending.push(p),
    })
    return { res: answer ? await answer.catch((e: Error) => e) : "browser", done: () => Promise.all(pending) }
  }
  return { net, stores, precached, lifecycle, request, respond }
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

  // The university's Wi-Fi and the server fail in more ways than "offline".
  // Each of these once blanked a menu the phone had.
  describe("when the network fails without being offline", () => {
    const day = "/api/v2/days/2026/2026-12-07.json"
    async function visited() {
      const w = worker()
      await w.lifecycle("install")
      w.net.served.set(ORIGIN + day, "menu")
      await w.request(day)
      return w
    }

    it("shows the last menu and the app, not the server's error", async () => {
      const w = await visited()
      for (const status of [500, 503, 429]) {
        w.net.status = status
        expect(await w.request(day)).toBe("menu")
        expect(await w.request("/menu/", { mode: "navigate" })).toBe(`file ${SCOPE}index.html`)
      }
      const { res } = await w.respond("/api/v2/shuttle.json")
      expect((res as Response).status).toBe(429) // nothing kept: the page hears what happened
    })

    it("tells the page that a kept menu is not a fresh answer", async () => {
      const w = await visited()
      expect(((await w.respond(day)).res as Response).headers.has("X-From-Cache")).toBe(false)
      w.net.online = false
      expect(((await w.respond(day)).res as Response).headers.has("X-From-Cache")).toBe(true)
    })

    it("does not show an old menu for a day the server no longer has, online or later offline", async () => {
      const w = await visited()
      w.net.served.delete(ORIGIN + day)
      expect(((await w.respond(day)).res as Response).status).toBe(404)
      w.net.online = false
      expect(await w.request(day)).toBeInstanceOf(Error)
    })

    it("waits 4 seconds for a silent server, then shows the copy and keeps the late answer", async () => {
      vi.useFakeTimers()
      try {
        const w = await visited()
        let answer = () => {}
        w.net.silent = new Promise((done) => (answer = done))
        w.net.served.set(ORIGIN + day, "corrected menu")
        const seen: string[] = []
        const menu = w.respond(day)
        void menu.then(() => seen.push("menu"))
        void w.respond("/", { mode: "navigate" }).then(() => seen.push("page"))
        void w.respond("/api/v2/shuttle.json").then(() => seen.push("no copy"))
        await vi.advanceTimersByTimeAsync(3900)
        expect(seen).toEqual([])
        await vi.advanceTimersByTimeAsync(200)
        expect(seen.sort()).toEqual(["menu", "page"]) // without a copy it goes on waiting
        const { res, done } = await menu
        expect(await (res as Response).text()).toBe("menu")
        // the screen's next file does not wait 4 seconds more
        void w.respond(day).then(() => seen.push("next"))
        await vi.advanceTimersByTimeAsync(600)
        expect(seen).toContain("next")
        answer()
        await done()
        w.net.online = false
        expect(await w.request(day)).toBe("corrected menu")
      } finally {
        vi.useRealTimers()
      }
    })

    it("works online on a phone whose caches cannot be opened", async () => {
      const w = await visited()
      w.net.disk = false
      const files = [day, "/assets/index-abc.js", "/photos/a.webp", "/menu/"]
      for (const f of files) {
        w.net.served.set(ORIGIN + f, `${f} online`)
        expect(await w.request(f, f === "/menu/" ? { mode: "navigate" } : {})).toBe(`${f} online`)
      }
    })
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

  // GitHub Pages lets a browser keep a page 10 minutes, and a deploy takes the
  // previous build's files away at once: a page from the HTTP cache can name
  // scripts that are gone, and the app never starts. The worker asks the
  // server instead (a 304 when nothing changed).
  it("asks the server for a page rather than taking the browser's cached copy", async () => {
    const w = worker()
    await w.lifecycle("install")
    w.net.served.set(`${ORIGIN}/campus/`, "page")
    await w.request("/campus/", { mode: "navigate" })
    expect(w.net.cacheModes.get(`${ORIGIN}/campus/`)).toBe("no-cache")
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
    // the files agents and crawlers start from always come from the site
    for (const file of ["/llms.txt", "/robots.txt", "/.well-known/api-catalog"]) {
      expect(await w.request(file)).toBe("browser")
      expect(await w.request(file, { mode: "navigate" })).toBe("browser")
    }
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

  it("keeps a film poster from TMDB once seen, so the film sheet shows it offline", async () => {
    const w = worker()
    const poster = "https://image.tmdb.org/t/p/w342/abc.jpg"
    w.net.served.set(poster, "poster v1")
    expect(await w.request(poster)).toBe("poster v1")
    w.net.online = false
    expect(await w.request(poster)).toBe("poster v1")
    expect([...w.stores.get("boun-app-posters")!.keys()]).toEqual([poster])
  })

  it("keeps only the latest 30 posters, apart from the dish photos", async () => {
    const w = worker()
    for (let i = 0; i < 33; i++) {
      w.net.served.set(`https://image.tmdb.org/t/p/w342/p${i}.jpg`, `poster ${i}`)
      await w.request(`https://image.tmdb.org/t/p/w342/p${i}.jpg`)
    }
    const kept = [...w.stores.get("boun-app-posters")!.keys()]
    expect(kept).toHaveLength(30)
    expect(kept[0]).toBe("https://image.tmdb.org/t/p/w342/p3.jpg")
    expect(w.stores.has("boun-app-photos")).toBe(false)
  })

  it("leaves a poster asked for without CORS, and TMDB's other pages, to the browser", async () => {
    // An opaque answer cannot be checked and costs megabytes of quota per file.
    const w = worker()
    expect(await w.request("https://image.tmdb.org/t/p/w342/abc.jpg", { mode: "no-cors" })).toBe("browser")
    expect(await w.request("https://www.themoviedb.org/movie/1484085")).toBe("browser")
  })

  it("drops the previous build's precache when it takes over", async () => {
    const w = worker()
    w.stores.set("boun-app-shell-v0", new Map())
    w.stores.set("boun-app-api", new Map())
    w.stores.set("boun-app-photos", new Map())
    w.stores.set("boun-app-posters", new Map())
    await w.lifecycle("activate")
    expect([...w.stores.keys()].sort()).toEqual(["boun-app-api", "boun-app-photos", "boun-app-posters"])
  })
})

// Every deploy installs a new worker on every phone that opens the app. If
// it downloaded the whole precache again, each update would cost about 1 MB
// of mobile data for a one-line change; under a content-hashed name the
// bytes cannot have changed, so those files come from the old precache. The
// unhashed files (the icons alone are about 130 kB) keep their names when
// they change, so for them the worker compares hashes of the bytes.
describe("service worker update", () => {
  const V1 = ["index.html", "manifest.json", "assets/index-AbC12345.js", "assets/Menu-Xy_9-8zZ.js", "assets/inter-latin-wght-normal-Dx4kXJAl.woff2"]
  const V2 = ["index.html", "manifest.json", "assets/index-NeW_6789.js", "assets/Menu-Xy_9-8zZ.js", "assets/inter-latin-wght-normal-Dx4kXJAl.woff2"]
  // what the server holds for each build's unhashed files: a new page, the same manifest
  const V1_SERVED = { "index.html": "v1 page", "manifest.json": "manifest" }
  const V2_SERVED = { "index.html": "v2 page", "manifest.json": "manifest" }
  // as vite.config.ts makes BUILD.hashes
  const hashes = (served: Record<string, string>) =>
    Object.fromEntries(Object.entries(served).map(([f, text]) => [f, createHash("sha256").update(text).digest("hex").slice(0, 16)]))

  /** v1 installs and takes over (or `old` stands for an older worker's
   * precache), then v2 installs over it. */
  async function update({ dropFromOld = [], old }: { dropFromOld?: string[]; old?: Record<string, string> } = {}) {
    const stores: Stores = new Map()
    if (old) {
      stores.set("boun-app-shell-v0", new Map(Object.entries(old).map(([f, text]) => [SCOPE + f, new Response(text)])))
    } else {
      const v1 = worker({ build: { version: "v1", files: V1, hashes: hashes(V1_SERVED) }, stores })
      for (const [f, text] of Object.entries(V1_SERVED)) v1.net.served.set(SCOPE + f, text)
      await v1.lifecycle("install")
      await v1.lifecycle("activate")
      for (const f of dropFromOld) stores.get("boun-app-shell-v1")!.delete(SCOPE + f)
    }
    const v2 = worker({ build: { version: "v2", files: V2, hashes: hashes(V2_SERVED) }, stores })
    for (const [f, text] of Object.entries(V2_SERVED)) v2.net.served.set(SCOPE + f, text)
    await v2.lifecycle("install")
    const shell = stores.get("boun-app-shell-v2")!
    const text = (f: string) => shell.get(SCOPE + f)!.clone().text()
    return { stores, v2, shell, text }
  }

  it("downloads only the changed files and copies the rest", async () => {
    const { v2, shell, text } = await update()
    // the old index chunk is not wanted at all
    expect(v2.precached.sort()).toEqual([`${SCOPE}assets/index-NeW_6789.js`, `${SCOPE}index.html`])
    expect([...shell.keys()].sort()).toEqual(V2.map((f) => SCOPE + f).sort())
    expect(await text("assets/Menu-Xy_9-8zZ.js")).toBe(`file ${SCOPE}assets/Menu-Xy_9-8zZ.js`)
  })

  // manifest.json and the icons rarely change, yet keep their names: without
  // the hash every deploy would download them again.
  it("copies an unchanged unhashed file instead of downloading it", async () => {
    const { v2, text } = await update()
    expect(v2.precached).not.toContain(`${SCOPE}manifest.json`)
    expect(await text("manifest.json")).toBe("manifest")
  })

  // A changed index.html under the same name must be downloaded, or the new
  // worker serves the old page, which loads the old build's chunks.
  it("downloads a changed unhashed file", async () => {
    const { v2, text } = await update()
    expect(v2.precached).toContain(`${SCOPE}index.html`)
    expect(await text("index.html")).toBe("v2 page")
  })

  // The worker hashes the copy it holds, not what the old build meant to
  // hold: a copy from a worker that kept no hashes, or one a stale cache gave
  // it, is taken only if its bytes are right. Nothing is copied on trust.
  it("downloads an unhashed file whose old copy has other bytes, whatever worker kept it", async () => {
    const stale = await update({ old: { "index.html": "v1 page", "manifest.json": "an older manifest" } })
    expect(stale.v2.precached).toContain(`${SCOPE}manifest.json`)
    expect(await stale.text("manifest.json")).toBe("manifest")
    const same = await update({ old: { "index.html": "v1 page", "manifest.json": "manifest" } })
    expect(same.v2.precached).not.toContain(`${SCOPE}manifest.json`)
  })

  // An old precache can be incomplete (an install cut short, the browser
  // clearing an entry): a gap there must not become a gap in the new one,
  // or that file is missing offline.
  it("downloads a file the old precache does not have", async () => {
    const { v2, shell } = await update({ dropFromOld: ["assets/Menu-Xy_9-8zZ.js", "manifest.json"] })
    expect(v2.precached).toContain(`${SCOPE}assets/Menu-Xy_9-8zZ.js`)
    expect(v2.precached).toContain(`${SCOPE}manifest.json`)
    expect(v2.precached).not.toContain(`${SCOPE}assets/inter-latin-wght-normal-Dx4kXJAl.woff2`)
    expect([...shell.keys()].sort()).toEqual(V2.map((f) => SCOPE + f).sort())
  })

  // The hashes must be of the bytes the server sends, or an unchanged file
  // never matches and is downloaded on every update; the hashed assets/
  // need none (vite.config.ts's plugin, on a bundle and public/).
  it("gets a hash of each unhashed file's bytes from the build", async () => {
    // the plugin insists on the precached Inter subset
    const { files, hashes } = await builtWorker({
      "index.html": { type: "asset", source: "<html>" },
      "assets/inter-latin-wght-normal-Dx4kXJAl.woff2": { type: "asset", source: "font" },
    })
    const sha = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex").slice(0, 16)
    expect(Object.keys(hashes).sort()).toEqual(files.filter((f) => !f.startsWith("assets/")).sort())
    expect(hashes["index.html"]).toBe(sha("<html>"))
    const app = new URL("../public/", import.meta.url)
    expect(hashes["manifest.json"]).toBe(sha(readFileSync(new URL("manifest.json", app))))
    expect(hashes["icons/icon-512.png"]).toBe(sha(readFileSync(new URL("icons/icon-512.png", app))))
  })

  // The copied files must survive the old precache being dropped, and the
  // pages must be the new build's, or the app runs half old, half new.
  it("opens every tab offline after the update, with the new build", async () => {
    const { stores, v2 } = await update()
    await v2.lifecycle("activate")
    expect([...stores.keys()]).toEqual(["boun-app-shell-v2"])
    v2.net.online = false
    for (const page of ["/", "/menu/", "/campus/", "/more/"]) expect(await v2.request(page, { mode: "navigate" })).toBe("v2 page")
    expect(await v2.request("/assets/Menu-Xy_9-8zZ.js")).toBe(`file ${SCOPE}assets/Menu-Xy_9-8zZ.js`)
    expect(await v2.request("/assets/index-NeW_6789.js")).toBe(`file ${SCOPE}assets/index-NeW_6789.js`)
    expect(await v2.request("/manifest.json")).toBe("manifest")
  })
})

/** The BUILD that vite.config.ts's plugin writes into the worker for a
 * bundle (public/'s files are added to it, as in a real build). */
async function builtWorker(bundle: Record<string, object>): Promise<{ files: string[]; hashes: Record<string, string> }> {
  const { default: config } = await import("../vite.config")
  const plugin = (config.plugins ?? []).flat().find((p) => (p as Plugin | null)?.name === "boun-app-service-worker") as Plugin
  const app = new URL("..", import.meta.url).pathname
  ;(plugin.configResolved as (c: object) => void)({ root: app, publicDir: `${app}public` })
  const emitted: { fileName: string; source: string }[] = []
  ;(plugin.generateBundle as (...a: unknown[]) => void).call({ emitFile: (f: { fileName: string; source: string }) => emitted.push(f) }, {}, bundle)
  const worker = emitted.find((f) => f.fileName === "OneSignalSDKWorker.js")!.source
  return JSON.parse(/const BUILD = (\{.*\})\n/.exec(worker)![1]!)
}

// Inter ships one file per subset and the CSS lists all seven. Precaching
// all of them downloads about 170 kB that no Turkish or English page loads;
// precaching too few loses letters offline (ğ, ş, İ and ₺ are in index.css's
// own face, whose file is small enough for Vite to write into the CSS).
describe("precached fonts", () => {
  const rangesOf = (css: string) => [...css.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)].map(([, a, b]) => [parseInt(a!, 16), parseInt(b ?? a!, 16)])
  const css = readFileSync(createRequire(import.meta.url).resolve("@fontsource-variable/inter"), "utf8")
  const faces = [...css.matchAll(/url\(\.\/files\/([^)]+)\.woff2\)[^;]*;\s*unicode-range:([^;]+);/g)].map(([, file, ranges]) => ({
    // the name Vite gives the file in the build
    built: `assets/${file}-Ab_c-123.woff2`,
    ranges: rangesOf(ranges!),
  }))
  const turkish = { ranges: rangesOf(/inter-turkish\.woff2[^;]*;\s*unicode-range:([^;]+);/.exec(readFileSync(new URL("./index.css", import.meta.url), "utf8"))![1]!) }
  const covers = (face: { ranges: number[][] }, ch: string) => face.ranges.some(([a, b]) => ch.codePointAt(0)! >= a! && ch.codePointAt(0)! <= b!)

  // vite.config.ts's plugin, run on a bundle with the seven font files
  it("leaves every subset but latin out of BUILD.files", async () => {
    const bundle: Record<string, object> = { "index.html": { type: "asset", source: "<html>" } }
    for (const f of faces) bundle[f.built] = { type: "asset", source: f.built }
    const { files } = await builtWorker(bundle)
    expect(faces).toHaveLength(7)
    expect(files.filter((f) => f.includes("inter-"))).toEqual(["assets/inter-latin-wght-normal-Ab_c-123.woff2"])
  })

  // Vite writes a file under assetsInlineLimit (4 kB) into the CSS; a larger one would be a file nobody precaches.
  it("keeps the Turkish letters' face small enough to come with the CSS", () => {
    expect(readFileSync(new URL("./inter-turkish.woff2", import.meta.url)).length).toBeLessThan(4096)
  })

  it("keeps every Inter letter Turkish, English and the app's own text use", () => {
    const text =
      "abcçdefgğhıijklmnoöprsştuüvyzABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZqwxQWX0123456789₺€.,:;!?'\"()-–—…" +
      readFileSync(new URL("./i18n.ts", import.meta.url), "utf8") +
      readFileSync(new URL("./meta.ts", import.meta.url), "utf8")
    const kept = [turkish, ...faces.filter((f) => !leftOutFont(f.built))]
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
