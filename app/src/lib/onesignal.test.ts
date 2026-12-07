// Favorite-dish alerts reach a student only if the tag the app sets is the
// tag job/push.py filters on, and only while the tags fit OneSignal's per-user
// limit: an addTags over it fails silently, so every favorite would go quiet.
import { describe, expect, test } from "vitest"
import { nameKey } from "./favorites"
import { FAVORITE_TAG_LIMIT, favoriteAlerts, favoriteTag, favoriteTagChanges } from "./onesignal"

describe("favoriteTag", () => {
  test("is the tag job/push.py computes for the same name key", () => {
    // The same vectors as job/tests/test_push.py.
    expect(favoriteTag("et haşlama")).toBe("fav_a9b4661e")
    expect(favoriteTag("imam bayıldı")).toBe("fav_9077d0bd")
    expect(favoriteTag("ıspanak graten")).toBe("fav_a074f9c5")
    // FNV-1a's published 32-bit vectors
    expect(favoriteTag("a")).toBe("fav_e40c292c")
    expect(favoriteTag("foobar")).toBe("fav_bf9cf968")
  })

  test("follows the stored name key, so Turkish case and spacing give one tag", () => {
    expect(favoriteTag(nameKey("İMAM  Bayıldı"))).toBe(favoriteTag("imam bayıldı"))
    expect(favoriteTag(nameKey("Ispanak Graten"))).toBe("fav_a074f9c5")
  })
})

describe("favoriteTagChanges", () => {
  test("adds a tag per favorite with the value 1", () => {
    expect(favoriteTagChanges(["et haşlama"], {})).toEqual({ remove: [], add: { fav_a9b4661e: "1" } })
  })

  test("removes the tag of a favorite no longer kept, and leaves other tags alone", () => {
    const tags = { fav_a9b4661e: "1", fav_9077d0bd: "1", campus: "kuzey" }
    expect(favoriteTagChanges(["imam bayıldı"], tags)).toEqual({ remove: ["fav_a9b4661e"], add: {} })
    expect(favoriteTagChanges([], tags).remove).toEqual(["fav_a9b4661e", "fav_9077d0bd"])
  })

  test("never asks for more favorite tags than the free plan holds: the last added win", () => {
    const favorites = Array.from({ length: 9 }, (_, i) => `yemek ${i}`)
    const { add } = favoriteTagChanges(favorites, {})
    expect(Object.keys(add)).toHaveLength(FAVORITE_TAG_LIMIT)
    expect(add).toHaveProperty(favoriteTag("yemek 8"))
    expect(add).not.toHaveProperty(favoriteTag("yemek 0"))
  })

  test("at the limit, the removal comes with the addition that replaces it", () => {
    const old = Array.from({ length: FAVORITE_TAG_LIMIT }, (_, i) => `yemek ${i}`)
    const tags = Object.fromEntries(old.map((k) => [favoriteTag(k), "1"]))
    expect(favoriteTagChanges([...old, "yeni"], tags)).toEqual({ remove: [favoriteTag("yemek 0")], add: { [favoriteTag("yeni")]: "1" } })
  })
})

test("favorite alerts stay off until the job may send them", () => {
  // job/push.py refuses --favorites --post; turning tags on alone would send
  // favorites to OneSignal for nothing.
  expect(favoriteAlerts).toBe(false)
})
