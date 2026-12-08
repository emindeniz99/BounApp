// A price shown as current must be the one the cafeteria last announced: a
// student budgets on it. The fixture is the prices.json the data job wrote
// from the site's price announcements on 2026-12-07 (job/prices.py).
import { readFileSync } from "node:fs"
import { expect, test, vi } from "vitest"
import type { Announcement, Announcements, Prices, SiteTable } from "./api"
import { currentPrices, lira, siteFrom, studentHistory } from "./prices"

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
  expect(student?.announcement?.id).toBe("7001")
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
  // The 2026-12-08 file adds job/prices_earlier.json's points (2016-2023). A
  // reader must tell a news report from the cafeteria's own announcement, so
  // every earlier point carries its kind and no announcement carries one.
  const withEarlier: Prices = JSON.parse(readFileSync(new URL("fixtures/prices-2026-12-08.json", import.meta.url), "utf8"))
  const lunch = studentHistory(withEarlier, "lunch")
  expect(lunch.map((p) => [p.from, p.amount, p.source])).toEqual([
    ["2016-11-18", 1.5, "news"],
    ["2017-09-01", 2.5, "news"],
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

test("a point whose source gives no date of the change stays approximate, with its school year", () => {
  // 1,50 ₺ is known only to apply in November 2016 and 2,50 ₺ only for the
  // 2017-2018 school year; read as exact, the rows would invent two dates of change.
  const withEarlier: Prices = JSON.parse(readFileSync(new URL("fixtures/prices-2026-12-08.json", import.meta.url), "utf8"))
  const lunch = studentHistory(withEarlier, "lunch")
  expect(lunch.slice(0, 3).map((p) => [p.amount, p.approximate, p.period])).toEqual([
    [1.5, "by", undefined],
    [2.5, "school_year", "2017-2018"],
    [3.75, undefined, undefined],
  ])
  // Only points from the job's earlier list can be approximate: an announcement is dated by the cafeteria.
  expect(lunch.filter((p) => p.approximate).every((p) => p.source === "news" || p.source === "report")).toBe(true)
})

test("a point picked by hand never becomes the current price, whatever its date", () => {
  // Earlier points are news and reports: the job drops any dated on or after an
  // announcement, and even one that slipped through must not stand in for the
  // cafeteria's own announcement or its home page table.
  const stray: Prices = {
    ...withSite,
    earlier: [{ meal: "lunch", amount: 99, as_written: "99 TL", from: "2027-01-01", date_basis: "by", approximate: true, source: "news", url: "https://example.org/x", quote: "x" }],
  }
  expect(currentPrices(stray, LISTED)[0]?.site?.table.prices.map((p) => p.amount)).toEqual([70, 85, 85])
  const { site: _, ...noSite } = stray
  expect(currentPrices(noSite, LISTED)[0]?.update?.prices.map((p) => p.amount)).toEqual([65, 75, 75])
})

test("lira shows kuruş only when there are any", () => {
  expect(lira(75, "tr")).toBe("75 ₺")
  expect(lira(65.5, "tr")).toBe("65,50 ₺")
  expect(lira(65.5, "en")).toBe("65.50 ₺")
  expect(lira(1250, "tr")).toBe("1.250 ₺")
})

// The home page's price box (prices.json site, job/prices.py). On 2026-12-08 it
// charged 70, 85, 85 ₺ to students while the newest announcement (6742) said
// 65, 75, 75 ₺ from 2026-07-01, and the app showed the announcement's.
const withSite: Prices = JSON.parse(readFileSync(new URL("fixtures/prices-site-2026-12-08.json", import.meta.url), "utf8"))
const site = withSite.site as NonNullable<Prices["site"]>
const studentTable = (amounts: [number, number, number], first_seen: string, stated?: string): SiteTable => ({
  first_seen,
  prices: (["breakfast", "lunch", "dinner"] as const).map((meal, i) => ({ meal, amount: amounts[i] as number })),
  ...(stated && { stated: { from: stated, url: "https://kurumsalveri.bogazici.edu.tr/x", quote: "as of" } }),
})
const withStudent = (...student: SiteTable[]): Prices => ({ ...withSite, site: { ...site, student } })

test("a home page table newer than the announcement gives the current prices", () => {
  // The page says 85 ₺ and a university page dates it 2026-10-15, after 6742's 2026-07-01.
  const [student, staff] = currentPrices(withSite, LISTED)
  expect(student?.announcement).toBeUndefined()
  expect(student?.site?.url).toBe("https://yemekhane.bogazici.edu.tr/tr")
  expect(student?.site?.table.prices.map((p) => p.amount)).toEqual([70, 85, 85])
  expect(siteFrom(student?.site?.table as SiteTable)).toBe("2026-10-15")
  // The page's staff table has 6973's amounts (it writes "79.800" for "79,800"): nothing new, the announcement stays.
  expect(staff?.announcement?.id).toBe("6973")
  expect(staff?.site).toBeUndefined()
})

test("a home page table with the announcement's amounts changes nothing", () => {
  // Read later than 6742's date, but it says what 6742 says: the dated announcement is the better source.
  const same = withStudent(studentTable([65, 75, 75], "2026-12-08"))
  const [student] = currentPrices(same, LISTED)
  expect(student?.announcement?.id).toBe("6742")
  expect(student?.site).toBeUndefined()
  expect(studentHistory(same, "lunch").some((p) => p.source === "site")).toBe(false)
})

test("without a home page table, as when the job could not read the box, the announcement stays current", () => {
  // The job writes no site until it has read one table; numbers are never guessed in its place.
  const { site: _, ...none } = withSite
  const [student] = currentPrices(none, LISTED)
  expect(student?.update?.prices.map((p) => p.amount)).toEqual([65, 75, 75])
  expect(studentHistory(none, "lunch").at(-1)).toEqual({ from: "2026-07-01", amount: 75, url: expect.stringContaining("/6742") })
})

test("a newer announcement wins over an older home page table, and an unread one shows only its link", () => {
  const announced: Prices = {
    ...withSite,
    updates: [
      { id: "7001", url: "https://yemekhane.bogazici.edu.tr/tr/announcements/x/7001", title: "Öğrenci", date: "2027-01-28", audience: "student", from: "2027-02-01",
        prices: [{ meal: "breakfast", amount: 80 }, { meal: "lunch", amount: 100 }, { meal: "dinner", amount: 100 }] },
      ...withSite.updates,
    ],
  }
  const newer: Announcements = { announcements: [a("7001", "2027-01-28", "Öğrenci Yemek Ücretlerinin Güncellenmesi"), ...LISTED.announcements], prices: { student: "7001", staff: "6973" } }
  expect(currentPrices(announced, newer)[0]?.update?.prices[1]?.amount).toBe(100)
  // The site's 85 ₺ stays in the history, between 6742's 75 ₺ and 7001's 100 ₺.
  expect(studentHistory(announced, "lunch").slice(-3).map((p) => [p.from, p.amount, p.source])).toEqual([
    ["2026-07-01", 75, undefined],
    ["2026-10-15", 85, "site"],
    ["2027-02-01", 100, undefined],
  ])
  // Posted after the table was dated but not read: a link, never the page's older numbers.
  const [unread] = currentPrices(withSite, newer)
  expect(unread?.announcement?.id).toBe("7001")
  expect(unread?.update).toBeUndefined()
  expect(unread?.site).toBeUndefined()
})

test("a table with no stated date counts from the day it was first read, and loses a tie", () => {
  const undated = withStudent(studentTable([70, 85, 85], "2026-12-08"))
  expect(currentPrices(undated, LISTED)[0]?.site?.table.first_seen).toBe("2026-12-08")
  const tie = withStudent(studentTable([70, 85, 85], "2026-07-01"))
  expect(currentPrices(tie, LISTED)[0]?.announcement?.id).toBe("6742")
})

test("every table the page has shown stays in the lunch history, and the newest is current", () => {
  // The job adds a changed table in front and keeps the old one: 85 ₺ was never
  // announced, so after the next rise the old table is its only record.
  const raised = withStudent(studentTable([80, 95, 95], "2027-02-06"), studentTable([70, 85, 85], "2026-12-08", "2026-10-15"))
  expect(currentPrices(raised, LISTED)[0]?.site?.table.prices[1]?.amount).toBe(95)
  expect(studentHistory(raised, "lunch").slice(-3).map((p) => [p.from, p.amount, p.source, p.url])).toEqual([
    ["2026-07-01", 75, undefined, expect.stringContaining("/6742")],
    ["2026-10-15", 85, "site", "https://yemekhane.bogazici.edu.tr/tr"],
    ["2027-02-06", 95, "site", "https://yemekhane.bogazici.edu.tr/tr"],
  ])
})

test("a table the page showed before its announcement adds no row of its own", () => {
  // Seen on 2027-01-25, then announced from 2027-02-01 with the same amounts: one change, one row.
  const early = withStudent(studentTable([80, 95, 95], "2027-01-25"), studentTable([70, 85, 85], "2026-12-08", "2026-10-15"))
  const announced: Prices = {
    ...early,
    updates: [{ id: "7001", url: "https://yemekhane.bogazici.edu.tr/tr/announcements/x/7001", title: "Öğrenci", date: "2027-01-28", audience: "student", from: "2027-02-01",
      prices: [{ meal: "breakfast", amount: 80 }, { meal: "lunch", amount: 95 }, { meal: "dinner", amount: 95 }] }, ...early.updates],
  }
  expect(studentHistory(announced, "lunch").slice(-2).map((p) => [p.from, p.amount, p.source])).toEqual([
    ["2026-10-15", 85, "site"],
    ["2027-02-01", 95, undefined],
  ])
})

test("which price is current follows from the files alone, never from the clock", () => {
  // The app may run weeks after the last data run; the answer must not move with the phone's date.
  const answers = ["2026-12-08T09:00:00+03:00", "2027-06-01T09:00:00+03:00"].map((now) => {
    vi.useFakeTimers({ now: new Date(now) })
    try {
      return JSON.stringify([currentPrices(withSite, LISTED), studentHistory(withSite, "lunch")])
    } finally {
      vi.useRealTimers()
    }
  })
  expect(answers[0]).toBe(answers[1])
})
