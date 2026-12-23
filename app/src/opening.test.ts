// The inline script in index.html that asks for the opening screen's data
// while the app's code still loads. It writes the file names by itself, so it
// must name exactly the files the app then reads (src/lib/api.ts): any other is
// downloaded for nothing on a slow phone, and the menu still waits.
import { readFileSync } from "node:fs"
import { afterEach, expect, test, vi } from "vitest"
import * as api from "./lib/api"
import { academicYearOf } from "./lib/campus"
import { istanbul } from "./lib/dates"

const INDEX = readFileSync(new URL("../index.html", import.meta.url), "utf8")
const SCRIPT = [...INDEX.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((s) => s.includes("window.opening"))!

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The files the page asks for at an address and a moment, and its requests. */
function open(url: string, at: string) {
  vi.useFakeTimers({ now: Date.parse(at) })
  const asked: string[] = []
  const fetch = async (url: string) => {
    asked.push(url)
    return new Response('{"from":"index.html"}')
  }
  const window: { opening?: typeof globalThis.opening } = {}
  new Function("window", "location", "fetch", SCRIPT)(window, new URL(url, "https://boun.app"), fetch)
  return { files: Object.keys(window.opening!), asked, opening: window.opening }
}

/** The files these reads ask the server for. */
function read(...reads: (() => Promise<unknown>)[]): string[] {
  const asked: string[] = []
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url.replace(api.API, ""))
    return new Response("", { status: 404 })
  })
  for (const r of reads) void r()
  return asked
}

const menu = (date: string) => [() => api.day(date), () => api.dayDishes(date)]

test("Bugün asks for today's menu, the announcements and the academic year, by Istanbul's date", () => {
  // 21:30 UTC on 31 August is already 1 September in Istanbul, and another academic year
  const { files } = open("/", "2026-08-31T21:30:00Z")
  expect(istanbul(new Date()).date).toBe("2026-09-01")
  expect(files).toEqual(read(...menu("2026-09-01"), api.announcements, () => api.academicYear(academicYearOf("2026-09-01"))))
})

test("after dinner Bugün shows tomorrow's menu, so it asks for that too", () => {
  expect(open("/", "2026-12-31T16:30:00Z").files.slice(-2)).toEqual(read(...menu("2027-01-01")))
  expect(open("/", "2026-12-30T15:30:00Z").files).not.toContain("days/2026/2026-12-31.json")
})

test("Menü asks for the day in the address, or today's when it has none", () => {
  expect(open("/menu/?date=2025-03-04", "2026-12-09T09:00:00Z").files).toEqual(read(...menu("2025-03-04")))
  expect(open("/menu/", "2026-12-10T09:00:00Z").files).toEqual(read(...menu("2026-12-10")))
  expect(open("/menu/?date=yarın", "2026-12-11T09:00:00Z").files).toEqual(read(...menu("2026-12-11")))
})

test("Kampüs and /status/ ask for what their first card shows", () => {
  const now = "2026-12-09T09:00:00Z"
  expect(open("/campus/", now).files).toEqual(["academic/index.json", "academic/2026-2027.json"])
  expect(open("/campus/?view=sinebu", now).files).toEqual(read(api.screenings))
  expect(open("/campus/?view=sinebu-history", now).files).toEqual(["screenings.json"])
  expect(open("/status/", now).files).toEqual(read(api.status))
})

// Yemekler waits for all.json, 137 kB: beside the app's code it would make the page itself show later.
test("a page without data asks for none, and Yemekler not yet", () => {
  for (const url of ["/more/", "/menu/?view=dishes"]) {
    expect(open(url, "2026-12-09T09:00:00Z").files).toEqual([])
  }
})

// With <link rel="preload"> Safari kept the answer to itself, and an iPhone downloaded each file twice.
test("the app takes the answers and does not ask again", async () => {
  const { asked, opening } = open("/menu/?date=2025-03-05", "2026-12-09T09:00:00Z")
  expect(asked).toEqual([`${api.API}days/2025/2025-03-05.json`, `${api.API}dishes/2025/2025-03-05.json`])
  vi.stubGlobal("opening", opening)
  expect(read(...menu("2025-03-05"))).toEqual([])
  expect(await api.day("2025-03-05")).toEqual({ from: "index.html" })
  expect(opening).toEqual({}) // an answer can be read once: the next reading asks the server
})
