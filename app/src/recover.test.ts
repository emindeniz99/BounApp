// The inline script in index.html that recovers a page a deploy left behind:
// the page names /assets/ files that are gone, so the app would never start
// and only the no-JavaScript text would show. It must reload into the new
// build, and it must never reload in a loop: a phone stuck reloading is worse
// than the text.
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

const INDEX = readFileSync(new URL("../index.html", import.meta.url), "utf8")
const SCRIPT = [...INDEX.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((s) => s.includes("boun.app:recovered"))!
const ORIGIN = "https://boun.app"

type Target = { tagName: string; src?: string; href?: string }

/** A tab: each page load runs the script with the build its HTML names; the
 * session's storage outlives reloads, as sessionStorage does. */
function tab({ online = true, storage = true } = {}) {
  const session = new Map<string, string>()
  const fetched: { url: string; cache?: string }[] = []
  let reloads = 0
  let listeners = new Map<string, (event: unknown) => void>()
  const sessionStorage = {
    getItem: (k: string) => {
      if (!storage) throw new DOMException("denied", "SecurityError")
      return session.get(k) ?? null
    },
    setItem: (k: string, v: string) => {
      if (!storage) throw new DOMException("denied", "SecurityError")
      session.set(k, v)
    },
  }
  function load(build: string) {
    listeners = new Map()
    const document = { querySelector: () => ({ src: `${ORIGIN}/assets/index-${build}.js` }) }
    const location = { href: `${ORIGIN}/campus/`, origin: ORIGIN, reload: () => void reloads++ }
    const fetch = async (url: string, init: { cache?: string }) => {
      fetched.push({ url, cache: init.cache })
      return new Response("page")
    }
    const addEventListener = (type: string, fn: (event: unknown) => void) => listeners.set(type, fn)
    new Function("addEventListener", "document", "navigator", "sessionStorage", "location", "fetch", SCRIPT)(
      addEventListener,
      document,
      { onLine: online },
      sessionStorage,
      location,
      fetch,
    )
  }
  async function fail(target: Target) {
    listeners.get("error")!({ target })
    await new Promise((r) => setTimeout(r))
  }
  async function chunkFails() {
    listeners.get("vite:preloadError")!({ payload: new Error("Failed to fetch dynamically imported module") })
    await new Promise((r) => setTimeout(r))
  }
  return { load, fail, chunkFails, fetched, reloads: () => reloads }
}

const script = (build: string): Target => ({ tagName: "SCRIPT", src: `${ORIGIN}/assets/index-${build}.js` })

describe("recovering a page a deploy left behind", () => {
  it("fetches the page fresh and reloads when its build's script is gone", async () => {
    const t = tab()
    t.load("A")
    await t.fail(script("A"))
    expect(t.fetched).toEqual([{ url: `${ORIGIN}/campus/`, cache: "reload" }])
    expect(t.reloads()).toBe(1)
  })

  // If the reload brings the same page back (a cache that would not let go,
  // or a deploy that really lacks the file), it must stop there.
  it("reloads at most once for a build of the page, so it cannot loop", async () => {
    const t = tab()
    for (let i = 0; i < 3; i++) {
      t.load("A")
      await t.fail(script("A"))
      await t.chunkFails()
    }
    expect(t.reloads()).toBe(1)
  })

  // A tab stays open for days: a later deploy can take the new build's chunks
  // away too, and that tab deserves its one reload as well.
  it("recovers again when a later build's screen cannot load", async () => {
    const t = tab()
    t.load("A")
    await t.fail(script("A"))
    t.load("B")
    await t.chunkFails()
    t.load("B")
    await t.chunkFails()
    expect(t.reloads()).toBe(2)
  })

  it("recovers from a missing stylesheet as from a missing script", async () => {
    const t = tab()
    t.load("A")
    await t.fail({ tagName: "LINK", href: `${ORIGIN}/assets/index-A.css` })
    expect(t.reloads()).toBe(1)
  })

  it("ignores what a deploy does not take away: other hosts, other folders, images", async () => {
    const t = tab()
    t.load("A")
    await t.fail({ tagName: "SCRIPT", src: "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js" })
    await t.fail({ tagName: "LINK", href: `${ORIGIN}/api/v2/academic/index.json` })
    await t.fail({ tagName: "IMG", src: `${ORIGIN}/assets/x.png` })
    expect(t.reloads()).toBe(0)
  })

  // Offline the reload would only show the browser's error page instead of
  // the cached app; without storage it could not tell its second try.
  it("does nothing offline or without storage", async () => {
    for (const t of [tab({ online: false }), tab({ storage: false })]) {
      t.load("A")
      await t.fail(script("A"))
      await t.chunkFails()
      expect(t.fetched).toEqual([])
      expect(t.reloads()).toBe(0)
    }
  })

  // Vite puts the app's script and stylesheet at the end of <head>; the
  // listener must be in place before they can fail.
  it("comes before the app's own script in index.html", () => {
    expect(INDEX.indexOf("boun.app:recovered")).toBeGreaterThan(0)
    expect(INDEX.indexOf("boun.app:recovered")).toBeLessThan(INDEX.indexOf('<script type="module"'))
  })
})
