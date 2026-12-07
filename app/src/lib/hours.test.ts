// The hero card answers "can I eat now, and until when?". A wrong window
// sends a student to a closed cafeteria, so each campus rule is pinned here.
import { describe, expect, test } from "vitest"
import { atTime, serving, windows } from "./hours"

const at = (h: number, m = 0) => h * 60 + m
const MONDAY = 1
const SATURDAY = 6

describe("serving", () => {
  test("lunch is open at 12:40 on a weekday at Kuzey, with 1:50 left", () => {
    const s = serving(windows("kuzey", MONDAY), at(12, 40))
    expect(s).toMatchObject({ state: "open", meal: "lunch", left: 110 })
    expect(s.state === "open" && Math.round(s.progress * 100)).toBe(39)
  })

  test("Güney opens lunch at 12:15, later than the other campuses", () => {
    expect(serving(windows("guney", MONDAY), at(12))).toMatchObject({ state: "next", meal: "lunch", startsIn: 15 })
    expect(serving(windows("kuzey", MONDAY), at(12))).toMatchObject({ state: "open", meal: "lunch" })
  })

  test("Hisar has no breakfast or dinner, and nothing at weekends", () => {
    expect(serving(windows("hisar", MONDAY), at(8))).toMatchObject({ state: "next", meal: "lunch" })
    expect(serving(windows("hisar", MONDAY), at(15))).toEqual({ state: "over" })
    expect(serving(windows("hisar", SATURDAY), at(12, 30))).toEqual({ state: "over" })
  })

  test("weekends follow the weekend hours: breakfast until 10:00, lunch from 12:00", () => {
    expect(serving(windows("kuzey", SATURDAY), at(9, 45))).toMatchObject({ state: "open", meal: "breakfast" })
    expect(serving(windows("kuzey", SATURDAY), at(11, 45))).toMatchObject({ state: "next", meal: "lunch" })
  })

  test("a window's closing minute is already closed", () => {
    expect(serving(windows("kuzey", MONDAY), at(14, 30))).toMatchObject({ state: "next", meal: "dinner" })
  })

  test("after dinner the day is over", () => {
    expect(serving(windows("kilyos", MONDAY), at(20))).toEqual({ state: "over" })
  })
})

describe("atTime writes the suffix the spoken time takes", () => {
  test.each([
    [at(14, 30), "14:30'da"],
    [at(12, 15), "12:15'te"],
    [at(17), "17:00'de"],
    [at(19, 15), "19:15'te"],
    [at(10), "10:00'da"],
    [at(12), "12:00'de"],
    [at(13, 45), "13:45'te"],
    [at(9, 30), "09:30'da"],
    [at(7, 40), "07:40'ta"],
    [at(16), "16:00'da"],
  ])("%i → %s", (minute, text) => {
    expect(atTime(minute)).toBe(text)
  })
})
