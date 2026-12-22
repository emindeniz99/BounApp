// What the screens say about a day without a menu.
import type { Catalog } from "../lib/api"

const last = new WeakMap<Catalog, string>()

/** The last day on a published menu: the catalog counts the days still to come too. "" without dishes. */
function lastPublished(cat: Catalog): string {
  let day = last.get(cat)
  if (day === undefined) {
    day = Object.values(cat.dishes).reduce((max, d) => ((d.last_served ?? "") > max ? d.last_served! : max), "")
    last.set(cat, day)
  }
  return day
}

/** Whether a day without a menu may still get one: it is not over, and no menu is out for it or any later day. */
export function notYet(cat: Catalog | null, date: string, today: string): boolean {
  const published = cat ? lastPublished(cat) : ""
  return published !== "" && date >= today && date > published
}
