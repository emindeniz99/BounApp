import { describe, expect, test } from "vitest"
import { eventIcs, eventUid, feedLinks, googleEventUrl, icsName, slug, wallTimes } from "./calendar"

const kefaret = { title: "KEFARET / ATONEMENT", date: "2026-12-02", time: "19:00", minutes: 118 }

describe("subscribing to sinebu.ics", () => {
  test("Google gets the webcal URL as one encoded cid, Outlook the https one", () => {
    const links = feedLinks("boun.app")
    expect(links.webcal).toBe("webcal://boun.app/api/v2/sinebu.ics")
    expect(links.google).toBe("https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fboun.app%2Fapi%2Fv2%2Fsinebu.ics")
    // Unencoded, the feed's own "/" and ":" would end up in Google's path and query.
    expect(new URL(links.google).searchParams.get("cid")).toBe(links.webcal)
    const outlook = new URL(links.outlook)
    expect(outlook.origin + outlook.pathname).toBe("https://outlook.live.com/calendar/0/addfromweb/")
    expect(outlook.searchParams.get("url")).toBe("https://boun.app/api/v2/sinebu.ics")
    expect(outlook.searchParams.get("name")).toBe("SineBU")
  })
})

describe("one screening", () => {
  test("lasts its runtime, or two hours when nobody gave one, at Istanbul wall-clock time", () => {
    expect(wallTimes(kefaret)).toEqual(["20261202T190000", "20261202T205800"])
    expect(wallTimes({ ...kefaret, minutes: undefined })).toEqual(["20261202T190000", "20261202T210000"])
    // A late screening ends after midnight, on the next day (and the next year).
    expect(wallTimes({ title: "X", date: "2026-12-31", time: "23:00", minutes: 125 })).toEqual(["20261231T230000", "20270101T010500"])
  })

  test("opens Google Calendar with Istanbul as the zone, whatever zone the phone is in", () => {
    const url = new URL(googleEventUrl({ ...kefaret, title: "AŞK, MARK VE ÖLÜM & CO / 8 1/2" }))
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render")
    expect(url.searchParams.get("action")).toBe("TEMPLATE")
    expect(url.searchParams.get("dates")).toBe("20261202T190000/20261202T205800")
    expect(url.searchParams.get("ctz")).toBe("Europe/Istanbul")
    // "&" in a title must not start a new parameter, and Turkish letters survive.
    expect(url.searchParams.get("text")).toBe("SineBU: AŞK, MARK VE ÖLÜM & CO / 8 1/2")
    expect(url.searchParams.get("location")).toContain("Kuzey Kampüs")
    expect(url.search).not.toContain(" ")
  })

  test("has the UID sinebu.ics gives it, so the two are one event", () => {
    // job/tests/test_feeds.py checks the same slugs on the Python side.
    expect(slug("KEFARET / ATONEMENT")).toBe("kefaret-atonement")
    expect(slug("GÜNEŞİN ALTINDA YENİ BİR ŞEY YOK")).toBe("gunesin-altinda-yeni-bir-sey-yok")
    expect(slug("L’IMMENSITA / UÇSUZ BUCAKSIZ")).toBe("l-immensita-ucsuz-bucaksiz")
    expect(eventUid(kefaret)).toBe("sinebu-20261202-1900-kefaret-atonement@boun.app")
  })

  test("as an .ics file: one event at Istanbul time, CRLF lines folded at 75 octets", () => {
    const ics = eventIcs(kefaret, new Date("2026-12-07T10:20:30Z"))
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true)
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n")
    const lines = ics.split("\r\n")
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
    // Unfolded, as a calendar app reads it.
    const unfolded = ics.replace(/\r\n /g, "")
    expect(unfolded).toContain("DTSTART;TZID=Europe/Istanbul:20261202T190000\r\n")
    expect(unfolded).toContain("DTEND;TZID=Europe/Istanbul:20261202T205800\r\n")
    expect(unfolded).toContain("TZID:Europe/Istanbul\r\n")
    expect(unfolded).toContain("DTSTAMP:20261207T102030Z\r\n")
    expect(unfolded).toContain("UID:sinebu-20261202-1900-kefaret-atonement@boun.app\r\n")
    // RFC 5545 escapes commas in text; the location has three.
    expect(unfolded).toContain("LOCATION:SineBU\\, Boğaziçi Üniversitesi Sinema Salonu\\, Kuzey Kampüs İdari Bina Kat 1\\, 34342 Bebek/İstanbul\r\n")
    expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(icsName(kefaret)).toBe("sinebu-2026-12-02-1900.ics")
  })
})
