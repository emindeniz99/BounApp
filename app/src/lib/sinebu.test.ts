import { describe, expect, test } from "vitest"
import type { Screening } from "./api"
import { archive, filmGroups, partKey, searchFilms, stripMarker, titleParts } from "./sinebu"

const s = (date: string, title: string, time?: string): Screening => ({ date, title, ...(time ? { time } : {}) })

describe("one film under the spellings the programs used", () => {
  // Every pair below is a pair of real titles from the cinema files.
  test("joins a Turkish title with the same film written with its original one", () => {
    const groups = filmGroups([
      s("2019-10-02", "PARAZİT", "19:00"),
      s("2019-11-15", "PARASITE / PARAZİT", "21:30"),
      s("2020-03-04", "PARAZİT SİYAH BEYAZ", "19:00"),
      s("2019-10-20", "DOLOR Y GLORIA / ACI VE ZAFER", "16:15"),
      s("2019-10-21", "DOLOR Y GLORIA / ACI VE ZAFER", "16:15"),
      s("2019-11-01", "PAIN AND GLORY / ACI VE ZAFER", "16:15"),
    ])
    expect(groups.map((g) => [g.title, g.titles, g.screenings.length])).toEqual([
      ["PARAZİT / PARASITE", ["PARASITE / PARAZİT", "PARAZİT", "PARAZİT SİYAH BEYAZ"], 3],
      // Two original titles, one Turkish: the one shown most wins.
      ["ACI VE ZAFER / DOLOR Y GLORIA", ["DOLOR Y GLORIA / ACI VE ZAFER", "PAIN AND GLORY / ACI VE ZAFER"], 3],
    ])
  })

  test("ignores case, dotted capitals, punctuation, '&' and a slash without spaces", () => {
    // Each group shows its most screened spelling, as in the data.
    const groups = filmGroups([
      s("2019-09-20", "WHO YOU THINK I AM / HANGİ KADIN?"),
      s("2019-09-21", "WHO YOU THINK I AM / HANGİ KADIN?"),
      s("2019-10-01", "WHO YOU THİNK I AM? / HANGİ KADIN?"),
      s("2020-01-17", "MATTHIAS & MAXIME"),
      s("2020-01-18", "MATTHIAS & MAXIME"),
      s("2020-02-01", "MATTHIAS VE MAXIME"),
      s("2022-12-10", "BROKER/BEBEK SERVİSİ"),
      s("2022-11-10", "BEBEK SERVİSİ"),
      s("2020-03-01", "8 1/2"),
    ])
    expect(groups.map((g) => g.title).sort()).toEqual(["8 1/2", "BEBEK SERVİSİ / BROKER", "HANGİ KADIN? / WHO YOU THINK I AM", "MATTHIAS & MAXIME"])
    expect(titleParts("8 1/2")).toEqual(["8 1/2"])
    expect(titleParts("NOCHE DE FUEGO/ YANGIN GECESİ")).toEqual(["NOCHE DE FUEGO", "YANGIN GECESİ"])
    expect(partKey("L’IMMENSITA")).toBe("l immensita")
  })

  test("reads past the program's series and talk markers, and keeps them as a note", () => {
    expect(stripMarker("BAŞKA ÇARŞAMBA - KÜLT - ŞARKÜTERİ")).toEqual({ film: "KÜLT - ŞARKÜTERİ", note: "BAŞKA ÇARŞAMBA" })
    expect(stripMarker("(Söyleşi) KRALİÇE LEAR")).toEqual({ film: "KRALİÇE LEAR", note: "(Söyleşi)" })
    expect(stripMarker("NEBULA Seans Sonrası Yönetmen Katılımlı Söyleşi")).toEqual({ film: "NEBULA", note: "Seans Sonrası Yönetmen Katılımlı Söyleşi" })
    expect(stripMarker("OTİZM DOSTU GÖSTERİM MIRAI")).toEqual({ film: "MIRAI", note: "OTİZM DOSTU GÖSTERİM" })
    // The series slot with no film named is its own entry, not a film's.
    expect(stripMarker("BAŞKA ÇARŞAMBA")).toEqual({ film: "BAŞKA ÇARŞAMBA" })
    const [ema, slot] = filmGroups([s("2019-12-18", "BAŞKA ÇARŞAMBA - EMA"), s("2019-12-27", "EMA"), s("2019-04-10", "BAŞKA ÇARŞAMBA")])
    expect([ema!.title, ema!.titles]).toEqual(["EMA", ["BAŞKA ÇARŞAMBA - EMA", "EMA"]])
    expect(slot!.title).toBe("BAŞKA ÇARŞAMBA")
  })

  test("keeps apart titles that share no words, even when they are probably one film", () => {
    // LITTLE JOE and KÜÇÜK JOE: nothing in the data links them, so no guess does either.
    expect(filmGroups([s("2019-12-04", "LITTLE JOE"), s("2020-01-10", "KÜÇÜK JOE")])).toHaveLength(2)
    expect(filmGroups([s("2019-06-01", "GÜVERCİN HIRSIZLARI"), s("2019-10-01", "GÜVERCİN")])).toHaveLength(2)
  })
})

