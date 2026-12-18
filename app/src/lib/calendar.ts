// boun.app in a calendar app. Three feeds, made by the data job and the
// deploy: academic.ics (job/academic.py), sinebu.ics and events.ics
// (job/feeds.py). Each can be subscribed to; each item still to come can be
// added on its own, as a Google Calendar event or as an .ics file made on the
// phone, so adding one works offline. An item added on its own has the UID
// its feed gives it, so a calendar holding both shows it once.
//
// Link forms, checked 2026-12-07 against add-to-calendar-button 3.7.0, a
// maintained library that builds the same links (neither Google nor
// Microsoft documents them):
// - Google, subscribe: calendar.google.com/calendar/r?cid=<webcal URL, encoded>
// - Google, one event: calendar.google.com/calendar/render?action=TEMPLATE
//   with text and dates: start/end as local times with ctz (their zone), or
//   as YYYYMMDD dates with the end exclusive for an all-day event
// - Outlook.com, subscribe: outlook.live.com/calendar/0/addfromweb/?url=&name=
// Apple's Calendar subscribes from a webcal:// link and opens an .ics file.
import { API, type AcademicEvent, type CampusEvent } from "./api"
import { addDays } from "./dates"
import { fold } from "./stats"

/** SineBU's hall, from its Ulaşım page; job/feeds.py writes the same into sinebu.ics. */
export const SINEBU_LOCATION = "SineBU, Boğaziçi Üniversitesi Sinema Salonu, Kuzey Kampüs İdari Bina Kat 1, 34342 Bebek/İstanbul"
/** A screening's length when neither the program nor films.json gives the runtime. */
export const DEFAULT_MINUTES = 120
const ZONE = "Europe/Istanbul"
const CAMPUS_URL = "https://boun.app/campus/"

/** A feed: its file under /api/v2/ and the name its X-WR-CALNAME gives it. */
export type Feed = { file: string; name: string }
export const FEEDS = {
  academic: { file: "academic.ics", name: "Boğaziçi Akademik Takvimi" },
  sinebu: { file: "sinebu.ics", name: "SineBU" },
  events: { file: "events.ics", name: "Boğaziçi Etkinlikleri" },
} as const satisfies Record<string, Feed>

export type FeedLinks = { webcal: string; https: string; google: string; outlook: string }

