// Kampüs's price section as the student gets it: the numbers when the newest
// announcement was read, its link otherwise, or the home page's table when it
// is newer. Rendered to HTML with the real prices.json of 2026-12-07 plus the
// job's earlier list (lib/fixtures, 2026-12-08), and the same with the home
// page's table of 2026-12-08, behind a stubbed fetch.
import { readFileSync } from "node:fs"
import { createElement } from "react"
import { prerender } from "react-dom/static"
import { afterEach, expect, test, vi } from "vitest"
import type { Announcements } from "../lib/api"

const PRICES = readFileSync(new URL("../lib/fixtures/prices-2026-12-08.json", import.meta.url), "utf8")
const WITH_SITE = readFileSync(new URL("../lib/fixtures/prices-site-2026-12-08.json", import.meta.url), "utf8")
const listed = (student: string): Announcements => ({
  announcements: [
    { id: "7001", url: "https://yemekhane.bogazici.edu.tr/tr/announcements/x/7001", title: "Öğrenci Yemek Ücretlerinin Güncellenmesi", date: "2027-01-30", body: "", first_seen: "2027-01-30" },
    { id: "6973", url: "https://yemekhane.bogazici.edu.tr/tr/announcements/x/6973", title: "Personel ve Misafir Yemek Ücretlerinin Güncellenmesi", date: "2026-10-16", body: "", first_seen: "2026-12-07" },
    { id: "6742", url: "https://yemekhane.bogazici.edu.tr/tr/announcements/x/6742", title: "Öğrenci Yemek Ücretlerinin Güncellenmesi", date: "2026-06-30", body: "", first_seen: "2026-12-07" },
  ],
  prices: { student, staff: "6973" },
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules() // api.ts caches each file for the visit
})

async function render(lang: "tr" | "en", student: string, prices = PRICES): Promise<string> {
  vi.resetModules() // a test may render twice
  const files: Record<string, string> = { "/api/v2/prices.json": prices, "/api/v2/announcements.json": JSON.stringify(listed(student)) }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(files[url] ?? "", { status: files[url] ? 200 : 404 })))
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ lang }), setItem: () => {} })
  vi.doMock("../lib/prefs", async (original) => {
    const prefs = await original<typeof import("../lib/prefs")>()
    return { ...prefs, usePrefs: () => prefs.getPrefs() } // no useSyncExternalStore on the server
  })
  const { Prices } = await import("./Campus")
  const { prelude } = await prerender(createElement(Prices))
  const html = await new Response(prelude).text()
  return html.replace(/<!-- -->/g, "")
}

test("the current student prices show as numbers with the date they apply from", async () => {
  const html = await render("tr", "6742")
  expect(html).toMatch(/Kahvaltı<\/dt><dd[^>]*>65 ₺<\/dd>.*Öğle<\/dt><dd[^>]*>75 ₺<\/dd>.*Akşam<\/dt><dd[^>]*>75 ₺<\/dd>/)
  expect(html).toContain("1 Temmuz 2026 itibarıyla · 30 Haziran 2026 tarihli duyuru")
  // Staff and guests: their rows sit behind a closed fold, so no link stands in for them.
  expect(html).toMatch(/aria-expanded="false"[^>]*>Personel ve misafir/)
  expect(html).not.toContain("/x/6973")
})

test("the lunch history lists every change oldest first, each row naming a source that is not an announcement", async () => {
  const html = await render("en", "6742")
  const rows = [...html.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1])
  expect(rows).toEqual([
    "In force in November 2016: 1.50 ₺ (news, approximate date)",
    "2017–18 school year: 2.50 ₺ (news, approximate date)",
    "August 2018: 3.75 ₺ (news)",
    "February 2020: 4.10 ₺ (news)",
    "September 2022: 7.50 ₺ (news)",
    "September 2023: 15 ₺ (report)",
    "September 2024: 30 ₺",
    "February 2025: 40 ₺",
    "September 2025: 50 ₺",
    "February 2026: 60 ₺",
    "July 2026: 75 ₺",
  ])
  expect(html).toContain("From 1 July 2026")
  expect(html).toContain("Since 2016. Rows before September 2024 come from news and university reports and may miss a change.")
})

test("a row whose source gives no date of the change is labelled approximate, in Turkish and English", async () => {
  // The owner accepts such rows only if nobody can take their month for the month the price changed.
  const tr = await render("tr", "6742")
  expect(tr).toMatch(/aria-label="Kasım 2016 tarihinde geçerli: 1,50 ₺ \(haber, yaklaşık tarih\)"[^>]*>.*?>≈ Kas 2016<\/span>/)
  expect(tr).toMatch(/aria-label="2017–18 öğretim yılı: 2,50 ₺ \(haber, yaklaşık tarih\)"[^>]*>.*?>2017–18<\/span>/)
  expect(tr).toContain("≈ işaretli satırda ücretin o ay geçerli olduğu biliniyor, ne zaman başladığı bilinmiyor. “2017–18” satırı bir öğretim yılı, kaynak tarih vermiyor.")
  const en = await render("en", "6742")
  expect(en).toMatch(/>≈ Nov 2016<\/span>/)
  expect(en).toContain("A row marked ≈ shows a month the price is known to have applied in, not when it began. The “2017–18” row is a school year; the source gives no date.")
  // A row with a stated date carries no approximate mark.
  expect(en).toMatch(/aria-label="August 2018: 3.75 ₺ \(news\)"[^>]*>.*?>Aug 2018<\/span>/)
})

