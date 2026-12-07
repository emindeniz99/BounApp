// Picking the campus from the phone's location must pick the campus the
// student is standing on, keep their last choice when they are off campus,
// never override a campus they picked by hand, and never make the browser
// ask for location on its own (only a tap may).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { COORDS } from "./coords"
import { distance, nearestCampus, pickFromLocation, refresh } from "./locate"
import { getPrefs, setPrefs } from "./prefs"

const TAKSIM = [41.0369, 28.985] as const // Taksim Square, ~7 km from Güney
const KILYOS_GATE = [41.2425, 29.012] as const // on the Sarıtepe campus, ~0.4 km from its centre

describe("nearestCampus", () => {
  test("each campus centre is that campus", () => {
    for (const [id, [lat, lon]] of Object.entries(COORDS)) expect(nearestCampus(lat, lon)).toBe(id)
  })

  test("between Kuzey and Güney, a few hundred metres apart, the nearer one wins", () => {
    const [k, g] = [COORDS.kuzey, COORDS.guney]
    const at = (f: number) => [k[0] + (g[0] - k[0]) * f, k[1] + (g[1] - k[1]) * f] as const
    expect(distance(k, g)).toBeLessThan(1000)
    expect(nearestCampus(...at(0.3))).toBe("kuzey")
    expect(nearestCampus(...at(0.7))).toBe("guney")
  })

  test("Kilyos, 17 km north of the others, is found on its own", () => {
    expect(distance(COORDS.kilyos, COORDS.kuzey)).toBeGreaterThan(15_000)
    expect(nearestCampus(...KILYOS_GATE)).toBe("kilyos")
  })

  test("off campus is null, so the last choice stays", () => {
    expect(nearestCampus(...TAKSIM)).toBeNull()
  })

  test("on campus means within 1.5 km of a centre", () => {
    // due north of Kilyos, where no other campus is near
    const north = (m: number) => nearestCampus(COORDS.kilyos[0] + m / 111_195, COORDS.kilyos[1])
    expect(north(1400)).toBe("kilyos")
    expect(north(1600)).toBeNull()
  })
})

describe("updating the campus", () => {
  let getCurrentPosition: ReturnType<typeof vi.fn>
  let permission: PermissionState | "missing"
  let position: readonly [number, number] | "denied"

  beforeEach(() => {
    permission = "granted"
    position = COORDS.kuzey
    getCurrentPosition = vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => {
      if (position === "denied") fail({ code: 1 } as GeolocationPositionError)
      else ok({ coords: { latitude: position[0], longitude: position[1] } } as GeolocationPosition)
    })
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition },
      get permissions() {
        return permission === "missing" ? undefined : { query: async () => ({ state: permission }) }
      },
    })
    setPrefs({ campus: "guney", autoCampus: true })
  })

  afterEach(() => vi.unstubAllGlobals())

  test("with permission granted, the silent update moves to the campus the phone is on", async () => {
    await refresh()
    expect(getPrefs().campus).toBe("kuzey")
  })

  test("off campus, the silent update keeps the last campus", async () => {
    position = TAKSIM
    await refresh()
    expect(getCurrentPosition).toHaveBeenCalledOnce()
    expect(getPrefs().campus).toBe("guney")
  })

  test.each(["prompt", "denied", "missing"] as const)("permission %s: the silent update never reads the position, so no prompt appears", async (state) => {
    permission = state
    await refresh()
    expect(getCurrentPosition).not.toHaveBeenCalled()
    expect(getPrefs().campus).toBe("guney")
  })

  test("with the setting off, nothing is read", async () => {
    setPrefs({ autoCampus: false })
    await refresh()
    expect(getCurrentPosition).not.toHaveBeenCalled()
  })

  test("turning it on reads the position once, without high accuracy", async () => {
    setPrefs({ autoCampus: false })
    await pickFromLocation()
    expect(getPrefs()).toMatchObject({ autoCampus: true, campus: "kuzey" })
    expect(getCurrentPosition).toHaveBeenCalledOnce()
    expect(getCurrentPosition.mock.calls[0]![2]).toEqual({ enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 })
  })

  test("a campus picked by hand while the phone looks is not overridden", async () => {
    let answer: (() => void) | undefined
    getCurrentPosition.mockImplementation((ok: PositionCallback) => {
      answer = () => ok({ coords: { latitude: COORDS.kilyos[0], longitude: COORDS.kilyos[1] } } as GeolocationPosition)
    })
    const done = pickFromLocation()
    setPrefs({ campus: "hisar", autoCampus: false }) // what a manual pick does
    answer!()
    await done
    expect(getPrefs()).toMatchObject({ campus: "hisar", autoCampus: false })
  })
})
