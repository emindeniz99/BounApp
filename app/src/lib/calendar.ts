// SineBU in a calendar app: links that subscribe to sinebu.ics (made at
// deploy by job/feeds.py), and one screening as a Google Calendar event or
// as an .ics file made on the phone, so adding one works offline.
//
// Link forms, checked 2026-12-07 against add-to-calendar-button 3.7.0, a
// maintained library that builds the same links (neither Google nor
// Microsoft documents them):
// - Google, subscribe: calendar.google.com/calendar/r?cid=<webcal URL, encoded>
// - Google, one event: calendar.google.com/calendar/render?action=TEMPLATE
//   with text, dates (start/end, local times) and ctz (their zone)
// - Outlook.com, subscribe: outlook.live.com/calendar/0/addfromweb/?url=&name=
// Apple's Calendar subscribes from a webcal:// link and opens an .ics file.
import { API } from "./api"
import { fold } from "./stats"

/** SineBU's hall, from its Ulaşım page; job/feeds.py writes the same into sinebu.ics. */
export const SINEBU_LOCATION = "SineBU, Boğaziçi Üniversitesi Sinema Salonu, Kuzey Kampüs İdari Bina Kat 1, 34342 Bebek/İstanbul"
/** A screening's length when neither the program nor films.json gives the runtime. */
export const DEFAULT_MINUTES = 120
const ZONE = "Europe/Istanbul"
const CAMPUS_URL = "https://boun.app/campus/"

export type FeedLinks = { webcal: string; https: string; google: string; outlook: string }

/** The ways to subscribe to sinebu.ics on the site at `host` ("boun.app"). */
export function feedLinks(host: string): FeedLinks {
  const path = `${host}${API}sinebu.ics`
  const webcal = `webcal://${path}`
  const https = `https://${path}`
  return {
    webcal,
    https,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb/?url=${encodeURIComponent(https)}&name=SineBU`,
  }
}

/** One screening: the program's title, its Istanbul date and time, and its length in minutes. */
export type ScreeningEvent = { title: string; date: string; time: string; minutes?: number }

/** Start and end as Istanbul wall-clock times, "20261202T190000". The end may fall on the next day. */
export function wallTimes(e: ScreeningEvent): [string, string] {
  const start = new Date(`${e.date}T${e.time}:00Z`) // the wall clock read as UTC: arithmetic only
  const end = new Date(start.getTime() + (e.minutes || DEFAULT_MINUTES) * 60_000)
  const format = (d: Date) => d.toISOString().slice(0, 19).replace(/[-:]/g, "")
  return [format(start), format(end)]
}

/** "KEFARET / ATONEMENT" → "kefaret-atonement", as job/feeds.py's slug(). */
export const slug = (title: string): string =>
  fold(title)
    .replace(/[^0-9a-z]+/g, "-")
    .replace(/^-|-$/g, "")

/** The screening's UID in sinebu.ics too, so the two are the same event. */
export const eventUid = (e: ScreeningEvent): string => `sinebu-${e.date.replace(/-/g, "")}-${e.time.replace(":", "")}-${slug(e.title)}@boun.app`

/** A Google Calendar page with the screening filled in, waiting for "Save". */
export function googleEventUrl(e: ScreeningEvent): string {
  const [start, end] = wallTimes(e)
  const q = {
    action: "TEMPLATE",
    text: `SineBU: ${e.title}`,
    dates: `${start}/${end}`,
    ctz: ZONE,
    location: SINEBU_LOCATION,
    details: CAMPUS_URL,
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

/** The screening as an iCalendar file of one event at Istanbul time. stamp: when it is made (DTSTAMP). */
export function eventIcs(e: ScreeningEvent, stamp: Date): string {
  const [start, end] = wallTimes(e)
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//boun.app//SineBU//TR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    // Turkey has kept UTC+3 all year since 2016, as in sinebu.ics.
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
    `UID:${eventUid(e)}`,
    `DTSTAMP:${stamp.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`,
    `DTSTART;TZID=${ZONE}:${start}`,
    `DTEND;TZID=${ZONE}:${end}`,
    `SUMMARY:${text(`SineBU: ${e.title}`)}`,
    `LOCATION:${text(SINEBU_LOCATION)}`,
    `DESCRIPTION:${text(CAMPUS_URL)}`,
    `URL:${CAMPUS_URL}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
  return lines.map((l) => `${foldLine(l)}\r\n`).join("")
}

/** "sinebu-2026-12-02-1900.ics" */
export const icsName = (e: ScreeningEvent): string => `sinebu-${e.date}-${e.time.replace(":", "")}.ics`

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
