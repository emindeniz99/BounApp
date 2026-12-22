// Each page's screen: the tabs and /status/. Bugün is in the main bundle, as most visits open it; the
// others load on first use. main.tsx waits for the screen of the tab a
// visit opens with (its page preloads the files: vite.config.ts), so the first
// paint shows the whole tab, not the frame and then the tab. Measured with
// Lighthouse, the two-step paint put Menü's LCP after its data requests.
import { type ComponentType, lazy } from "react"
import type { PageKey } from "./routes"
import { Today } from "./screens/Today"

const LOAD: Record<Exclude<PageKey, "today">, () => Promise<ComponentType>> = {
  menu: () => import("./screens/Menu").then((m) => m.Menu),
  campus: () => import("./screens/Campus").then((m) => m.Campus),
  more: () => import("./screens/More").then((m) => m.More),
  status: () => import("./screens/Status").then((m) => m.Status),
}

const loaded: Partial<Record<PageKey, ComponentType>> = { today: Today }
const LAZY = {
  menu: lazy(() => LOAD.menu().then((C) => ({ default: C }))),
  campus: lazy(() => LOAD.campus().then((C) => ({ default: C }))),
  more: lazy(() => LOAD.more().then((C) => ({ default: C }))),
  status: lazy(() => LOAD.status().then((C) => ({ default: C }))),
}

/** Loads a tab's screen, so rendering it does not suspend. */
export async function preload(tab: PageKey): Promise<void> {
  if (tab !== "today" && !loaded[tab]) loaded[tab] = await LOAD[tab]()
}

/** A tab's screen: loaded already, or lazy (Shell's Suspense waits for it
 * while the old tab stays, as a tab switch is a transition). */
export function Screen({ tab }: { tab: PageKey }) {
  const Loaded = loaded[tab]
  if (Loaded) return <Loaded />
  const Lazy = LAZY[tab as Exclude<PageKey, "today">]
  return <Lazy />
}
