// English counts must agree with their number: a dish served once at
// breakfast, a data source holding one record, one matching dish or a run a
// day old read as "1 times", "1 items", "1 ... match" and "1 days ago"
// before. Turkish needs no plural, so these are English-only.
import { expect, test } from "vitest"
import { STRINGS } from "./i18n"

const en = STRINGS.en

test("English counts of one are singular", () => {
  expect(en.breakfastOnly(1)).toBe("Once at breakfast. Breakfast has been recorded since October 2026.")
  expect(en.sourceMissed(1, en.lasting(1440))).toBe("Not read on the last try · for 1 day")
  expect(en.matching(1, 40)).toBe("1 of 40 dishes matches")
  expect(en.ago(1440)).toBe("1 day ago")
  expect(en.slotsNote(1)).toBe("1 Başka Çarşamba screening whose program names no film is not counted.")
})

test("English counts above one stay plural", () => {
  expect(en.breakfastOnly(3)).toBe("3 times at breakfast. Breakfast has been recorded since October 2026.")
  expect(en.sourceMissed(2, en.lasting(2880))).toBe("Not read on the last 2 tries · for 2 days")
  expect(en.matching(5, 40)).toBe("5 of 40 dishes match")
  expect(en.ago(2879)).toBe("1 day ago")
  expect(en.ago(2880)).toBe("2 days ago")
  expect(en.slotsNote(4)).toBe("4 Başka Çarşamba screenings whose program names no film are not counted.")
})

// The countdown under an hour read "0 sa 25 dk kaldı": a zero hour is noise
// on the biggest number on Bugün, so under an hour it shows minutes only.
test("a countdown under an hour shows no zero hours", () => {
  expect(STRINGS.tr.left(25)).toBe("25 dk kaldı")
  expect(en.left(25)).toBe("25 min left")
  expect(STRINGS.tr.left(85)).toBe("1 sa 25 dk kaldı")
  expect(en.left(85)).toBe("1 h 25 min left")
})

// "2 sa 0 dk kaldı" is the same noise at the other end: a whole hour names no minutes.
test("a countdown of whole hours shows no zero minutes", () => {
  expect(STRINGS.tr.left(120)).toBe("2 sa kaldı")
  expect(en.left(120)).toBe("2 h left")
  expect([STRINGS.tr.startsIn(60), en.startsIn(60)]).toEqual(["1 sa sonra", "in 1 h"])
  expect([STRINGS.tr.shuttleIn(60), en.shuttleIn(60)]).toEqual(["1 sa sonra", "in 1 h"])
  expect(STRINGS.tr.shuttleIn(0)).toBe("şimdi") // the bus at the stop is not "0 dk sonra"
})
