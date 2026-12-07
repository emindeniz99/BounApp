// The bot's replies. mealText and message are job/telegram.py's meal_text
// and message, line for line, so a menu reads the same in the bot as in the
// channel posts; test/format.test.ts runs both on the same days.

export type Meal = "lunch" | "dinner"
export type Dish = { name: string; category: string }
export type Day = { meals: Record<string, Record<string, string[] | undefined> | undefined>; dishes: Record<string, Dish | undefined> }
export type Screening = { date: string; time?: string; title: string }
export type Cinema = { screenings: Screening[] }

const HEADINGS: Record<Meal, string> = { lunch: "ÖĞLE", dinner: "AKŞAM" }
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]
const WEEKDAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"]

/** The lines for one meal, or null when the day has no standard menu for it. */
export function mealText(day: Day, meal: Meal): string | null {
  const variants = day.meals[meal] ?? {}
  const standard = variants.standard ?? []
  if (!standard.length) return null
  const names = (ids: string[], category: string) =>
    ids.filter((i) => day.dishes[i]?.category === category).map((i) => day.dishes[i]!.name)

  const mains = names(standard, "main")
  const alternatives = names(variants.vegan ?? [], "main").filter((n) => !mains.includes(n))
  if (mains.length && alternatives.length) mains[mains.length - 1] += ` (Alternatif: ${alternatives.join(", ")})`
  const lines = [HEADINGS[meal]]
  for (const group of [names(standard, "soup"), mains, names(standard, "side"), names(standard, "extra")]) {
    if (group.length) lines.push(group.join(", "))
  }
  return lines.join("\n")
}

export function message(day: Day, meals: Meal[]): string | null {
  const parts = meals.map((m) => mealText(day, m)).filter((t): t is string => !!t)
  return parts.join("\n\n") || null
}

/** "2026-12-07" for the Istanbul calendar day at that instant. */
export function istanbulDate(now: Date): string {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now)
  const part = (type: string) => parts.find((p) => p.type === type)!.value
  return `${part("year")}-${part("month")}-${part("day")}`
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** "7 Aralık Pazartesi" */
export function dayLabel(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${WEEKDAYS[d.getUTCDay()]}`
}

/** A menu reply: the date, then the meals as the channel posts them. */
export function menuReply(date: string, day: Day | null, meals: Meal[]): string {
  const text = day && message(day, meals)
  if (text) return `${dayLabel(date)}\n\n${text}`
  return `${dayLabel(date)}: ${meals.length === 1 && meals[0] === "dinner" ? "akşam menüsü" : "menü"} yok.`
}

/** Screenings from first to last (inclusive), grouped by day. */
export function cinemaReply(screenings: Screening[], first: string, last: string): string {
  const shown = screenings
    .filter((s) => s.date >= first && s.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""))
  if (!shown.length) return "SİNEMA\nÖnümüzdeki 7 günde SineBU gösterimi yok."
  const days: string[] = []
  let date = ""
  for (const s of shown) {
    if (s.date !== date) {
      date = s.date
      days.push(dayLabel(date))
    }
    days[days.length - 1] += `\n${s.time ? `${s.time} ` : ""}${s.title}`
  }
  return `SİNEMA\n\n${days.join("\n\n")}`
}

export const HELP = [
  "boun.app: Boğaziçi yemekhane menüsü ve SineBU",
  "",
  "/bugun: bugünün öğle ve akşam menüsü",
  "/yarin: yarının menüsü",
  "/aksam: bu akşamın menüsü",
  "/sinema: önümüzdeki 7 günün SineBU gösterimleri",
  "/help: bu mesaj",
  "",
  "English: /today, /tomorrow",
  "",
  "Her gün kanalda: t.me/BounApp",
  "Uygulama: https://boun.app",
].join("\n")

export const UNAVAILABLE = "boun.app verileri şu an okunamıyor. Biraz sonra tekrar deneyin."
