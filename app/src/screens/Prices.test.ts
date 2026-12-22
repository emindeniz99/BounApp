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

/** One series of the history as rendered: "main" (lunch and dinner) or "breakfast"; main comes first. */
const panel = (html: string, series: "main" | "breakfast") => {
  const start = html.indexOf(`data-series="${series}"`)
  const end = series === "main" ? html.indexOf('data-series="breakfast"') : html.length
  return html.slice(html.lastIndexOf("<div", start), end)
}
/** The caption under a series' toggle, as text. */
const note = (html: string) => html.match(/<p[^>]*>(.*?)<\/p>/)?.[1]
const rows = (html: string) => [...html.matchAll(/<a [^>]*aria-label="([^"]+)"/g)].map((m) => m[1])

test("the current student prices show as numbers with the date they apply from", async () => {
  // Lunch and dinner cost the same, so they share one tile: three tiles with
  // two equal numbers read as three prices.
  const html = await render("tr", "6742")
  expect(html).toMatch(/Kahvaltı<\/dt><dd[^>]*>65 ₺<\/dd>.*Öğle ve akşam<\/dt><dd[^>]*>75 ₺<\/dd>/)
  expect(html).not.toMatch(/>Akşam<\/dt>/)
  expect(await render("en", "6742")).toMatch(/Breakfast<\/dt><dd[^>]*>65 ₺<\/dd>.*Lunch and dinner<\/dt><dd[^>]*>75 ₺<\/dd>/)
  expect(html).toContain("1 Temmuz 2026 itibarıyla · 30 Haziran 2026 tarihli duyuru")
  // Staff and guests: their rows sit behind a closed fold, so no link stands in for them.
  expect(html).toMatch(/aria-expanded="false"[^>]*>Personel ve misafir/)
  expect(html).not.toContain("/x/6973")
})

test("a dinner price of its own gets its own tile", async () => {
  const doc = JSON.parse(PRICES)
  const update = doc.updates.find((u: { id: string; audience: string }) => u.id === "6742" && u.audience === "student")
  update.prices = [{ meal: "breakfast", amount: 65 }, { meal: "lunch", amount: 75 }, { meal: "dinner", amount: 80 }]
  const html = await render("tr", "6742", JSON.stringify(doc))
  expect(html).toMatch(/Kahvaltı<\/dt><dd[^>]*>65 ₺<\/dd>.*Öğle<\/dt><dd[^>]*>75 ₺<\/dd>.*Akşam<\/dt><dd[^>]*>80 ₺<\/dd>/)
  expect(html).not.toContain("Öğle ve akşam</dt>")
  // And the history's lunch and dinner line prints it on its row instead of dropping it.
  expect(rows(panel(html, "main")).at(-1)).toBe("Tem 2026 75 ₺ akşam 80 ₺, Temmuz 2026")
})

test("the history opens on lunch and dinner, with breakfast one tap away", async () => {
  // Most students eat lunch or dinner; breakfast is cheaper and has its own line.
  const html = await render("tr", "6742")
  expect(html).toContain(">Öğrenci yemek ücreti</figcaption>")
  expect(html).toMatch(/aria-pressed="false"[^>]*>Kahvaltı<\/button>.*aria-pressed="true"[^>]*>Öğle ve akşam<\/button>/)
  expect(panel(html, "main")).not.toMatch(/^<div[^>]*hidden/)
  expect(panel(html, "breakfast")).toMatch(/^<div[^>]*hidden/)
  expect(await render("en", "6742")).toContain(">Student meal prices</figcaption>")
})

test("the breakfast series shows breakfast's prices, not lunch's, with its own note and fold", async () => {
  const html = await render("en", "6742")
  const breakfast = panel(html, "breakfast")
  expect(rows(breakfast)).toEqual([
    "≈ Nov 2016 1 ₺ news, In force in November 2016 (approximate date)",
    "2017–18 1.50 ₺ report, 2017–18 academic year (approximate date)",
    "Aug 2018 2.50 ₺ news, August 2018",
    "Feb 2020 2.60 ₺ news, February 2020",
    "Sept 2022 5 ₺ news, September 2022",
    "Sept 2023 10 ₺ report, September 2023",
    "Sept 2024 20 ₺, September 2024",
    "Feb 2025 30 ₺, February 2025",
    "Sept 2025 40 ₺, September 2025",
    "Feb 2026 50 ₺, February 2026",
    "Jul 2026 65 ₺, July 2026",
  ])
  expect(note(breakfast)).toBe("Rows before September 2024 are approximate; some may be missing.")
  expect(breakfast).toMatch(/>Older: 2016–2023 \(6\)/)
  expect(breakfast).not.toContain("Kilyos")
})

