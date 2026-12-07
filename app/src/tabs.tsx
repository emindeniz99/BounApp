// Each tab's screen. Bugün is in the main bundle, as most visits open it; the
// other tabs load on first use. main.tsx waits for the screen of the tab a
// visit opens with (its page preloads the files: vite.config.ts), so the first
// paint shows the whole tab, not the frame and then the tab. Measured with
// Lighthouse, the two-step paint put Menü's LCP after its data requests.
import { type ComponentType, lazy } from "react"
import type { TabKey } from "./routes"
import { Today } from "./screens/Today"

const LOAD: Record<Exclude<TabKey, "today">, () => Promise<ComponentType>> = {
  menu: () => import("./screens/Menu").then((m) => m.Menu),
  campus: () => import("./screens/Campus").then((m) => m.Campus),
  more: () => import("./screens/More").then((m) => m.More),
}

const loaded: Partial<Record<TabKey, ComponentType>> = { today: Today }
const LAZY = {
  menu: lazy(() => LOAD.menu().then((C) => ({ default: C }))),
  campus: lazy(() => LOAD.campus().then((C) => ({ default: C }))),
  more: lazy(() => LOAD.more().then((C) => ({ default: C }))),
}

/** Loads a tab's screen, so rendering it does not suspend. */
export async function preload(tab: TabKey): Promise<void> {
  if (tab !== "today" && !loaded[tab]) loaded[tab] = await LOAD[tab]()
}

/** A tab's screen: loaded already, or lazy (Shell's Suspense waits for it
 * while the old tab stays, as a tab switch is a transition). */
export function Screen({ tab }: { tab: TabKey }) {
  const Loaded = loaded[tab]
  if (Loaded) return <Loaded />
  const Lazy = LAZY[tab as Exclude<TabKey, "today">]
  return <Lazy />
}
