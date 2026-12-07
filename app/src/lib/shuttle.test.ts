// A student reads "next shuttle in N min" and walks to the stop. A bus shown
// on a day it does not run, or one skipped because the list was out of order,
// costs them a wait or a missed class.
import { describe, expect, test } from "vitest"
import type { Shuttle, ShuttleRoute } from "./api"
import { dayNames, departuresOn, nextDepartures, pickRoute } from "./shuttle"

const MONDAY = 1
const SATURDAY = 6
const SUNDAY = 0

const route = (id: number, first: string, departures: ShuttleRoute["departures"]): ShuttleRoute => ({
  id,
  name: { tr: `${first} Kalkışlı`, en: `${first} Departure` },
  url: { tr: `https://mekik.bogazici.edu.tr/route.php?id=${id}&lang=tr`, en: `https://mekik.bogazici.edu.tr/route.php?id=${id}&lang=en` },
  stops: [
    { role: "departure", name: { tr: first, en: first } },
    { role: "arrival", name: { tr: "Etiler Kapı", en: "Etiler Gate" } },
  ],
  departures,
})

// Times as route 3 lists them on 2026-12-07, and route 5's weekday-only bus.
const hisar = route(3, "Güney Meydan", ["08:35", "09:25", "09:45", "10:25", "14:25", "16:50"].map((time) => ({ time })))
const kilyos = route(5, "Anadolu Hisarı Kampüs", [{ time: "14:00", days: [1, 2, 3, 4, 5] }])

describe("nextDepartures", () => {
  test("gives the next three from now, with the minutes to each", () => {
    expect(nextDepartures(hisar, MONDAY, 9 * 60 + 30)).toEqual([
      { minute: 9 * 60 + 45, in: 15 },
      { minute: 10 * 60 + 25, in: 55 },
      { minute: 14 * 60 + 25, in: 295 },
    ])
  })

  test("a bus leaving this minute is still catchable", () => {
    expect(nextDepartures(hisar, MONDAY, 16 * 60 + 50)).toEqual([{ minute: 16 * 60 + 50, in: 0 }])
  })

  test("after the last bus there is nothing left today", () => {
    expect(nextDepartures(hisar, MONDAY, 17 * 60)).toEqual([])
  })

  test("a list out of order on the page still yields the soonest bus first", () => {
    const shuffled = { ...hisar, departures: [...hisar.departures].reverse() }
    expect(nextDepartures(shuffled, MONDAY, 9 * 60)[0]).toEqual({ minute: 9 * 60 + 25, in: 25 })
  })
})

describe("days", () => {
  test("a Monday-to-Friday bus is not offered on Saturday or Sunday", () => {
    expect(departuresOn(kilyos, MONDAY)).toEqual([14 * 60])
    expect(departuresOn(kilyos, SATURDAY)).toEqual([])
    expect(departuresOn(kilyos, SUNDAY)).toEqual([])
  })

  test("a bus the page lists without days is kept on every day; the app adds no rule of its own", () => {
    expect(departuresOn(hisar, SUNDAY)).toHaveLength(6)
  })

  test("the same time on two day sets is one bus on a day both cover", () => {
    const both = { ...kilyos, departures: [...kilyos.departures, { time: "14:00" }] }
    expect(departuresOn(both, MONDAY)).toEqual([14 * 60])
  })

  test("day names follow the university's pills", () => {
    expect(dayNames([1, 2, 3, 4, 5], "tr")).toBe("Pzt–Cum")
    expect(dayNames([1, 2, 3, 4, 5], "en")).toBe("Mon–Fri")
    expect(dayNames([6, 7], "tr")).toBe("Cmt, Paz")
  })
})

describe("pickRoute", () => {
  const anadoluHisari = route(5, "Anadolu Hisarı Kampüs", [{ time: "14:00" }])
  const hisarCampus = route(4, "Hisar Kampüs", [{ time: "08:55" }])
  const data: Shuttle = { source: "https://mekik.bogazici.edu.tr/", read_on: "2026-12-07", routes: [hisar, anadoluHisari, hisarCampus] }

  test("the route the student picked wins", () => {
    expect(pickRoute(data, 5, "Kuzey")?.id).toBe(5)
  })

  test("without a pick, the first route leaving from the student's campus; Hisar is not Anadolu Hisarı", () => {
    expect(pickRoute(data, null, "Hisar")?.id).toBe(4)
    expect(pickRoute(data, null, "Anadolu Hisarı")?.id).toBe(5)
  })

  test("a picked route the university removed falls back instead of showing nothing", () => {
    expect(pickRoute(data, 99, "Kilyos")?.id).toBe(3)
  })
})
