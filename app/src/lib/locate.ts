// Picking the student's campus from where the phone is (Daha › Ayarlar).
//
// The position is read by the browser and compared with the campus centres
// here, on the phone. It is never sent anywhere and never stored: only the
// campus it picks is saved, as if the student had chosen it.
//
// The permission prompt comes only from turning the setting on (or the
// "Şimdi bul" button). The silent updates, at app start and when the page is
// shown again, ask the Permissions API first and read the position only when
// it is already granted, so the app never nags.
import { useEffect, useSyncExternalStore } from "react"
import { COORDS } from "./coords"
import type { CampusId } from "./hours"
import { getPrefs, setPrefs } from "./prefs"

/** How far from a campus centre still counts as on that campus. Kuzey,
 * Güney and Hisar are a few hundred metres apart, so between them the
 * nearest wins; Kilyos is 17 km north of them. */
export const ON_CAMPUS_M = 1500

type Point = readonly [lat: number, lon: number]

/** Great-circle distance in metres (haversine). */
export function distance(a: Point, b: Point): number {
  const rad = Math.PI / 180
  const dLat = (b[0] - a[0]) * rad
  const dLon = (b[1] - a[1]) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

/** The campus the point is on, or null when it is on none of them. */
export function nearestCampus(lat: number, lon: number): CampusId | null {
  let best: CampusId | null = null
  let bestM = Infinity
  for (const [id, centre] of Object.entries(COORDS) as [CampusId, Point][]) {
    const m = distance([lat, lon], centre)
    if (m < bestM) [best, bestM] = [id, m]
  }
  return bestM <= ON_CAMPUS_M ? best : null
}

/** What the setting's row says while it is on. */
export type LocateStatus =
  | { kind: "idle" } // nothing checked yet this visit
  | { kind: "locating" }
  | { kind: "found"; campus: CampusId }
  | { kind: "away" } // not on a campus: the last choice stays
  | { kind: "denied" }
  | { kind: "unsupported" } // no geolocation in this browser
  | { kind: "tap" } // permission not granted yet, or no Permissions API: only a tap may ask
  | { kind: "failed" } // timed out or no position

// A tap may show the prompt; a cached position up to 10 minutes old is fine.
const ASK: PositionOptions = { enableHighAccuracy: false, timeout: 10_000, maximumAge: 10 * 60_000 }
const SILENT: PositionOptions = { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 }

let status: LocateStatus = { kind: "idle" }
let busy = false
const listeners = new Set<() => void>()

function set(next: LocateStatus) {
  status = next
  listeners.forEach((l) => l())
}

function locate(options: PositionOptions, silent: boolean): Promise<void> {
  busy = true
  if (!silent) set({ kind: "locating" })
  return new Promise((resolve) => {
    const done = (next: LocateStatus, campus?: CampusId) => {
      busy = false
      // turned off, or a campus picked by hand, while the phone looked: that choice wins
      if (getPrefs().autoCampus) {
        if (campus) setPrefs({ campus })
        set(next)
      }
      resolve()
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const campus = nearestCampus(pos.coords.latitude, pos.coords.longitude)
        if (campus) done({ kind: "found", campus }, campus)
        else done({ kind: "away" })
      },
      // 1 is GeolocationPositionError.PERMISSION_DENIED
      (err) => done({ kind: err.code === 1 ? "denied" : "failed" }),
      options,
    )
  })
}

/** Turns the setting on and reads the position: the one place the app may
 * make the browser ask for location. Also the "Şimdi bul" button. */
export function pickFromLocation(): Promise<void> {
  setPrefs({ autoCampus: true })
  if (!("geolocation" in navigator)) {
    set({ kind: "unsupported" })
    return Promise.resolve()
  }
  if (busy) return Promise.resolve()
  return locate(ASK, false)
}

export function stopAutoCampus() {
  setPrefs({ autoCampus: false })
  set({ kind: "idle" })
}

/** The silent update: reads the position only if permission is already granted. */
export async function refresh(): Promise<void> {
  if (busy || !getPrefs().autoCampus) return
  if (!("geolocation" in navigator)) return set({ kind: "unsupported" })
  let state: PermissionState
  try {
    state = (await navigator.permissions.query({ name: "geolocation" })).state
  } catch {
    // no Permissions API (or no geolocation in it): asking blindly could prompt, so wait for a tap
    return set({ kind: "tap" })
  }
  if (busy || !getPrefs().autoCampus) return
  if (state === "granted") return locate(SILENT, true)
  set({ kind: state === "denied" ? "denied" : "tap" })
}

/** While the setting is on: update at start and whenever the page is shown again. */
export function useAutoCampus(on: boolean) {
  useEffect(() => {
    if (!on) return
    void refresh()
    const onShow = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    document.addEventListener("visibilitychange", onShow)
    return () => document.removeEventListener("visibilitychange", onShow)
  }, [on])
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useLocateStatus(): LocateStatus {
  return useSyncExternalStore(subscribe, () => status)
}
