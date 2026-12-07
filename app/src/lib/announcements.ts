// Which cafeteria announcements are news, and which ones carry the prices.
// The rule is the job's (job/announcements.py is_new), so the home screen
// and the Telegram channel agree on what is new.
import type { Announcement, Announcements } from "./api"
import { addDays } from "./dates"

/** Days an announcement stays on Bugün after the job first saw it, today included. */
export const NEW_DAYS = 7
/** On its first run the job sees the site's whole backlog on one day; only an
 * announcement published at most this long before it was first seen is news. */
const FRESH_DAYS = 7

export function isNew(a: Announcement, today: string): boolean {
  return a.date >= addDays(a.first_seen, -FRESH_DAYS) && a.first_seen > addDays(today, -NEW_DAYS)
}

/** The new announcements, newest first as the file lists them. */
export function newAnnouncements(doc: Announcements | null, today: string): Announcement[] {
  return (doc?.announcements ?? []).filter((a) => isNew(a, today))
}

export type PriceLink = { audience: keyof NonNullable<Announcements["prices"]>; announcement: Announcement }

/** The newest price announcement for students, then for staff and guests, where the file has them. */
export function priceLinks(doc: Announcements | null): PriceLink[] {
  const byId = new Map((doc?.announcements ?? []).map((a) => [a.id, a]))
  return (["student", "staff"] as const).flatMap((audience) => {
    const a = byId.get(doc?.prices?.[audience] ?? "")
    return a ? [{ audience, announcement: a }] : []
  })
}
