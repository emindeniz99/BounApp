import "@fontsource-variable/inter"
import "./index.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router"
import { App } from "./App"
import { API } from "./lib/api"
import "./lib/install" // listens for the browser's install prompt from the first moment
import { loadTrackers } from "./lib/trackers"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)

// Offline support and installing (src/sw.js). Only a build has the worker,
// so `pnpm dev` never serves from a cache.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const sw = navigator.serviceWorker
  const firstVisit = !sw.controller
  addEventListener("load", () => {
    sw.register(`${import.meta.env.BASE_URL}sw.js`).catch((err: unknown) => console.warn("service worker not registered:", err))
  })
  // On the first visit the data came before the worker; hand it the URLs so
  // the menu just read also opens offline.
  if (firstVisit) {
    void sw.ready.then((reg) => {
      const api = new URL(API, location.href).href
      const urls = performance.getEntriesByType("resource").map((e) => e.name).filter((u) => u.startsWith(api))
      reg.active?.postMessage({ type: "keep-api", urls })
    })
  }
}

// Sentry and Hotjar (src/lib/trackers.ts) on the real site only, so a local
// preview or a test run sends nothing.
if (import.meta.env.PROD && location.hostname === "boun.app") addEventListener("load", loadTrackers)
