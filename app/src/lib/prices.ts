// The cafeteria's meal prices as numbers (prices.json, read by the data job
// from the price announcements and from the price table on the cafeteria's
// home page). A number from an announcement is shown only for the one
// announcements.json names as the newest of its audience: if the job could
// not read that one, or prices.json lags behind, the app shows the link, never
// the older numbers as the current ones. The home page's table replaces it
// only when it is newer and gives other amounts (currentPrices).
import type { Announcement, Announcements, EarlierPrice, PriceUpdate, Prices, SiteTable } from "./api"

export type Audience = PriceUpdate["audience"]

/** One audience's current prices: from its newest price announcement (with the prices when the job
 * read them), or from the home page's newest table, never both. */
export type CurrentPrices = {
  audience: Audience
  announcement?: Announcement
  update?: PriceUpdate & { prices: NonNullable<PriceUpdate["prices"]> }
  site?: { url: string; table: SiteTable }
}

/** The date a home page table applies from: the one a university page states for it, else the day
 * the data job first read it (the page itself gives none). */
export function siteFrom(table: SiteTable): string {
  return table.stated?.from ?? table.first_seen
}

const sameAmounts = (a: { amount: number }[], b: { amount: number }[]) => a.length === b.length && a.every((p, i) => p.amount === b[i]?.amount)

/** Which prices are current, per audience, students first. The newest wins: the announcement
 * announcements.json names (dated by the from it states, or by its own date when the job could not
 * read it) against the home page's newest table (siteFrom). On the same date, or when the table gives
 * the announcement's amounts (labels aside: the page writes "79.800" where the announcement wrote
 * "79,800"), the announcement stays, as the cafeteria's own dated word. */
export function currentPrices(prices: Prices | null, doc: Announcements | null): CurrentPrices[] {
  const byId = new Map((doc?.announcements ?? []).map((a) => [a.id, a]))
  return (["student", "staff"] as const).flatMap((audience): CurrentPrices[] => {
    const announcement = byId.get(doc?.prices?.[audience] ?? "")
    const found = announcement && prices?.updates.find((u) => u.audience === audience && u.id === announcement.id)
    const update = found?.prices ? { ...found, prices: found.prices } : undefined
    const table = prices?.site?.[audience][0]
    const announced = update?.from ?? announcement?.date
    if (prices?.site && table && !(update && sameAmounts(table.prices, update.prices)) && (!announced || siteFrom(table) > announced)) {
      return [{ audience, site: { url: prices.site.url, table } }]
    }
    return announcement ? [{ audience, announcement, ...(update && { update }) }] : []
  })
}

/** source is set for a point that is not an announcement: news, a university report, or the
 * cafeteria home page's table. approximate is set for an earlier point whose source gives no date of
 * the change: "by" (the price applied in from's month, since when is unknown) or "school_year" (in
 * period, "2017-2018"; from then only orders the rows). */
export type PricePoint = {
  from: string
  amount: number
  url: string
  source?: "news" | "report" | "site"
  approximate?: "by" | "school_year"
  period?: string
}

function earlierPoint(p: EarlierPrice): PricePoint {
  const point: PricePoint = { from: p.from, amount: p.amount, url: p.url, source: p.source }
  if (p.approximate && p.date_basis === "school_year" && p.period) return { ...point, approximate: "school_year", period: p.period }
  // An approximate point of a basis this app does not know yet still shows as approximate.
  if (p.approximate) return { ...point, approximate: "by" }
  return point
}

/** How one meal's student price changed, oldest first: the points from before the oldest
 * announcement (prices.json earlier, each with its source kind), then each read update's
 * price from the date it applied, with the home page's tables among them (siteFrom). The job
 * keeps earlier points before every announcement. A home page table adds a row only for a change
 * no announcement shows: not when it repeats the row before it, nor when the row after it is an
 * announcement of the same amount (the page gave the price before the announcement did). */
export function studentHistory(prices: Prices | null, meal: "breakfast" | "lunch" | "dinner"): PricePoint[] {
  const earlier = (prices?.earlier ?? []).filter((p) => p.meal === meal).map(earlierPoint)
  const announced = (prices?.updates ?? []).flatMap((u) => {
    const p = u.audience === "student" && u.from ? u.prices?.find((x) => x.meal === meal) : undefined
    return p && u.from ? [{ from: u.from, amount: p.amount, url: u.url }] : []
  })
  const site = prices?.site
  const tables = (site?.student ?? []).flatMap((t) => {
    const p = t.prices.find((x) => x.meal === meal)
    return p && site ? [{ from: siteFrom(t), amount: p.amount, url: site.url, source: "site" as const }] : []
  })
  // On the same date an announcement comes first, so a table that repeats it is the one dropped.
  const all: PricePoint[] = [...earlier, ...announced, ...tables]
  all.sort((a, b) => a.from.localeCompare(b.from) || Number(a.source === "site") - Number(b.source === "site"))
  return all.filter((p, i) => {
    if (p.source !== "site") return true
    const before = all[i - 1]
    const after = all[i + 1]
    return before?.amount !== p.amount && !(after && !after.source && after.amount === p.amount)
  })
}

/** "65 ₺", "65,50 ₺" / "65.50 ₺": kuruş only when there are any. */
export function lira(amount: number, lang: "tr" | "en"): string {
  const digits = Number.isInteger(amount) ? 0 : 2
  return `${amount.toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ₺`
}
