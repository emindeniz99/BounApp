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

export type PricePoint = { from: string; amount: number; url: string }

/** How one meal's student price changed: each read update's price from the date it applied, oldest first. */
export function studentHistory(prices: Prices | null, meal: "breakfast" | "lunch" | "dinner"): PricePoint[] {
  return (prices?.updates ?? [])
    .flatMap((u) => {
      const p = u.audience === "student" && u.from ? u.prices?.find((x) => x.meal === meal) : undefined
      return p && u.from ? [{ from: u.from, amount: p.amount, url: u.url }] : []
    })
    .sort((a, b) => a.from.localeCompare(b.from))
}

/** "65 ₺", "65,50 ₺" / "65.50 ₺": kuruş only when there are any. */
export function lira(amount: number, lang: "tr" | "en"): string {
  const digits = Number.isInteger(amount) ? 0 : 2
  return `${amount.toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ₺`
}
