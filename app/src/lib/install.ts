// Adding boun.app to the home screen, as the classic page explained it.
// Chrome and Edge offer an install prompt (beforeinstallprompt) once, early,
// often before the Daha tab is open, so this module listens from the start
// and keeps the event until the student presses the button.
import { useSyncExternalStore } from "react"

type InstallPrompt = Event & { prompt(): Promise<void> }

export type Platform = "ios" | "android" | "other"

/**
 * Which hint fits the phone. iPadOS 13+ says it is a Mac; only its touch
 * screen tells it apart, and it needs the Safari hint like an iPhone.
 */
export function platform(userAgent: string, maxTouchPoints: number): Platform {
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return "ios"
  if (/Android/.test(userAgent)) return "android"
  return "other"
}

/** Already opened from the home screen: nothing to install. */
export function standalone(): boolean {
  return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true
}

let deferred: InstallPrompt | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

if (typeof window !== "undefined") {
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault() // the button below asks instead of the browser's own banner
    deferred = e as InstallPrompt
    changed()
  })
  addEventListener("appinstalled", () => {
    deferred = null
    changed()
  })
}

/** Shows the browser's install dialog. The event can be used once. */
export async function install() {
  const e = deferred
  deferred = null
  changed()
  await e?.prompt()
}

/** Whether the browser offered an install prompt that is still unused. */
export function useCanInstall(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => deferred !== null,
  )
}