describe("the title shown", () => {
  const shown = (title: string, date: string) => filmGroups([s(date, title)])[0]!.title

  // The film sheet sets the first title large and the second under it, so a program's order decides which
  // one a student reads: old films had the English title there, this term's the Turkish one.
  test("is the Turkish one first, whichever order the program used that year", () => {
    expect(shown("THE FAREWELL / ELVEDA", "2020-01-31")).toBe("ELVEDA / THE FAREWELL")
    expect(shown("BROKER/BEBEK SERVİSİ", "2022-12-03")).toBe("BEBEK SERVİSİ / BROKER")
    expect(shown("CLOSE / YAKIN", "2023-06-16")).toBe("YAKIN / CLOSE") // the last program in the old order
    expect(shown("KEFARET / ATONEMENT", "2026-11-27")).toBe("KEFARET / ATONEMENT")
    // the one pair of 2019 to 2023 that the program wrote the other way round
    expect(shown("CESARETİN VAR MI AŞKA / JEUX D'ENFANTS", "2020-02-14")).toBe("CESARETİN VAR MI AŞKA / JEUX D'ENFANTS")
  })
})

describe("the archive", () => {
  const groups = filmGroups([
    s("2026-12-02", "KEFARET / ATONEMENT", "19:00"),
    s("2026-11-27", "KEFARET / ATONEMENT", "19:00"),
    s("2026-12-04", "AKIRA", "21:30"),
    s("2026-12-04", "AKIRA", "16:15"),
    s("2024-07-05", "GEÇİŞ", "19:00"),
    s("2024-06-28", "YURT", "19:00"),
  ])

  test("lists months newest first, each film with its count and first and last day that month", () => {
    const [dec, nov] = archive(groups)
    expect(dec).toEqual({
      kind: "month",
      month: "2026-12",
      screenings: 3,
      films: [
        { film: expect.objectContaining({ title: "KEFARET / ATONEMENT" }), count: 1, first: "2026-12-02", last: "2026-12-02" },
        { film: expect.objectContaining({ title: "AKIRA" }), count: 2, first: "2026-12-04", last: "2026-12-04" },
      ],
    })
    expect(nov).toMatchObject({ kind: "month", month: "2026-11", screenings: 1 })
  })

  test("shows the months no program covers as a gap, not as months without films", () => {
    expect(archive(groups).map((e) => (e.kind === "gap" ? `gap ${e.from}..${e.to} (${e.months})` : e.month))).toEqual([
      "2026-12",
      "2026-11",
      "gap 2024-08..2026-10 (27)",
      "2024-07",
      "2024-06",
    ])
  })
})

describe("search", () => {
  const groups = filmGroups([
    s("2019-10-02", "PARAZİT"),
    s("2019-11-15", "PARASITE / PARAZİT"),
    s("2019-11-15", "PARASITE / PARAZİT"),
    s("2019-12-18", "BAŞKA ÇARŞAMBA - EMA"),
    s("2019-12-27", "EMA"),
    s("2024-07-05", "KARGANIN UYKUSU"),
  ])

  test("finds a film by any of its spellings, Turkish letters or not", () => {
    expect(searchFilms(groups, "parazit").map((g) => g.title)).toEqual(["PARAZİT / PARASITE"])
    expect(searchFilms(groups, "PARASITE").map((g) => g.title)).toEqual(["PARAZİT / PARASITE"])
    expect(searchFilms(groups, "karganın").map((g) => g.title)).toEqual(["KARGANIN UYKUSU"])
    expect(searchFilms(groups, "karganin").map((g) => g.title)).toEqual(["KARGANIN UYKUSU"])
    expect(searchFilms(groups, "başka çarşamba").map((g) => g.title)).toEqual(["EMA"])
    expect(searchFilms(groups, "  ")).toEqual([])
  })

  test("returns every match: the page has no way to say that some are missing", () => {
    const many = filmGroups(Array.from({ length: 45 }, (_, i) => s("2019-10-08", `FİLM ${String.fromCharCode(65 + (i % 26))}${i}`)))
    expect(searchFilms(many, "film")).toHaveLength(45)
  })

  test("puts a match at a word's start before one inside a word, then the most screened", () => {
    const more = filmGroups([s("2019-10-08", "ANONS"), s("2024-07-05", "KARGANIN UYKUSU"), s("2024-07-06", "KARGANIN UYKUSU")])
    // KARGANIN UYKUSU has more screenings, but "an" only sits inside its first word.
    expect(searchFilms(more, "an").map((g) => g.title)).toEqual(["ANONS", "KARGANIN UYKUSU"])
  })
})
