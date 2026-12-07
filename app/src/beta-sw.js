// Served as /beta/sw.js. The app moved from boun.app/beta/ to boun.app/, and
// a phone that opened the beta still has the beta's worker for /beta/. Its
// next update check finds this file: it takes over, removes its own
// registration, and reloads the beta's open pages, which /beta/'s redirect
// pages then send to the same page at the root. It handles no requests.
self.addEventListener("install", () => self.skipWaiting())

self.addEventListener("activate", (event) => {
  event.waitUntil(
    self.registration
      .unregister()
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((clients) => Promise.all(clients.map((c) => c.navigate(c.url).catch(() => undefined)))),
  )
})
