// A price shown as current must be the one the cafeteria last announced: a
// student budgets on it. The fixture is the prices.json the data job wrote
// from the site's price announcements on 2026-12-07 (job/prices.py).
import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import type { Announcement, Announcements, Prices } from "./api"
import { currentPrices, lira, studentHistory } from "./prices"

const prices: Prices = JSON.parse(readFileSync(new URL("fixtures/prices-2026-12-07.json", import.meta.url), "utf8"))

const a = (id: string, date: string, title: string): Announcement => ({
  id,
  url: `https://yemekhane.bogazici.edu.tr/tr/announcements/x/${id}`,
  title,
  date,
  body: "",
  first_seen: "2026-12-07",
})
const LISTED: Announcements = {
  announcements: [
    a("6973", "2026-10-16", "Personel ve Misafir Yemek Ücretlerinin Güncellenmesi"),
    a("6742", "2026-06-30", "Öğrenci Yemek Ücretlerinin Güncellenmesi"),
  ],
  prices: { student: "6742", staff: "6973" },
}

test("the newest announcement of each audience gives the current prices, students first", () => {
  const [student, staff] = currentPrices(prices, LISTED)
  expect(student?.audience).toBe("student")
  expect(student?.update?.from).toBe("2026-07-01")
  expect(student?.update?.prices.map((p) => [p.meal, p.amount])).toEqual([
    ["breakfast", 65],
    ["lunch", 75],
    ["dinner", 75],
  ])
  expect(staff?.update?.prices[0]).toEqual({ group: "≤ 79,800 ₺", amount: 90 })
})

test("an announcement newer than prices.json shows as a link, never with the older numbers", () => {
  // The job has not read 7001 yet (or could not): 6742's 75 ₺ is no longer the price.
  const newer: Announcements = {
    announcements: [a("7001", "2027-01-30", "Öğrenci Yemek Ücretlerinin Güncellenmesi"), ...LISTED.announcements],
    prices: { student: "7001", staff: "6973" },
  }
  const [student] = currentPrices(prices, newer)
  expect(student?.announcement.id).toBe("7001")
  expect(student?.update).toBeUndefined()
})

test("an update the job could not read, or a missing prices.json, leaves only links", () => {
  // 6712 (2025-02) has a price inside a row's label; the job kept no numbers.
  const unread: Announcements = { announcements: [a("6712", "2025-02-10", "Personel ve Misafir Yemek Ücretlerinin Güncellenmesi Hakkında")], prices: { staff: "6712" } }
  expect(currentPrices(prices, unread)).toEqual([{ audience: "staff", announcement: unread.announcements[0] }])
  expect(currentPrices(null, LISTED).map((c) => [c.audience, c.update])).toEqual([
    ["student", undefined],
    ["staff", undefined],
  ])
  expect(currentPrices(prices, null)).toEqual([])
})

test("the student lunch history runs oldest first from the date each price applied", () => {
  expect(studentHistory(prices, "lunch").map((p) => [p.from, p.amount])).toEqual([
    ["2024-09-01", 30],
    ["2025-02-01", 40],
    ["2025-09-05", 50],
    ["2026-02-01", 60],
    ["2026-07-01", 75],
  ])
  expect(studentHistory(prices, "lunch").every((p) => p.url.startsWith("https://yemekhane.bogazici.edu.tr/tr/announcements/"))).toBe(true)
  expect(studentHistory(null, "lunch")).toEqual([])
})

test("prices from before the announcements lead the history and keep their source kind", () => {
  // The 2026-12-08 file adds job/prices_earlier.json's points (2018-2023). A
  // reader must tell a news report from the cafeteria's own announcement, so
  // every earlier point carries its kind and no announcement carries one.
  const withEarlier: Prices = JSON.parse(readFileSync(new URL("fixtures/prices-2026-12-08.json", import.meta.url), "utf8"))
  const lunch = studentHistory(withEarlier, "lunch")
  expect(lunch.map((p) => [p.from, p.amount, p.source])).toEqual([
    ["2018-08-08", 3.75, "news"],
    ["2020-02-19", 4.1, "news"],
    ["2022-09-01", 7.5, "news"],
    ["2023-09-01", 15, "report"],
    ["2024-09-01", 30, undefined],
    ["2025-02-01", 40, undefined],
    ["2025-09-05", 50, undefined],
    ["2026-02-01", 60, undefined],
    ["2026-07-01", 75, undefined],
  ])
  for (const p of lunch) expect(p.url.startsWith("https://yemekhane.bogazici.edu.tr/tr/announcements/")).toBe(!p.source)
  expect(studentHistory(withEarlier, "breakfast").every((p) => !p.source)).toBe(true) // no breakfast point was picked
})

test("lira shows kuruş only when there are any", () => {
  expect(lira(75, "tr")).toBe("75 ₺")
  expect(lira(65.5, "tr")).toBe("65,50 ₺")
  expect(lira(65.5, "en")).toBe("65.50 ₺")
  expect(lira(1250, "tr")).toBe("1.250 ₺")
})