test("past eight rows the ones from before the announcements fold away but stay in the page", async () => {
  // Eleven rows on a phone push the staff prices off screen; the folded rows
  // stay findable, and the announcements stay in view.
  const html = await render("tr", "6742")
  expect(html).toMatch(/aria-expanded="false"[^>]*>Daha eski: 2016–2023 \(6\)/)
  const panel = html.slice(html.indexOf("Daha eski"), html.indexOf("aria-label=\"Eylül 2024: 30 ₺\""))
  expect([...panel.matchAll(/aria-label="([^"]+)"/g)].length).toBe(6)
  expect(panel).toMatch(/<div[^>]*hidden=/) // closed, yet in the page
  expect(await render("en", "6742")).toMatch(/>Older: 2016–2023 \(6\)/)
})

test("a row from the news is marked as such and opens the article, not an announcement", async () => {
  // Readers trust a row as the university's own word unless told otherwise.
  const html = await render("tr", "6742")
  const row = html.match(/<a[^>]*href="([^"]+)"[^>]*aria-label="Ağustos 2018: 3,75 ₺ \(haber\)"[^>]*>(.*?)<\/a>/)
  expect(row?.[1]).toBe("https://bianet.org/haber/bogazici-universitesi-nde-yemekhane-zammina-karsi-kampanya-200263")
  expect(row?.[2]).toMatch(/>haber<\/span>/)
  const announced = html.match(/<a[^>]*aria-label="Eylül 2024: 30 ₺"[^>]*>(.*?)<\/a>/)
  expect(announced?.[1]).not.toMatch(/haber|rapor/)
  expect(html).toContain("2016 itibarıyla. Eylül 2024 öncesi satırlar haber ve üniversite raporlarından")
})

test("a newer announcement the job has not read gives its link and no old number", async () => {
  const html = await render("tr", "7001")
  expect(html).not.toMatch(/<dd[^>]*>65 ₺/)
  expect(html).toContain('href="https://yemekhane.bogazici.edu.tr/tr/announcements/x/7001"')
  expect(html).toContain("30 Ocak 2027 tarihli duyuru")
})

test("a newer table on the cafeteria's home page shows as current, naming the page and the stated date", async () => {
  // The page charged 85 ₺ for lunch while the newest announcement said 75 ₺;
  // the line must say where the number comes from, not call it an announcement.
  const html = await render("tr", "6742", WITH_SITE)
  expect(html).toMatch(/Kahvaltı<\/dt><dd[^>]*>70 ₺<\/dd>.*Öğle<\/dt><dd[^>]*>85 ₺<\/dd>.*Akşam<\/dt><dd[^>]*>85 ₺<\/dd>/)
  const source = html.match(/<a[^>]*href="([^"]+)"[^>]*>(15 Ekim 2026 itibarıyla · yemekhane sitesi)<svg/)
  expect(source?.[1]).toBe("https://yemekhane.bogazici.edu.tr/tr")
  expect(html).not.toContain("tarihli duyuru")
  expect(await render("en", "6742", WITH_SITE)).toContain("From 15 October 2026 · cafeteria website")
})

test("without a stated date the line says since when the page has shown the table", async () => {
  const doc = JSON.parse(WITH_SITE)
  delete doc.site.student[0].stated
  const html = await render("tr", "6742", JSON.stringify(doc))
  expect(html).toContain("yemekhane sitesinde, 8 Aralık 2026 tarihinden beri")
  expect(await render("en", "6742", JSON.stringify(doc))).toContain("On the cafeteria website since 8 December 2026")
})

test("the home page's table adds a lunch row marked site, after the last announcement", async () => {
  const rows = [...(await render("en", "6742", WITH_SITE)).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1])
  expect(rows.slice(-2)).toEqual(["July 2026: 75 ₺", "October 2026: 85 ₺ (site)"])
  const html = await render("tr", "6742", WITH_SITE)
  const row = html.match(/<a[^>]*href="([^"]+)"[^>]*aria-label="Ekim 2026: 85 ₺ \(site\)"[^>]*>(.*?)<\/a>/)
  expect(row?.[1]).toBe("https://yemekhane.bogazici.edu.tr/tr")
  expect(row?.[2]).toMatch(/>site<\/span>/)
  expect(html).toContain("“site” satırı bir duyurudan değil, yemekhane sitesindeki ücret tablosundan.")
})
