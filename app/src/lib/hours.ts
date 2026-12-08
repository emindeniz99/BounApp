// Cafeteria hours and "what is served now", from the university's hours
// page (yemekhane.bogazici.edu.tr/tr/pages/yemek-servis-saatleri/10950),
// checked 2026-12-06. Times are minutes after midnight, Istanbul time.

/** Where the hours come from and when they were last read, shown beside them. */
export const HOURS_SOURCE = { url: "https://yemekhane.bogazici.edu.tr/tr/pages/yemek-servis-saatleri/10950", checked: "2026-12-06" } as const

export type Meal = "breakfast" | "lunch" | "dinner"
export const MEALS: readonly Meal[] = ["breakfast", "lunch", "dinner"]
/** What the cafeteria serves in a window: a meal, or in Ramadan also sahur, which has no menu of its own (lib/ramadan.ts). */
export type Slot = "sahur" | Meal
const SLOTS: readonly Slot[] = ["sahur", ...MEALS]

export type Window = readonly [start: number, end: number]
export type Day = Partial<Record<Slot, Window>>

const t = (h: number, m = 0) => h * 60 + m
const BREAKFAST: Window = [t(7, 30), t(9, 30)]
const LUNCH: Window = [t(11, 30), t(14, 30)]
const DINNER: Window = [t(17), t(19, 15)]
const WEEKEND: Day = { breakfast: [t(8, 30), t(10)], lunch: [t(12), t(13, 45)], dinner: [t(17, 30), t(19, 30)] }

export type CampusId = "kuzey" | "guney" | "kilyos" | "kandilli" | "hisar" | "anadolu-hisari"

export const CAMPUSES: readonly { id: CampusId; name: { tr: string; en: string }; weekday: Day; weekend: Day }[] = [
  { id: "kuzey", name: { tr: "Kuzey", en: "North" }, weekday: { breakfast: BREAKFAST, lunch: LUNCH, dinner: DINNER }, weekend: WEEKEND },
  { id: "guney", name: { tr: "Güney", en: "South" }, weekday: { breakfast: BREAKFAST, lunch: [t(12, 15), t(14, 30)], dinner: DINNER }, weekend: WEEKEND },
  { id: "kilyos", name: { tr: "Kilyos", en: "Kilyos" }, weekday: { breakfast: [t(7, 30), t(10)], lunch: [t(12), t(15)], dinner: DINNER }, weekend: WEEKEND },
  { id: "kandilli", name: { tr: "Kandilli", en: "Kandilli" }, weekday: { breakfast: BREAKFAST, lunch: LUNCH, dinner: DINNER }, weekend: WEEKEND },
  // Hisar serves lunch only, and nothing at weekends.
  { id: "hisar", name: { tr: "Hisar", en: "Hisar" }, weekday: { lunch: LUNCH }, weekend: {} },
  { id: "anadolu-hisari", name: { tr: "Anadolu Hisarı", en: "Anadolu Hisarı" }, weekday: { breakfast: BREAKFAST, lunch: LUNCH, dinner: DINNER }, weekend: WEEKEND },
]

export function campus(id: string) {
  return CAMPUSES.find((c) => c.id === id) ?? CAMPUSES[0]!
}

/** The windows of one day; weekday is 0 for Sunday, as Date.getDay(). */
export function windows(campusId: string, weekday: number): Day {
  const c = campus(campusId)
  return weekday === 0 || weekday === 6 ? c.weekend : c.weekday
}

export type Serving =
  | { state: "open"; meal: Slot; window: Window; left: number; progress: number }
  | { state: "next"; meal: Slot; window: Window; startsIn: number }
  | { state: "over" }

/** What a campus serves at `minute` on a day with these windows. */
export function serving(day: Day, minute: number): Serving {
  for (const meal of SLOTS) {
    const w = day[meal]
    if (w && minute >= w[0] && minute < w[1]) {
      return { state: "open", meal, window: w, left: w[1] - minute, progress: (minute - w[0]) / (w[1] - w[0]) }
    }
  }
  for (const meal of SLOTS) {
    const w = day[meal]
    if (w && w[0] > minute) return { state: "next", meal, window: w, startsIn: w[0] - minute }
  }
  return { state: "over" }
}

export function hhmm(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
}

// The locative suffix follows the last spoken number: 14:30 is "on dört
// otuz", so "14:30'da"; 17:00 is "on yedi", so "17:00'de".
const ONES: Record<number, string> = { 1: "de", 2: "de", 3: "te", 4: "te", 5: "te", 6: "da", 7: "de", 8: "de", 9: "da" }
const TENS: Record<number, string> = { 10: "da", 20: "de", 30: "da", 40: "ta", 50: "de" }

/** "14:30'da": a time with the Turkish locative suffix ("at 14:30"). */
export function atTime(minute: number): string {
  const spoken = minute % 60 || Math.floor(minute / 60)
  const suffix = ONES[spoken % 10] ?? TENS[spoken - (spoken % 10)] ?? "da"
  return `${hhmm(minute)}'${suffix}`
}
