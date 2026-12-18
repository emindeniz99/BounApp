import { describe, expect, test } from "vitest"
import type { CampusEvent } from "./api"
import { FEEDS, academicEvent, academicUid, campusEvent, campusUid, eventIcs, feedLinks, googleEventUrl, isAllDay, screeningEvent, slug } from "./calendar"

const kefaret = { title: "KEFARET / ATONEMENT", date: "2026-12-02", time: "19:00", minutes: 118 }
const finals = {
  title: "Final sınavları",
  start: "2027-01-04",
  end: "2027-01-16",
  category: "Eğitim-Öğretim",
  url: "https://akademiktakvim.bogazici.edu.tr/tr/events/akademik/final-sinavlari/13120",
}
const concert: CampusEvent = {
  title: { tr: "Romantik İzler", en: "Romantic Traces" },
  start: "2026-12-09T19:30:00+03:00",
  end: "2026-12-09T21:00:00+03:00",
  place: "Albert Long Hall",
  url: { tr: "https://takvim.bogazici.edu.tr/tr/events/bu/romantik-izler/16873", en: "https://takvim.bogazici.edu.tr/en/events/bu/romantic-traces/16874" },
}

/** The file as a calendar app reads it: folded lines joined again. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "")
const google = (url: string) => new URL(url).searchParams

describe("subscribing to a feed", () => {
  test("Google gets the webcal URL as one encoded cid, Outlook the https one and the feed's name", () => {
    const links = feedLinks("boun.app", FEEDS.sinebu)
    expect(links.webcal).toBe("webcal://boun.app/api/v2/sinebu.ics")
    expect(links.google).toBe("https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fboun.app%2Fapi%2Fv2%2Fsinebu.ics")
    // Unencoded, the feed's own "/" and ":" would end up in Google's path and query.
    expect(new URL(links.google).searchParams.get("cid")).toBe(links.webcal)
    const outlook = new URL(links.outlook)
    expect(outlook.origin + outlook.pathname).toBe("https://outlook.live.com/calendar/0/addfromweb/")
    expect(outlook.searchParams.get("url")).toBe("https://boun.app/api/v2/sinebu.ics")
    expect(outlook.searchParams.get("name")).toBe("SineBU")
  })

  test("every feed the data job and the deploy make, under the name its file gives itself", () => {
    // job/academic.py and job/feeds.py write these X-WR-CALNAMEs; Outlook shows the name.
    const academic = new URL(feedLinks("boun.app", FEEDS.academic).outlook).searchParams
    expect(academic.get("url")).toBe("https://boun.app/api/v2/academic.ics")
    expect(academic.get("name")).toBe("Boğaziçi Akademik Takvimi")
    expect(feedLinks("boun.app", FEEDS.events).webcal).toBe("webcal://boun.app/api/v2/events.ics")
    expect(feedLinks("boun.app", FEEDS.events).outlook).not.toContain(" ")
  })
})

describe("one screening", () => {
  test("lasts its runtime, or two hours when nobody gave one, at Istanbul wall-clock time", () => {
    expect(screeningEvent(kefaret)).toMatchObject({ allDay: false, start: "2026-12-02T19:00", end: "2026-12-02T20:58" })
    expect(screeningEvent({ ...kefaret, minutes: undefined }).end).toBe("2026-12-02T21:00")
    // A late screening ends after midnight, on the next day (and the next year).
    expect(screeningEvent({ title: "X", date: "2026-12-31", time: "23:00", minutes: 125 }).end).toBe("2027-01-01T01:05")
  })

  test("opens Google Calendar with Istanbul as the zone, whatever zone the phone is in", () => {
    const url = new URL(googleEventUrl(screeningEvent({ ...kefaret, title: "AŞK, MARK VE ÖLÜM & CO / 8 1/2" })))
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
    expect(screeningEvent(kefaret).uid).toBe("sinebu-20261202-1900-kefaret-atonement@boun.app")
  })

  test("as an .ics file: one event at Istanbul time, CRLF lines folded at 75 octets", () => {
    const ics = eventIcs(screeningEvent(kefaret), new Date("2026-12-07T10:20:30Z"))
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true)
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n")
    const lines = ics.split("\r\n")
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
    const unfolded = unfold(ics)
    expect(unfolded).toContain("DTSTART;TZID=Europe/Istanbul:20261202T190000\r\n")
    expect(unfolded).toContain("DTEND;TZID=Europe/Istanbul:20261202T205800\r\n")
    expect(unfolded).toContain("TZID:Europe/Istanbul\r\n")
    expect(unfolded).toContain("DTSTAMP:20261207T102030Z\r\n")
    expect(unfolded).toContain("UID:sinebu-20261202-1900-kefaret-atonement@boun.app\r\n")
    // RFC 5545 escapes commas in text; the location has three.
    expect(unfolded).toContain("LOCATION:SineBU\\, Boğaziçi Üniversitesi Sinema Salonu\\, Kuzey Kampüs İdari Bina Kat 1\\, 34342 Bebek/İstanbul\r\n")
    expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(screeningEvent(kefaret).file).toBe("sinebu-2026-12-02-1900.ics")
  })
})

describe("one academic date", () => {
  test("is all day over every day of its range: Google and the file end the day after the last", () => {
    // Final exams run 4 to 16 January; an inclusive end would drop the last exam day.
    const event = academicEvent(finals)
    expect(google(googleEventUrl(event)).get("dates")).toBe("20270104/20270117")
    // A date has no hour, so no zone: Google would otherwise shift it for a phone abroad.
    expect(google(googleEventUrl(event)).has("ctz")).toBe(false)
    const ics = unfold(eventIcs(event, new Date("2026-12-07T10:20:30Z")))
    expect(ics).toContain("DTSTART;VALUE=DATE:20270104\r\n")
    expect(ics).toContain("DTEND;VALUE=DATE:20270117\r\n")
    expect(ics).not.toContain("TZID=")
    // One day: it ends the next day, as in academic.ics.
    const lastDay = academicEvent({ ...finals, start: "2026-12-11", end: "2026-12-11" })
    expect(google(googleEventUrl(lastDay)).get("dates")).toBe("20261211/20261212")
    // Across the year's end.
    expect(google(googleEventUrl(academicEvent({ ...finals, start: "2026-12-28", end: "2026-12-31" }))).get("dates")).toBe("20261228/20270101")
  })

  test("has the UID academic.ics gives it: the calendar's own entry id, so an edited title is the same date", () => {
    expect(academicUid(finals)).toBe("akademik-13120@boun.app")
    expect(academicUid({ ...finals, title: "Final sınavları (güncellendi)" })).toBe("akademik-13120@boun.app")
    // Without a page: job/academic.py's start and title, lowercased the Turkish way, other letters dashes.
    expect(academicUid({ title: "Kayıt; ders seçimi", start: "2027-02-01", end: "2027-02-05" })).toBe("akademik-2027-02-01-kay-t-ders-se-imi@boun.app")
    expect(academicUid({ title: "IŞIK", start: "2027-02-01", end: "2027-02-01" })).toBe("akademik-2027-02-01-k@boun.app")
  })

  test("carries the category and the official page, escaped as RFC 5545 text", () => {
    const ics = unfold(eventIcs(academicEvent({ ...finals, title: "Kayıt; ders seçimi, onay" }), new Date(0)))
    expect(ics).toContain("SUMMARY:Kayıt\\; ders seçimi\\, onay\r\n")
    expect(ics).toContain(`DESCRIPTION:Eğitim-Öğretim\\n${finals.url}\r\n`)
    expect(ics).toContain(`URL:${finals.url}\r\n`)
    expect(academicEvent(finals).file).toBe("akademik-2027-01-04.ics")
  })
})

describe("one university event", () => {
  test("keeps its Istanbul hours, also when it runs over several days", () => {
    const event = campusEvent(concert)
    expect(event).toMatchObject({ allDay: false, start: "2026-12-09T19:30", end: "2026-12-09T21:00", location: "Albert Long Hall" })
    expect(google(googleEventUrl(event)).get("dates")).toBe("20261209T193000/20261209T210000")
    expect(google(googleEventUrl(event)).get("ctz")).toBe("Europe/Istanbul")
    const festival = campusEvent({ ...concert, start: "2026-12-10T10:00:00+03:00", end: "2026-12-12T17:00:00+03:00" })
    expect(unfold(eventIcs(festival, new Date(0)))).toContain("DTEND;TZID=Europe/Istanbul:20261212T170000\r\n")
  })

  test("is all day when the calendar stores it as midnight to 23:59, over every day it gives", () => {
    const fair = { ...concert, start: "2027-05-04T00:00:00+03:00", end: "2027-05-06T23:59:59+03:00" }
    expect(isAllDay(fair)).toBe(true)
    expect(google(googleEventUrl(campusEvent(fair))).get("dates")).toBe("20270504/20270507")
    // The academic calendar's way: 03:00, its UTC midnight.
    expect(isAllDay({ ...concert, start: "2027-05-10T03:00:00+03:00", end: "2027-05-10T23:59:00+03:00" })).toBe(true)
    // Midnight to the evening, or no end, is a time.
    expect(isAllDay({ ...concert, start: "2027-05-11T00:00:00+03:00", end: "2027-05-11T18:00:00+03:00" })).toBe(false)
    expect(isAllDay({ ...concert, start: "2027-05-11T00:00:00+03:00", end: undefined })).toBe(false)
  })

  test("without an end it is a moment: the file has no DTEND, Google gets the start twice", () => {
    const moment = campusEvent({ ...concert, end: undefined })
    expect(google(googleEventUrl(moment)).get("dates")).toBe("20261209T193000/20261209T193000")
    expect(unfold(eventIcs(moment, new Date(0)))).not.toContain("DTEND")
  })

  test("has the UID and the words events.ics gives it", () => {
    // job/tests/test_feeds.py checks the same UIDs on the Python side.
    expect(campusUid(concert)).toBe("etkinlik-16873@boun.app")
    expect(campusUid({ ...concert, url: { en: "https://takvim.bogazici.edu.tr/en/events/bu/Open-Day" } })).toBe("etkinlik-bu-open-day@boun.app")
    const event = campusEvent(concert)
    expect(event.title).toBe("Romantik İzler")
    expect(event.details).toBe(`Romantic Traces\n${concert.url.tr}`)
    // An event the calendar has only in English is in English.
    expect(campusEvent({ ...concert, title: { en: "Spring Festival" }, url: { en: concert.url.en } })).toMatchObject({ title: "Spring Festival", details: concert.url.en, url: concert.url.en })
  })
})
