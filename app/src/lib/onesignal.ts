// OneSignal web push, with the classic page's app, so its subscribers keep
// getting notifications. The classic page ran SDK v15 (OneSignalSDK.js) with
// its worker at /OneSignalSDKWorker.js, scope /. This is v16, loaded the way
// OneSignal's v15 to v16 guide shows (OneSignalSDK.page.js, OneSignalDeferred):
// https://github.com/OneSignal/OneSignal-Website-SDK/blob/main/MIGRATION_GUIDE.md
//
// The worker keeps its URL and scope, as OneSignal's guide to the v16 user
// model asks ("Keep the file path the same. Just update the importScripts
// URL."), so the push subscriptions of the scope / carry over:
// https://documentation.onesignal.com/docs/en/device-user-model-web-sdk-mapping
// That file is now the app's worker (src/sw.js), which imports OneSignal's,
// as OneSignal documents for a site with its own worker:
// https://documentation.onesignal.com/docs/en/onesignal-service-worker
// The app is set up as a "Typical Site" in OneSignal's dashboard, where the
// dashboard sets the worker's path and serviceWorkerPath is ignored (SDK
// 160900 registered /OneSignalSDKWorker.js when init said "sw.js"), so the
// options below only repeat the dashboard's default.
//
// manifest.json keeps the classic page's gcm_sender_id: subscriptions made
// before VAPID were made with it.
//
// Loaded on boun.app only (OneSignal's app accepts no other origin), after
// the page has loaded, like lib/trackers.ts.
import { useSyncExternalStore } from "react"

const APP_ID = "16a94c8d-5853-4ef9-b16e-a46f7d509fc2"
const SDK = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js"

type OneSignalApi = {
  init(options: { appId: string; serviceWorkerPath: string; serviceWorkerParam: { scope: string } }): Promise<void>
  Notifications: {
    isPushSupported(): boolean
    permissionNative: NotificationPermission
    addEventListener(event: "permissionChange", listener: () => void): void
  }
  User: {
    PushSubscription: {
      optedIn?: boolean
      optIn(): Promise<void>
      optOut(): Promise<void>
      addEventListener(event: "change", listener: () => void): void
    }
  }
}

declare global {
  interface Window {
    OneSignalDeferred?: ((onesignal: OneSignalApi) => void | Promise<void>)[]
  }
}

/** What the Daha tab's notifications row shows. */
export type PushState = "loading" | "unsupported" | "blocked" | "off" | "on"

export function pushState(supported: boolean, permission: NotificationPermission, optedIn: boolean | undefined): PushState {
  if (!supported) return "unsupported"
  if (permission === "denied") return "blocked"
  return optedIn && permission === "granted" ? "on" : "off"
}

/** Whether this page loads OneSignal at all: the real site's build. */
export const pushEnabled = import.meta.env.PROD && typeof location !== "undefined" && location.hostname === "boun.app"

let state: PushState | null = pushEnabled ? "loading" : null
let api: OneSignalApi | null = null
const listeners = new Set<() => void>()

function set(next: PushState) {
  state = next
  listeners.forEach((l) => l())
}

function refresh() {
  if (!api) return
  set(pushState(api.Notifications.isPushSupported(), api.Notifications.permissionNative, api.User.PushSubscription.optedIn))
}

export function loadOneSignal() {
  const deferred = (window.OneSignalDeferred ??= [])
  deferred.push(async (onesignal) => {
    try {
      await onesignal.init({ appId: APP_ID, serviceWorkerPath: "OneSignalSDKWorker.js", serviceWorkerParam: { scope: "/" } })
    } catch (err) {
      console.warn("OneSignal did not start:", err)
      set("unsupported")
      return
    }
    api = onesignal
    onesignal.Notifications.addEventListener("permissionChange", refresh)
    onesignal.User.PushSubscription.addEventListener("change", refresh)
    refresh()
  })
  const el = Object.assign(document.createElement("script"), { src: SDK, defer: true })
  el.onerror = () => set("unsupported")
  document.head.append(el)
}

/** Subscribes, asking for permission first if the browser has not been asked, or unsubscribes. */
export async function togglePush() {
  if (!api) return
  if (state === "on") await api.User.PushSubscription.optOut()
  else await api.User.PushSubscription.optIn()
  refresh()
}

/** The row's state, or null where OneSignal is not loaded (any host but boun.app). */
export function usePushState(): PushState | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}
