// A student reads "next 59RK at 17:00" and walks to the stop. A Saturday
// shown with weekday times, the wrong end of the line, or a trip after
// midnight sorted to the morning costs them a wait in the cold.
import { describe, expect, test } from "vitest"
import type { IettLine } from "./api"
import { dayType, nextPlanned, noticesOn, otherDirection, pickDirection, plannedOn, titleCase, towards } from "./iett"

const MONDAY = 1
const SATURDAY = 6
const SUNDAY = 0
const at = (h: number, m = 0) => h * 60 + m
const times = (...t: string[]) => t.map((time) => ({ time }))

// 59RK as iett.json has it on 2026-12-07, cut to a few trips.
const rk: IettLine = {
  code: "59RK",
  url: "https://iett.istanbul/RouteDetail?hkod=59RK",
  terminals: ["BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ", "SARITEPE KAMPÜSÜ"],
  directions: [
    {
      from: "BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ",
      departures: {
        weekday: times("07:20", "08:15", "09:20", "17:00", "23:40"),
        saturday: [{ time: "08:00", mark: "S" }, ...times("08:50", "10:10")],
        sunday: times("08:50", "10:00"),
      },
    },
    { from: "SARITEPE KAMPÜSÜ", departures: { weekday: times("06:10", "06:45"), saturday: times("07:20"), sunday: times("07:20") } },
  ],
  marks: { S: "S İŞARETLİ SAATLERDE İTÜ REKTÖRLÜĞÜ-SARITEPE KAMPÜSÜ GÜZERGAHINDA HİZMET VERİR." },
  notices: [
    { text: "SARITEPE KAMPÜSÜ kalkışlı 17:20 seferi yapılamayacaktır.", seen_on: "2026-12-07" },
    { text: "Dünkü duyuru", seen_on: "2026-12-06" },
  ],
}
const hs: IettLine = {
  ...rk,
  code: "59HS",
  terminals: ["HACIOSMAN METRO", "SARITEPE KAMPÜSÜ"],
  directions: [
    { from: "HACIOSMAN METRO", departures: { weekday: times("08:10", "21:50"), saturday: [], sunday: [] } },
    { from: "SARITEPE KAMPÜSÜ", departures: { weekday: times("07:05"), saturday: [], sunday: [] } },
  ],
}

describe("the day's timetable", () => {
  test("Saturday and Sunday have their own columns; every other day is a weekday", () => {
    expect([SUNDAY, MONDAY, 5, SATURDAY].map(dayType)).toEqual(["sunday", "weekday", "weekday", "saturday"])
    expect(nextPlanned(rk.directions[0]!, SUNDAY, at(8))[0]).toEqual({ minute: at(8, 50), in: 50 })
  })

  test("gives the next three planned trips from now, with the minutes to each", () => {
    expect(nextPlanned(rk.directions[0]!, MONDAY, at(8))).toEqual([
      { minute: at(8, 15), in: 15 },
      { minute: at(9, 20), in: 80 },
      { minute: at(17), in: 540 },
    ])
    expect(nextPlanned(rk.directions[0]!, MONDAY, at(23, 41))).toEqual([])
  })

  test("a marked trip keeps its letter, so the card can say it runs elsewhere", () => {
    expect(nextPlanned(rk.directions[0]!, SATURDAY, at(7))[0]).toEqual({ minute: at(8), mark: "S", in: 60 })
  })

  test("a trip after midnight stays after the evening ones", () => {
    const late = { from: "X", departures: { weekday: times("23:30", "00:15"), saturday: [], sunday: [] } }
    expect(plannedOn(late, MONDAY)).toEqual([{ minute: at(23, 30) }, { minute: at(24, 15) }])
    expect(nextPlanned(late, MONDAY, at(23, 45))).toEqual([{ minute: at(24, 15), in: 30 }])
  })

  test("a line with no weekend trips has nothing on Saturday", () => {
    expect(nextPlanned(hs.directions[0]!, SATURDAY, 0)).toEqual([])
  })
})

describe("pickDirection", () => {
  test("from the main campuses: the end away from Sarıtepe, Boğaziçi for 59RK and Hacıosman for 59HS", () => {
    expect(pickDirection(rk, "kuzey")?.from).toBe("BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ")
    expect(pickDirection(hs, "guney")?.from).toBe("HACIOSMAN METRO")
    expect(towards(hs, pickDirection(hs, "guney")!)).toBe("SARITEPE KAMPÜSÜ")
  })

  test("on Kilyos: the buses that leave Sarıtepe", () => {
    expect(pickDirection(rk, "kilyos")?.from).toBe("SARITEPE KAMPÜSÜ")
    expect(towards(rk, pickDirection(rk, "kilyos")!)).toBe("BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ")
  })
})

// The swap button: a student on the main campus who is at Sarıtepe needs the
// buses that leave Sarıtepe, so a flipped line must give that terminal's own
// times, not the same list under swapped names.
describe("a direction the student chose", () => {
  test("flipping gives the other terminal's departures and destination", () => {
    const usual = pickDirection(rk, "kuzey")!
    const flipped = pickDirection(rk, "kuzey", otherDirection(rk, usual)!.from)!
    expect(flipped.from).toBe("SARITEPE KAMPÜSÜ")
    expect(towards(rk, flipped)).toBe("BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ")
    expect(nextPlanned(flipped, MONDAY, at(6))).toEqual([
      { minute: at(6, 10), in: 10 },
      { minute: at(6, 45), in: 45 },
    ])
    expect(nextPlanned(flipped, MONDAY, at(6))).not.toEqual(nextPlanned(usual, MONDAY, at(6)))
  })

  test("flipping twice comes back, so the button never strands a line on one side", () => {
    const usual = pickDirection(hs, "guney")!
    expect(otherDirection(hs, otherDirection(hs, usual)!)).toBe(usual)
  })

  test("the choice beats the campus default, on Kilyos too", () => {
    expect(pickDirection(rk, "kilyos", "BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ")?.from).toBe("BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ")
  })

  test("a terminal İETT no longer lists falls back to the campus default instead of an empty card", () => {
    expect(pickDirection(rk, "kuzey", "ESKİ DURAK")?.from).toBe("BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ")
    expect(pickDirection(rk, "kilyos", "ESKİ DURAK")?.from).toBe("SARITEPE KAMPÜSÜ")
  })
})

test("only the notices seen today are shown: yesterday's cancelled trip has run or not by now", () => {
  expect(noticesOn(rk, "2026-12-07")).toEqual(["SARITEPE KAMPÜSÜ kalkışlı 17:20 seferi yapılamayacaktır."])
  expect(noticesOn(rk, "2026-12-08")).toEqual([])
})

test("İETT's capitals read as names, with Turkish dotted and dotless i", () => {
  expect(titleCase("BOĞAZİÇİ ÜNİVERSİTESİ KAMPÜSÜ")).toBe("Boğaziçi Üniversitesi Kampüsü")
  expect(titleCase("HACIOSMAN METRO")).toBe("Hacıosman Metro")
})
