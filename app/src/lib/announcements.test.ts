// Bugün shows a cafeteria announcement as news for a week; a closure
// shown late, or years of old notices shown as new, would mislead. Kampüs
// links the price announcements instead of copying numbers out of prose.
import { describe, expect, test } from "vitest"
import { isNew, newAnnouncements, priceLinks } from "./announcements"
import type { Announcement, Announcements } from "./api"

const a = (id: string, date: string, first_seen: string, title = `Duyuru ${id}`): Announcement => ({
  id,
  url: `https://yemekhane.bogazici.edu.tr/tr/announcements/x/${id}`,
  title,
  date,
  body: "",
  first_seen,
})

describe("isNew", () => {
  test("an announcement is news from the day it is first seen for seven days", () => {
    const closure = a("9002", "2026-12-07", "2026-12-07")
    expect(isNew(closure, "2026-12-07")).toBe(true)
    expect(isNew(closure, "2026-12-13")).toBe(true)
    expect(isNew(closure, "2026-12-14")).toBe(false)
  })

  test("the backlog of the job's first run is not news", () => {
    // The job's first run on 2026-12-07 saw 8981, published on 2026-11-13.
    expect(isNew(a("8981", "2026-11-13", "2026-12-07"), "2026-12-07")).toBe(false)
    // Seen up to a week late (the job was down) still counts.
    expect(isNew(a("9001", "2026-11-30", "2026-12-07"), "2026-12-07")).toBe(true)
  })
})

test("newAnnouncements keeps the file's order and survives a missing file", () => {
  const doc: Announcements = {
    announcements: [a("9002", "2026-12-07", "2026-12-07"), a("9001", "2026-12-06", "2026-12-06"), a("8981", "2026-11-13", "2026-12-01")],
  }
  expect(newAnnouncements(doc, "2026-12-07").map((x) => x.id)).toEqual(["9002", "9001"])
  expect(newAnnouncements(null, "2026-12-07")).toEqual([])
})

test("priceLinks puts students first and skips an id the list no longer has", () => {
  const doc: Announcements = {
    announcements: [
      a("6973", "2026-10-16", "2026-12-07", "Personel ve Misafir Yemek Ücretlerinin Güncellenmesi"),
      a("6742", "2026-06-30", "2026-12-07", "Öğrenci Yemek Ücretlerinin Güncellenmesi"),
    ],
    prices: { student: "6742", staff: "6973" },
  }
  expect(priceLinks(doc).map((p) => [p.audience, p.announcement.id])).toEqual([
    ["student", "6742"],
    ["staff", "6973"],
  ])
  expect(priceLinks({ ...doc, prices: { student: "1" } })).toEqual([])
  expect(priceLinks(null)).toEqual([])
})