/** The ways to subscribe to a feed on the site at `host` ("boun.app"). */
export function feedLinks(host: string, feed: Feed): FeedLinks {
  const path = `${host}${API}${feed.file}`
  const webcal = `webcal://${path}`
  const https = `https://${path}`
  return {
    webcal,
    https,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb/?url=${encodeURIComponent(https)}&name=${encodeURIComponent(feed.name)}`,
  }
}

/**
 * One item for a calendar app. An all-day item's start and end are Istanbul
 * dates ("2026-12-11"), end being its last day; a timed one's are Istanbul
 * wall-clock times ("2026-12-02T19:00"), with no end when the source gives none.
 */
export type CalendarEvent = {
  uid: string
  title: string
  allDay: boolean
  start: string
  end?: string
  location?: string
  details?: string
  url?: string
  /** The .ics file's name. */
  file: string
}

/** One screening: the program's title, its Istanbul date and time, and its length in minutes. */
export type ScreeningEvent = { title: string; date: string; time: string; minutes?: number }

/** "2026-12-02T19:00" → "20261202T190000"; "2026-12-02" → "20261202". */
const compact = (value: string) => (value.length > 10 ? `${value.replace(/[-:]/g, "")}00` : value.replace(/-/g, ""))

/** "KEFARET / ATONEMENT" → "kefaret-atonement", as job/feeds.py's slug(). */
export const slug = (title: string): string =>
  fold(title)
    .replace(/[^0-9a-z]+/g, "-")
    .replace(/^-|-$/g, "")

/** A screening as sinebu.ics gives it: Istanbul time, as long as the film (the end may fall on the
 * next day), at SineBU's hall, with the UID sinebu.ics gives it. */
export function screeningEvent(e: ScreeningEvent): CalendarEvent {
  const start = `${e.date}T${e.time}`
  // the wall clock read as UTC: arithmetic only
  const end = new Date(Date.parse(`${start}:00Z`) + (e.minutes || DEFAULT_MINUTES) * 60_000).toISOString().slice(0, 16)
  return {
    uid: `sinebu-${e.date.replace(/-/g, "")}-${e.time.replace(":", "")}-${slug(e.title)}@boun.app`,
    title: `SineBU: ${e.title}`,
    allDay: false,
    start,
    end,
    location: SINEBU_LOCATION,
    details: CAMPUS_URL,
    url: CAMPUS_URL,
    file: `sinebu-${e.date}-${e.time.replace(":", "")}.ics`,
  }
}

/** Python's lower() after job/academic.py's lower(): the Turkish dotted and dotless i first. */
const lowerTr = (text: string) => text.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase()

/** The UID academic.ics gives a date: the calendar's entry id, else its start and title (job/academic.py's uid()). */
export function academicUid(e: AcademicEvent): string {
  const id = /\/(\d+)\/?$/.exec(e.url ?? "")
  const key = id
    ? id[1]
    : lowerTr(`${e.start} ${e.title}`)
        .replace(/[^0-9a-z]+/g, "-")
        .replace(/^-|-$/g, "")
  return `akademik-${key}@boun.app`
}

/** An academic date as academic.ics gives it: all day, over every day of its range. */
export function academicEvent(e: AcademicEvent): CalendarEvent {
  const details = [e.category, e.url].filter(Boolean).join("\n")
  return {
    uid: academicUid(e),
    title: e.title,
    allDay: true,
    start: e.start,
    end: e.end,
    ...(details && { details }),
    ...(e.url && { url: e.url }),
    file: `akademik-${e.start}.ics`,
  }
}

/** The event's official page: the Turkish one when there is one, as events.ics. */
const pageOf = (e: CampusEvent) => (e.url.tr ?? e.url.en) as string

/** The UID events.ics gives an event (job/feeds.py's event_uid()): the id ending its page, else the page's path. */
export function campusUid(e: CampusEvent): string {
  const link = pageOf(e)
  const id = /\/(\d+)\/?$/.exec(link)
  const key = id
    ? id[1]
    : link
        .slice(link.includes("/events/") ? link.indexOf("/events/") + 8 : 0)
        .toLowerCase()
        .replace(/[^0-9a-z]+/g, "-")
        .replace(/^-|-$/g, "")
  return `etkinlik-${key}@boun.app`
}

/** The university's CMS stores a day-long entry as midnight (00:00, or 03:00, its UTC midnight) to 23:59. */
export const isAllDay = (e: CampusEvent): boolean => ["00:00", "03:00"].includes(e.start.slice(11, 16)) && e.end?.slice(11, 16) === "23:59"

/** A university event as events.ics gives it: the calendar's Turkish title, its English one in the details. */
export function campusEvent(e: CampusEvent): CalendarEvent {
  const allDay = isAllDay(e)
  const cut = allDay ? 10 : 16 // events.json's times are Istanbul time ("+03:00"), so the text is the wall clock
  const link = pageOf(e)
  return {
    uid: campusUid(e),
    title: (e.title.tr ?? e.title.en) as string,
    allDay,
    start: e.start.slice(0, cut),
    ...(e.end && { end: e.end.slice(0, cut) }),
    ...(e.place && { location: e.place }),
    details: [e.title.tr && e.title.en, link].filter(Boolean).join("\n"),
    url: link,
    file: `etkinlik-${e.start.slice(0, 10)}.ics`,
  }
}

/** DTSTART and DTEND in the calendar's terms: dates with the end exclusive, or wall-clock times. */
function range(e: CalendarEvent): [string, string | undefined] {
  if (e.allDay) return [compact(e.start), compact(addDays(e.end ?? e.start, 1))]
  return [compact(e.start), e.end && compact(e.end)]
}

/** A Google Calendar page with the item filled in, waiting for "Save". */
export function googleEventUrl(e: CalendarEvent): string {
  const [start, end] = range(e)
  const q: Record<string, string> = {
    action: "TEMPLATE",
    text: e.title,
    // an item without an end is a moment; Google wants both ends
    dates: `${start}/${end ?? start}`,
    ...(!e.allDay && { ctz: ZONE }),
    ...(e.location && { location: e.location }),
    ...(e.details && { details: e.details }),
  }
  return `https://calendar.google.com/calendar/render?${Object.entries(q)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&")}`
}

/** An RFC 5545 TEXT value. */
const text = (value: string) => value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n")

/** Split a content line into lines of at most 75 octets, never inside a character. */
function foldLine(line: string): string {
  const out: string[] = []
  let current = ""
  let size = 0
  const encoder = new TextEncoder()
  for (const ch of line) {
    const n = encoder.encode(ch).length
    if (size + n > 75) {
      out.push(current)
      current = " "
      size = 1
    }
    current += ch
    size += n
  }
  out.push(current)
  return out.join("\r\n")
}

/** The item as an iCalendar file of one event, as its feed writes it. stamp: when it is made (DTSTAMP). */
export function eventIcs(e: CalendarEvent, stamp: Date): string {
  const [start, end] = range(e)
  const when = e.allDay
    ? [`DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`, "TRANSP:TRANSPARENT"]
    : [`DTSTART;TZID=${ZONE}:${start}`, ...(end ? [`DTEND;TZID=${ZONE}:${end}`] : [])]
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//boun.app//Takvim//TR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    // Turkey has kept UTC+3 all year since 2016, as in the feeds.
    "BEGIN:VTIMEZONE",
    `TZID:${ZONE}`,
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0300",
    "TZOFFSETTO:+0300",
    "TZNAME:+03",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${stamp.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`,
    ...when,
    `SUMMARY:${text(e.title)}`,
    ...(e.location ? [`LOCATION:${text(e.location)}`] : []),
    ...(e.details ? [`DESCRIPTION:${text(e.details)}`] : []),
    ...(e.url ? [`URL:${e.url}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ]
  return lines.map((l) => `${foldLine(l)}\r\n`).join("")
}

/** Saves the text as a file through a link to a Blob: no server, so it works offline. */
export function download(content: string, name: string, type = "text/calendar;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
