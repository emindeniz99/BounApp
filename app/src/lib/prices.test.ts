// A price shown as current must be the one the cafeteria last announced: a
// student budgets on it. The fixture is the prices.json the data job wrote
// from the site's price announcements on 2026-12-07 (job/prices.py).
import { readFileSync } from "node:fs"
import { expect, test, vi } from "vitest"
import type { Announcement, Announcements, Prices, SiteTable } from "./api"
import { currentPrices, lira, mainMealHistory, siteFrom, studentHistory, studentTiles } from "./prices"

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

const withEarlier: Prices = JSON.parse(readFileSync(new URL("fixtures/prices-2026-12-08.json", import.meta.url), "utf8"))

test("prices from before the announcements lead the history and keep their source kind", () => {
  // The 2026-12-08 file adds job/prices_earlier.json's points (2008-2023). A
  // reader must tell a news report, a guide or a blog from the cafeteria's own
  // announcement, so every earlier point carries its kind and no announcement carries one.
  const lunch = studentHistory(withEarlier, "lunch")
  expect(lunch.map((p) => [p.from, p.amount, p.source])).toEqual([
    ["2008-11-17", 4.5, "news"],
    ["2008-11-17", 2.25, "news"],
    ["2015-09-19", 1.5, "blog"],
    ["2016-05-25", 1.3, "guide"],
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
})

test("the breakfast line carries breakfast's own prices, not lunch's", () => {
  // Breakfast is the cheaper meal and rose on its own steps (2,50 to 2,60 ₺ in
  // 2020 while lunch went 3,75 to 4,10 ₺); a line built from lunch would show
  // a student the wrong price for every year.
  const breakfast = studentHistory(withEarlier, "breakfast")
  expect(breakfast.map((p) => [p.from, p.amount, p.source])).toEqual([
    ["2016-11-18", 1, "news"],
    ["2017-09-01", 1.5, "report"],
    ["2018-08-08", 2.5, "news"],
    ["2020-02-19", 2.6, "news"],
    ["2022-09-01", 5, "news"],
    ["2023-09-01", 10, "report"],
    ["2024-09-01", 20, undefined],
    ["2025-02-01", 30, undefined],
    ["2025-09-05", 40, undefined],
    ["2026-02-01", 50, undefined],
    ["2026-07-01", 65, undefined],
  ])
  const lunch = new Map(studentHistory(withEarlier, "lunch").map((p) => [p.from, p.amount]))
  for (const p of breakfast) expect(p.amount).toBeLessThan(lunch.get(p.from) as number)
})

test("lunch and dinner cost the same wherever a source gives both, so one line shows them", () => {
  // The app's "Öğle ve akşam" line prints lunch's amounts; it is only honest
  // while every announcement, home page table and point picked by hand agrees.
  for (const doc of [withEarlier, withSite]) {
    const dinner = new Map(studentHistory(doc, "dinner").map((p) => [p.from, p.amount]))
    const both = studentHistory(doc, "lunch").filter((p) => dinner.has(p.from))
    expect(both.length).toBeGreaterThanOrEqual(10)
    for (const p of both) expect([p.from, p.amount]).toEqual([p.from, dinner.get(p.from)])
    // So the line is lunch's, with no dinner mark anywhere.
    expect(mainMealHistory(doc)).toEqual(studentHistory(doc, "lunch"))
  }
})

test("a dinner price that differs from lunch's stays visible in the lunch and dinner line", () => {
  // Should the cafeteria ever price dinner apart, folding it into lunch's line
  // would hide a price a student pays.
  const update = (id: string, from: string, lunch: number, dinner: number) => ({
    id, url: `https://yemekhane.bogazici.edu.tr/tr/announcements/x/${id}`, title: "Öğrenci", date: from, audience: "student" as const, from,
    prices: [{ meal: "breakfast" as const, amount: 10 }, { meal: "lunch" as const, amount: lunch }, { meal: "dinner" as const, amount: dinner }],
  })
  const split: Prices = { source: "x", updates: [update("2", "2027-09-01", 100, 110), update("1", "2027-02-01", 90, 90)] }
  expect(mainMealHistory(split).map((p) => [p.from, p.amount, p.dinner])).toEqual([
    ["2027-02-01", 90, undefined],
    ["2027-09-01", 100, 110],
  ])
  // A dinner price with no lunch price on its date gets a row of its own.
  const dinnerOnly: Prices = {
    source: "x",
    updates: [],
    earlier: [{ meal: "dinner", amount: 3, as_written: "3 TL", from: "2019-01-01", date_basis: "effective", source: "news", url: "https://example.org/d", published: "2019-01-01", quote: "akşam 3 TL" }],
  }
  expect(mainMealHistory(dinnerOnly)).toEqual([{ from: "2019-01-01", amount: 3, url: "https://example.org/d", source: "news", only: "dinner" }])
})

test("one tile for lunch and dinner while they cost the same, a tile each when they differ", () => {
  // Three tiles with two equal numbers read as three prices; a merged tile over
  // two different prices would hide one.
  const tiles = (lunch: number, dinner: number) =>
    studentTiles([{ meal: "breakfast", amount: 70 }, { meal: "lunch", amount: lunch }, { meal: "dinner", amount: dinner }]).map((t) => [t.meal, t.amount])
  expect(tiles(85, 85)).toEqual([
    ["breakfast", 70],
    ["lunchDinner", 85],
  ])
  expect(tiles(85, 95)).toEqual([
    ["breakfast", 70],
    ["lunch", 85],
    ["dinner", 95],
  ])
})

test("a point whose source gives no date of the change stays approximate, with its school year", () => {
  // 1,50 ₺ is known only to apply in November 2016 and 2,50 ₺ only for the
  // 2017-2018 school year; read as exact, the rows would invent two dates of change.
  const lunch = studentHistory(withEarlier, "lunch")
  expect(lunch.slice(4, 7).map((p) => [p.amount, p.approximate, p.period])).toEqual([
    [1.5, "by", undefined],
    [2.5, "school_year", "2017-2018"],
    [3.75, undefined, undefined],
  ])
  // The blog and the guide give only a date their price applied on.
  expect(lunch.filter((p) => p.source === "blog" || p.source === "guide").map((p) => p.approximate)).toEqual(["by", "by"])
  // Only points from the job's earlier list can be approximate: an announcement is dated by the cafeteria.
  expect(lunch.filter((p) => p.approximate).every((p) => p.source && p.source !== "site")).toBe(true)
})

test("a price for one campus, of a meal the source does not name, keeps both marks", () => {
  // bianet 2008 gives Kilyos's price only and says the main campus kept another;
  // unmarked, 4,50 ₺ would read as what every student paid for lunch.
  const kilyos = studentHistory(withEarlier, "lunch").filter((p) => p.campus)
  expect(kilyos.map((p) => [p.from, p.amount, p.campus, p.unnamedMeal, p.approximate])).toEqual([
    ["2008-11-17", 4.5, "Kilyos", true, "by"],
    ["2008-11-17", 2.25, "Kilyos", true, undefined],
  ])
  expect(studentHistory(withEarlier, "lunch").filter((p) => !p.campus).every((p) => !p.unnamedMeal)).toBe(true)
})

test("a point picked by hand never becomes the current price, whatever its date", () => {
  // Earlier points are news and reports: the job drops any dated on or after an
  // announcement, and even one that slipped through must not stand in for the
  // cafeteria's own announcement or its home page table.
  const point = { as_written: "99 TL", from: "2027-01-01", date_basis: "by", approximate: true, source: "news", url: "https://example.org/x", quote: "x" } as const
  const stray: Prices = {
    ...withSite,
    earlier: [{ ...point, meal: "lunch", amount: 99 }, { ...point, meal: "breakfast", amount: 9 }],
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
