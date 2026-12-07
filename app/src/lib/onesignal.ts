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
import { useEffect, useSyncExternalStore } from "react"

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
    addTags(tags: Record<string, string>): void
    removeTags(keys: string[]): void
    getTags(): Record<string, string>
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

// Favorite-dish alerts, prepared but off. When on, a subscribed student's
// favorites become OneSignal tags, and job/push.py --favorites sends one push
// per dish served today to the subscribers with that dish's tag (a filter on
// the tag, OneSignal's create-message "filters"). Turning it on sends the
// favorites to OneSignal, so the line in lib/prefs.ts saying they never leave
// the phone must change with it; the hash in the tag key hides nothing, as
// anyone can hash every dish name.
//
// Tags: User.addTags, removeTags and getTags of the v16 SDK
// (https://documentation.onesignal.com/docs/en/web-sdk-reference#tags). The
// free plan allows 6 tags per user (https://onesignal.com/pricing), and an
// addTags over the limit fails silently and whole: a user at the limit gets
// no new tag until one is removed in an earlier request
// (https://documentation.onesignal.com/docs/en/add-user-data-tags#faq). So one
// tag per favorite, the 6 added last, and removals before additions.
export const favoriteAlerts = false
export const FAVORITE_TAG_LIMIT = 6
const TAG_PREFIX = "fav_"

/**
 * The tag key for a favorite's name key (lib/favorites.ts nameKey): "fav_"
 * and the FNV-1a 32-bit hash of its UTF-8 bytes in hex, as job/push.py
 * favorite_tag computes it. Short and ASCII, because OneSignal documents no
 * limit on a tag key's length or characters. The value is "1"; the job asks
 * only whether the tag exists.
 */
export function favoriteTag(key: string): string {
  let h = 0x811c9dc5
  for (const byte of new TextEncoder().encode(key)) h = Math.imul(h ^ byte, 0x01000193) >>> 0
  return TAG_PREFIX + h.toString(16).padStart(8, "0")
}

/** The tags to remove and add so the user's favorite tags match the favorites; other tags are left alone. */
export function favoriteTagChanges(favorites: readonly string[], tags: Record<string, string>): { remove: string[]; add: Record<string, string> } {
  const wanted = new Set(favorites.slice(-FAVORITE_TAG_LIMIT).map(favoriteTag))
  const remove = Object.keys(tags).filter((k) => k.startsWith(TAG_PREFIX) && !wanted.has(k))
  const add = Object.fromEntries([...wanted].filter((k) => !(k in tags)).map((k) => [k, "1"]))
  return { remove, add }
}

/** Keeps the favorite tags in step while push is on; does nothing while favoriteAlerts is off. */
export function useFavoriteTags(favorites: readonly string[]) {
  const push = usePushState()
  useEffect(() => {
    if (!favoriteAlerts || push !== "on" || !api) return
    const { remove, add } = favoriteTagChanges(favorites, api.User.getTags())
    if (remove.length) api.User.removeTags(remove)
    if (Object.keys(add).length) api.User.addTags(add)
  }, [favorites, push])
}
