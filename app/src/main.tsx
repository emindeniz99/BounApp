import "@fontsource-variable/inter"
import "./index.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router"
import { App } from "./App"
import { API, load } from "./lib/api"
import "./lib/install" // listens for the browser's install prompt from the first moment
import { loadOneSignal, pushEnabled } from "./lib/onesignal"
import { loadTrackers } from "./lib/trackers"
import { tabOf } from "./meta"
import { preload, preloadView } from "./tabs"

/** Files the page asked for before this ran (index.html), which the first screen shows. */
declare global {
  interface Window {
    opening?: string[]
  }
}
/** Usually they are here by now, and then the first paint is the menu itself: with a skeleton first, React
 * would keep it for 300 ms. On a network where they are not, the frame and the skeleton show after this long. */
const WAIT_MS = 200
const data = Promise.race([Promise.allSettled((window.opening ?? []).map((file) => load(file))), new Promise((done) => setTimeout(done, WAIT_MS))])

// While a tab or a page switch takes longer than 100 ms, React 19.3 asks the browser's Navigation API to go to
// the page it is on, only for the loading sign, and answers that request itself. In WebKit and Firefox the page
// sometimes really loaded again in the middle of the switch (3 of 24 taps on CI, none of 80 without the API).
// React has no option for it, and does without the API in an older browser.
Object.defineProperty(window, "navigation", { value: undefined })

// The first render waits for the opening tab's code (tabs.tsx), if it is not
// Bugün's. If that fails, the app renders anyway and the tab loads lazily.
preloadView(location.search)
void Promise.allSettled([preload(tabOf(location.pathname)), data])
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
  // On the first visit the data came before the worker, so the menu just read would not open offline; hand
  // the worker each file's URL once the file is here. Not one list when the worker is ready: a file still on
  // its way then, or asked for before the worker took over the page, would be in neither.
  if (firstVisit) {
    void sw.ready.then((reg) => {
      const api = new URL(API, location.href).href
      new PerformanceObserver((list) => {
        // workerStart: the worker answered this one, and keeps it by itself
        const missed = (list.getEntries() as PerformanceResourceTiming[]).filter((e) => e.name.startsWith(api) && !e.workerStart)
        if (missed.length > 0) reg.active?.postMessage({ type: "keep-api", urls: missed.map((e) => e.name) })
      }).observe({ type: "resource", buffered: true })
    })
  }
}

// Sentry and Hotjar (src/lib/trackers.ts) on the real site only, so a local
// preview or a test run sends nothing.
if (import.meta.env.PROD && location.hostname === "boun.app") addEventListener("load", loadTrackers)
// OneSignal (src/lib/onesignal.ts) on the same terms.
if (pushEnabled) addEventListener("load", loadOneSignal)