test("the lunch and dinner history lists every change oldest first, each row naming a source that is not an announcement", async () => {
  // A row's name starts with the text it shows, so voice control finds it, then gives the date in full.
  const html = await render("en", "6742")
  expect(rows(panel(html, "main"))).toEqual([
    "≈ Nov 2008 4.50 ₺ news · Kilyos, In force in November 2008 (approximate date, Kilyos only, meal not named)",
    "Nov 2008 2.25 ₺ news · Kilyos, November 2008 (Kilyos only, meal not named)",
    "≈ Sept 2015 1.50 ₺ blog, In force in September 2015 (approximate date)",
    "≈ May 2016 1.30 ₺ guide, In force in May 2016 (approximate date)",
    "≈ Nov 2016 1.50 ₺ news, In force in November 2016 (approximate date)",
    "2017–18 2.50 ₺ news, 2017–18 academic year (approximate date)",
    "Aug 2018 3.75 ₺ news, August 2018",
    "Feb 2020 4.10 ₺ news, February 2020",
    "Sept 2022 7.50 ₺ news, September 2022",
    "Sept 2023 15 ₺ report, September 2023",
    "Sept 2024 30 ₺, September 2024",
    "Feb 2025 40 ₺, February 2025",
    "Sept 2025 50 ₺, September 2025",
    "Feb 2026 60 ₺, February 2026",
    "Jul 2026 75 ₺, July 2026",
  ])
  expect(html).toContain("From 1 July 2026")
  expect(note(panel(html, "main"))).toBe("Rows before September 2024 are approximate; some may be missing.")
})

test("the note under the history is one line that still says the older rows are approximate and incomplete", async () => {
  // A paragraph of notes pushed the chart down on a phone; each row's mark and
  // link carry its own source now. What must not go is the warning that rows
  // from before the announcements are not the university's own record.
  const tr = await render("tr", "6742")
  expect(note(panel(tr, "main"))).toBe("Eylül 2024 öncesi satırlar yaklaşık, eksik olabilir.")
  expect(note(panel(tr, "breakfast"))).toBe("Eylül 2024 öncesi satırlar yaklaşık, eksik olabilir.")
  // Only announcements: nothing to warn about, so the line says what it covers.
  const announced = await render("tr", "6742", JSON.stringify({ ...JSON.parse(PRICES), earlier: [] }))
  expect(note(panel(announced, "main"))).toBe("Eylül 2024 itibarıyla her değişiklik.")
})

test("a row for one campus names it, and says the meal is not named", async () => {
  // bianet 2008 priced the Kilyos cafeteria only; read as lunch for everyone, 4,50 ₺ would mislead.
  const tr = panel(await render("tr", "6742"), "main")
  expect(tr).toMatch(/aria-label="≈ Kas 2008 4,50 ₺ haber · Kilyos, Kasım 2008 tarihinde geçerli \(yaklaşık tarih, yalnız Kilyos, öğün belirtilmemiş\)"[^>]*>.*?>haber · Kilyos<\/span>/)
  const en = panel(await render("en", "6742"), "main")
  // A guide and a blog are marked as such, in both languages.
  expect(tr).toMatch(/>rehber<\/span>/)
  expect(tr).toMatch(/>blog<\/span>/)
  expect(en).toMatch(/>guide<\/span>/)
})

