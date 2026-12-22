// boun.app's service worker, served as /OneSignalSDKWorker.js (vite.config.ts
// says why) and scoped to the whole site.
// vite.config.ts fills in BUILD below with { version, files, hashes, pages }:
// the build's files to precache, a hash that changes whenever one of them
// does, the SHA-256 (hex, cut short) of each file whose name has no hash in
// it, and the app's pages (routes.ts).
//
// - the app's files: from the precache (their names are hashed)
// - the app's pages (/, /menu/, ...): the network first, the cached
//   index.html when it fails (offline, a server error, no answer in 4 s)
// - /api/v2/: the network first, the last good answer when it fails; a 404
//   is an answer (a day without a menu), so it is passed on
// - dish photos (photos/*.webp): the cache first, the latest 60 kept
// - film posters from TMDB (image.tmdb.org/t/p/...), asked for with CORS by
//   the film sheet: the cache first, the latest 30 kept
// Every other request (/2019/, /api/, the old root files, other hosts) is
// left to the browser and never cached.
//
// A new build installs, copying the files it shares with the old precache
// instead of downloading them again, takes over at once
// (skipWaiting, clients.claim) and drops the old precache, so the next page
// load runs the new version.
//
// The same file is also served as /OneSignalSDKUpdaterWorker.js, /pr-sw.js
// and /pwabuilder-sw.js: the classic page's other workers at the scope /. A
// browser that still has one of them checks that URL for updates and so
// installs this worker in its place.

// One worker per scope, so OneSignal's push handling lives in this one, as
// OneSignal documents for a site with its own worker: "add the OneSignal
// importScripts line to your existing service worker file" (lib/onesignal.ts).
// https://documentation.onesignal.com/docs/en/onesignal-service-worker
// Only on boun.app, like the page's SDK; a blocked CDN costs push, not the
// worker.
if (self.location.hostname === "boun.app") {
  try {
    importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js")
  } catch (err) {
    console.warn("OneSignal's worker did not load:", err)
  }
}

const BUILD = __BUILD__
const SHELL_PREFIX = "boun-app-shell-"
const SHELL = SHELL_PREFIX + BUILD.version
const API_CACHE = "boun-app-api"
// The app's root: the folder this file is served from, whatever the
// registration's scope.
const ROOT = new URL("./", self.location.href)
const API_PATH = "/api/v2/"
const FILES = new Set(BUILD.files.map((f) => new URL(f, ROOT).href))
const HASHES = new Map(Object.entries(BUILD.hashes).map(([f, hash]) => [new URL(f, ROOT).href, hash]))
const PAGES = new Set(
  BUILD.pages.flatMap((p) => {
    const page = new URL(p ? `${p}/` : "", ROOT).pathname
    return [page, `${page}index.html`, page.length > 1 ? page.slice(0, -1) : page]
  }),
)
// The same file whatever the request's Origin or encoding: a server that
// answers "Vary: Origin" (vite preview does) must not turn a hit into a miss.
const MATCH = { ignoreVary: true }

// Vite names the files it builds assets/<name>-<hash>.<ext>, the hash taken
// from the content: under the same URL, the same bytes. public/ has no
// assets/ folder (vite.config.ts checks), so nothing else matches.
const HASHED = /\/assets\/[^/]+-[\w-]{8}\.\w+$/

// The same build can install twice: the page registers this file, and on
// boun.app OneSignal registers it again with its own query. The precache of
// a version never changes, so the second install fetches only what is missing.
// A new build copies the files it shares with the previous build from that
// build's precache, so an update downloads only the files that changed:
// - a hashed file (assets/) when the old precache has its URL, since the
//   name is taken from the content;
// - an unhashed one (index.html, manifest.json, icons, photos.json) when the
//   bytes the old precache holds hash to BUILD.hashes. The worker hashes the
//   copy it actually holds rather than trusting a record of what the old
//   build meant to hold: a copy fetched from a cache that was out of date, or
//   kept by a worker from before BUILD had hashes, is copied only if its bytes
//   are right. The server cannot decide this for the worker: GitHub Pages
//   gives every file a new ETag and Last-Modified on each deploy, so a
//   conditional request answers 200 with the whole file even when it is
//   unchanged.
// Every other file is fetched.
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL)
      const have = new Set((await cache.keys()).map((r) => r.url))
      const missing = [...FILES].filter((f) => !have.has(f))
      const names = await caches.keys()
      const old = await Promise.all(names.filter((k) => k.startsWith(SHELL_PREFIX) && k !== SHELL).map((k) => caches.open(k)))
      const fetched = []
      await Promise.all(
        missing.map(async (f) => {
          const hash = HASHES.get(f)
          if (HASHED.test(f) || hash) {
            for (const c of old) {
              const hit = await c.match(f, MATCH)
              if (hit && (HASHED.test(f) || (await sha256(hit.clone())).startsWith(hash))) return cache.put(f, hit)
            }
          }
          fetched.push(f)
        }),
      )
      // "reload" skips the HTTP cache, so index.html cannot be an older one
      await cache.addAll(fetched.map((f) => new Request(f, { cache: "reload" })))
      await self.skipWaiting()
    })(),
  )
})

