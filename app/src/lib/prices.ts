// The cafeteria's meal prices as numbers (prices.json, read by the data job
// from the price announcements). A number is shown only for the announcement
// announcements.json names as the newest of its audience: if the job could
// not read that one, or prices.json lags behind, the app shows the link, never
// the older numbers as the current ones.
import type { Announcement, Announcements, PriceUpdate, Prices } from "./api"

export type Audience = PriceUpdate["audience"]

/** One audience's newest price announcement, with its prices when the job read them. */
export type CurrentPrices = { audience: Audience; announcement: Announcement; update?: PriceUpdate & { prices: NonNullable<PriceUpdate["prices"]> } }

export function currentPrices(prices: Prices | null, doc: Announcements | null): CurrentPrices[] {
  const byId = new Map((doc?.announcements ?? []).map((a) => [a.id, a]))
  return (["student", "staff"] as const).flatMap((audience) => {
    const announcement = byId.get(doc?.prices?.[audience] ?? "")
    if (!announcement) return []
    const update = prices?.updates.find((u) => u.audience === audience && u.id === announcement.id)
    return [{ audience, announcement, ...(update?.prices && { update: { ...update, prices: update.prices } }) }]
  })
}

/** source is set for a point that is not an announcement: news or a university report. */
export type PricePoint = { from: string; amount: number; url: string; source?: "news" | "report" }

/** How one meal's student price changed, oldest first: the points from before the oldest
 * announcement (prices.json earlier, each with its source kind), then each read update's
 * price from the date it applied. The job keeps earlier points before every announcement. */
export function studentHistory(prices: Prices | null, meal: "breakfast" | "lunch" | "dinner"): PricePoint[] {
  const earlier = (prices?.earlier ?? []).filter((p) => p.meal === meal).map(({ from, amount, url, source }) => ({ from, amount, url, source }))
  const announced = (prices?.updates ?? []).flatMap((u) => {
    const p = u.audience === "student" && u.from ? u.prices?.find((x) => x.meal === meal) : undefined
    return p && u.from ? [{ from: u.from, amount: p.amount, url: u.url }] : []
  })
  return [...earlier, ...announced].sort((a, b) => a.from.localeCompare(b.from))
}

/** "65 ₺", "65,50 ₺" / "65.50 ₺": kuruş only when there are any. */
export function lira(amount: number, lang: "tr" | "en"): string {
  const digits = Number.isInteger(amount) ? 0 : 2
  return `${amount.toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ₺`
}
