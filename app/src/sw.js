// The beta's service worker, served as /beta/sw.js and so scoped to /beta/.
// vite.config.ts fills in BUILD below with { version, files }: the build's
// files to precache and a hash that changes whenever one of them does.
//
// - files under /beta/: from the precache (their names are hashed)
// - pages under /beta/: the network first, the cached index.html offline
// - /api/v2/: the network first, the last good answer offline
// Every other request is left to the browser and never cached.
//
// A new build installs, takes over at once (skipWaiting, clients.claim) and
// drops the old precache, so the next page load runs the new version.

const BUILD = __BUILD__
const SHELL_PREFIX = "boun-app-shell-"
const SHELL = SHELL_PREFIX + BUILD.version
const API_CACHE = "boun-app-api"
const scope = new URL(self.registration.scope)
const API_PATH = "/api/v2/"
// The same file whatever the request's Origin or encoding: a server that
// answers "Vary: Origin" (vite preview does) must not turn a hit into a miss.
const MATCH = { ignoreVary: true }

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      // "reload" skips the HTTP cache, so index.html cannot be an older one
      .then((cache) => cache.addAll(BUILD.files.map((f) => new Request(new URL(f, scope), { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  )
})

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
  if (url.origin !== scope.origin) return
  if (url.pathname.startsWith(API_PATH)) event.respondWith(networkFirst(event))
  else if (!url.pathname.startsWith(scope.pathname)) return
  else if (req.mode === "navigate") event.respondWith(page(req))
  else event.respondWith(fromShell(req))
})

// The first visit reads its data before this worker controls the page, so
// the page sends those /api/v2/ URLs here to be kept for offline use. A file
// that cannot be fetched now is simply not kept.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "keep-api") return
  const urls = event.data.urls.map((u) => new URL(u)).filter((u) => u.origin === scope.origin && u.pathname.startsWith(API_PATH))
  event.waitUntil(
    caches.open(API_CACHE).then((cache) =>
      Promise.all(urls.map((u) => fetch(u.href).then((res) => (res.ok ? cache.put(u.href, res) : undefined), () => undefined))),
    ),
  )
})

async function networkFirst(event) {
  const cache = await caches.open(API_CACHE)
  try {
    const res = await fetch(event.request)
    if (res.ok) event.waitUntil(cache.put(event.request, res.clone()))
    return res
  } catch (err) {
    const hit = await cache.match(event.request, MATCH)
    if (hit) return hit
    throw err
  }
}

// Every tab's page is the same index.html, so one cached copy serves them all.
async function page(req) {
  try {
    return await fetch(req)
  } catch (err) {
    const hit = await caches.open(SHELL).then((cache) => cache.match(new URL("index.html", scope).href, MATCH))
    if (hit) return hit
    throw err
  }
}

async function fromShell(req) {
  const hit = await caches.open(SHELL).then((cache) => cache.match(req, MATCH))
  return hit ?? fetch(req)
}