async function sha256(res) {
  const digest = await crypto.subtle.digest("SHA-256", await res.arrayBuffer())
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(SHELL_PREFIX) && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const req = event.request
  if (req.method !== "GET") return
  const url = new URL(req.url)
  if (isPoster(url, req)) {
    event.respondWith(cacheFirst(event, POSTER_CACHE, POSTER_LIMIT))
    return
  }
  if (url.origin !== ROOT.origin) return
  if (url.pathname.startsWith(API_PATH)) event.respondWith(networkFirst(event))
  else if (isPhoto(url)) event.respondWith(cacheFirst(event, PHOTO_CACHE, PHOTO_LIMIT))
  else if (req.mode === "navigate") {
    if (PAGES.has(url.pathname)) event.respondWith(page(req))
  } else if (FILES.has(url.origin + url.pathname)) event.respondWith(fromShell(req))
})

// The first visit reads its data before this worker controls the page, so
// the page sends those /api/v2/ URLs here to be kept for offline use. A file
// that cannot be fetched now is simply not kept.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "keep-api") return
  const urls = event.data.urls.map((u) => new URL(u)).filter((u) => u.origin === ROOT.origin && u.pathname.startsWith(API_PATH))
  event.waitUntil(
    caches.open(API_CACHE).then((cache) =>
      Promise.all(urls.map((u) => fetch(u.href).then((res) => (res.ok ? cache.put(u.href, res) : undefined), () => undefined))),
    ),
  )
})

// How long the network may take while the phone holds a copy: a Wi-Fi that
// accepts the connection and never answers must not hide it. A screen reads
// some files one after the other, so once a wait has run out the next ones are
// short, until the network answers again.
const PATIENCE = 4000
const SHORT_PATIENCE = 500
let silent = false

/** The network's answer, or the copy when the network fails, answers with an
 * error other than 404, or keeps silent. Without a copy, whatever the network
 * does. A redirect (status 0 here) goes back to the browser to follow. */
async function orCopy(network, copy) {
  const answer = network.then(
    (res) => {
      silent = false
      return res
    },
    () => undefined,
  )
  let timer
  const wait = new Promise((done) => {
    timer = setTimeout(
      () => {
        silent = true
        done()
      },
      silent ? SHORT_PATIENCE : PATIENCE,
    )
  })
  const res = await Promise.race([answer, wait])
  clearTimeout(timer)
  if (res && (res.status < 400 || res.status === 404)) return res
  return (await copy()) ?? network
}

/** A cached file, or undefined when there is none or the browser cannot open
 * its caches (a full or damaged disk): the network may still have it. */
const cached = (name, req) =>
  caches
    .open(name)
    .then((cache) => cache.match(req, MATCH))
    .catch(() => undefined)

function networkFirst(event) {
  const req = event.request
  const network = fetch(req)
  // Kept even when the answer comes after the copy was shown.
  const keep = async (res) => {
    if (res.ok) {
      const copy = res.clone() // before the page reads it
      await (await caches.open(API_CACHE)).put(req, copy)
    } else if (res.status === 404 && new URL(req.url).pathname.startsWith(`${API_PATH}days/`)) {
      await (await caches.open(API_CACHE)).delete(req, MATCH) // a menu taken back must not return offline
    }
  }
  event.waitUntil(network.then(keep).catch(() => undefined))
  return orCopy(network, async () => {
    const hit = await cached(API_CACHE, req)
    if (!hit) return undefined
    // The header tells the page (lib/api.ts) to ask again soon.
    const headers = new Headers(hit.headers)
    headers.set("X-From-Cache", "1")
    return new Response(hit.body, { headers })
  })
}

// Every tab's page is the same index.html, so one cached copy serves them all.
// "no-cache" asks the server whether the browser's copy is still current
// (GitHub Pages answers 304 if so) instead of taking a copy up to 10 minutes
// old, which can name files a deploy since then took away. Passing it keeps
// the request's redirect mode ("manual"), so a redirect (/menu to /menu/)
// still goes back to the browser to follow, and its credentials.
const page = (req) => orCopy(fetch(req, { cache: "no-cache" }), () => cached(SHELL, new URL("index.html", ROOT).href))

// Dish photos (photos/*.webp) are left out of the precache, so a new build
// does not download all of them again. Each one seen is kept, cache first,
// and only the latest PHOTO_LIMIT stay; a photo never changes under its name.
const PHOTO_CACHE = "boun-app-photos"
const PHOTO_LIMIT = 60
const isPhoto = (url) => url.pathname.startsWith(`${ROOT.pathname}photos/`) && url.pathname.endsWith(".webp")

// Film posters the same way, in a cache of their own. TMDB names a poster by
// its content too. Only a CORS request: an opaque answer could not be checked
// and would cost the phone megabytes of storage quota each.
const POSTER_CACHE = "boun-app-posters"
const POSTER_LIMIT = 30
const isPoster = (url, req) => url.origin === "https://image.tmdb.org" && url.pathname.startsWith("/t/p/") && req.mode === "cors"

async function cacheFirst(event, name, limit) {
  const hit = await cached(name, event.request)
  if (hit) return hit
  const res = await fetch(event.request)
  if (res.ok) {
    const copy = res.clone()
    const keep = async () => {
      const cache = await caches.open(name)
      await cache.put(event.request, copy)
      const keys = await cache.keys()
      await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((k) => cache.delete(k)))
    }
    event.waitUntil(keep().catch(() => undefined))
  }
  return res
}

async function fromShell(req) {
  return (await cached(SHELL, req)) ?? fetch(req)
}