test("a row whose source gives no date of the change is labelled approximate, in Turkish and English", async () => {
  // The owner accepts such rows only if nobody can take their month for the month the price changed.
  const tr = panel(await render("tr", "6742"), "main")
  expect(tr).toMatch(/aria-label="≈ Kas 2016 1,50 ₺ haber, Kasım 2016 tarihinde geçerli \(yaklaşık tarih\)"[^>]*>.*?>≈ Kas 2016<\/span>/)
  expect(tr).toMatch(/aria-label="2017–18 2,50 ₺ haber, 2017–18 öğretim yılı \(yaklaşık tarih\)"[^>]*>.*?>2017–18<\/span>/)
  const en = panel(await render("en", "6742"), "main")
  expect(en).toMatch(/>≈ Nov 2016<\/span>/)
  // A row with a stated date carries no approximate mark.
  expect(en).toMatch(/aria-label="Aug 2018 3.75 ₺ news, August 2018"[^>]*>.*?>Aug 2018<\/span>/)
})

test("past eight rows the ones from before the announcements fold away but stay in the page", async () => {
  // Eleven rows on a phone push the staff prices off screen; the folded rows
  // stay findable, and the announcements stay in view.
  const html = panel(await render("tr", "6742"), "main")
  expect(html).toMatch(/aria-expanded="false"[^>]*>Daha eski: 2008–2023 \(10\)/)
  const folded = html.slice(html.indexOf("Daha eski"), html.indexOf("aria-label=\"Eyl 2024 30 ₺, Eylül 2024\""))
  expect(rows(folded).length).toBe(10)
  expect(folded).toMatch(/<div[^>]*hidden=/) // closed, yet in the page
  expect(panel(await render("en", "6742"), "main")).toMatch(/>Older: 2008–2023 \(10\)/)
})

test("a row from the news is marked as such and opens the article, not an announcement", async () => {
  // Readers trust a row as the university's own word unless told otherwise.
  const html = panel(await render("tr", "6742"), "main")
  const row = html.match(/<a[^>]*href="([^"]+)"[^>]*aria-label="Ağu 2018 3,75 ₺ haber, Ağustos 2018"[^>]*>(.*?)<\/a>/)
  expect(row?.[1]).toBe("https://bianet.org/haber/bogazici-universitesi-nde-yemekhane-zammina-karsi-kampanya-200263")
  expect(row?.[2]).toMatch(/>haber<\/span>/)
  const announced = html.match(/<a[^>]*aria-label="Eyl 2024 30 ₺, Eylül 2024"[^>]*>(.*?)<\/a>/)
  expect(announced?.[1]).not.toMatch(/haber|rapor/)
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
  expect(html).toMatch(/Kahvaltı<\/dt><dd[^>]*>70 ₺<\/dd>.*Öğle ve akşam<\/dt><dd[^>]*>85 ₺<\/dd>/)
  const source = html.match(/<a[^>]*href="([^"]+)"[^>]*>(15 Ekim 2026 itibarıyla · yemekhane sitesi)<svg/)
  expect(source?.[1]).toBe("https://yemekhane.bogazici.edu.tr/tr")
  expect(html).not.toContain("tarihli duyuru")
  expect(await render("en", "6742", WITH_SITE)).toContain("From 15 October 2026 · cafeteria website")
})

test("without a stated date the line says since when the page has shown the table", async () => {
  const doc = JSON.parse(WITH_SITE)
  delete doc.site.student[0].stated
  const html = await render("tr", "6742", JSON.stringify(doc))
  expect(html).toContain("Yemekhane sitesinde, 8 Aralık 2026 tarihinden beri")
  expect(await render("en", "6742", JSON.stringify(doc))).toContain("On the cafeteria website since 8 December 2026")
})

test("the home page's table adds a lunch row marked site, after the last announcement", async () => {
  expect(rows(panel(await render("en", "6742", WITH_SITE), "main")).slice(-2)).toEqual(["Jul 2026 75 ₺, July 2026", "Oct 2026 85 ₺ site, October 2026"])
  // The breakfast line gets the table's own breakfast price, not lunch's.
  expect(rows(panel(await render("en", "6742", WITH_SITE), "breakfast")).slice(-2)).toEqual(["Jul 2026 65 ₺, July 2026", "Oct 2026 70 ₺ site, October 2026"])
  const html = await render("tr", "6742", WITH_SITE)
  const row = html.match(/<a[^>]*href="([^"]+)"[^>]*aria-label="Eki 2026 85 ₺ site, Ekim 2026"[^>]*>(.*?)<\/a>/)
  expect(row?.[1]).toBe("https://yemekhane.bogazici.edu.tr/tr")
  expect(row?.[2]).toMatch(/>site<\/span>/)
})
