import "@fontsource-variable/inter"
import "./index.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router"
import { App } from "./App"
import { API } from "./lib/api"
import "./lib/install" // listens for the browser's install prompt from the first moment
import { loadOneSignal, pushEnabled } from "./lib/onesignal"
import { loadTrackers } from "./lib/trackers"
import { tabOf } from "./meta"
import { preload } from "./tabs"

// While a tab or a page switch takes longer than 100 ms, React 19.3 asks the browser's Navigation API to go to
// the page it is on, only for the loading sign, and catches that request itself. In Safari and Firefox the
// request can come after React has stopped listening, and the page loaded again in the middle of the switch.
// React has no option for it, and without the API it leaves it. Older browsers have none either.
Object.defineProperty(window, "navigation", { value: undefined })

// The first render waits for the opening tab's code (tabs.tsx), if it is not
// Bugün's. If that fails, the app renders anyway and the tab loads lazily.
void preload(tabOf(location.pathname))
  .catch(() => undefined)
  .then(() =>
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <App />
        </BrowserRouter>
      </StrictMode>,
    ),
  )

// Offline support and installing (src/sw.js). Only a build has the worker,
// so `pnpm dev` never serves from a cache.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const sw = navigator.serviceWorker
  const firstVisit = !sw.controller
  const script = new URL(`${import.meta.env.BASE_URL}OneSignalSDKWorker.js`, location.href)
  addEventListener("load", () => {
    sw.getRegistration(import.meta.env.BASE_URL)
      .then((reg) => {
        // OneSignal registers the same file with ?appId=...&sdkVersion=...
        // (lib/onesignal.ts). Registering it again without that query would
        // install the worker anew on every visit, so any query will do. A
        // classic-page worker at another URL (/pr-sw.js) is replaced.
        const worker = reg?.installing ?? reg?.waiting ?? reg?.active
        if (worker && new URL(worker.scriptURL).pathname === script.pathname) return
        return sw.register(script)
      })
      .catch((err: unknown) => console.warn("service worker not registered:", err))
  })
  // On the first visit the data came before the worker; hand it the URLs so
  // the menu just read also opens offline. An observer, as a slow file can
  // still be on its way when the worker is ready; what passes through the
  // worker (workerStart) it keeps by itself.
  if (firstVisit) {
    void sw.ready.then((reg) => {
      const api = new URL(API, location.href).href
      new PerformanceObserver((list) => {
        const files = list.getEntries() as PerformanceResourceTiming[]
        const urls = files.filter((f) => f.name.startsWith(api) && !f.workerStart).map((f) => f.name)
        if (urls.length) reg.active?.postMessage({ type: "keep-api", urls })
      }).observe({ type: "resource", buffered: true })
    })
  }
}

// Sentry and Hotjar (src/lib/trackers.ts) on the real site only, so a local
// preview or a test run sends nothing.
if (import.meta.env.PROD && location.hostname === "boun.app") addEventListener("load", loadTrackers)
// OneSignal (src/lib/onesignal.ts) on the same terms.
if (pushEnabled) addEventListener("load", loadOneSignal)
