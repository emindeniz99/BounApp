// /status/ must not worry a student over one timed-out run, must not say
// "up to date" once the menus have really stopped, and must agree with
// job/health.py, which tells the owner about the same failures.
import { readFileSync } from "node:fs"
import { afterEach, describe, expect, it, vi } from "vitest"
import { STRINGS } from "../i18n"
import type { Status } from "./api"
import { istanbul } from "./dates"
import { COMING_DAYS, FAILED_RUNS, UNPUBLISHED, listed, stateOf, verdictOf } from "./status"

const LIVE = JSON.parse(readFileSync(new URL("./fixtures/status-2026-12-22.json", import.meta.url), "utf8")) as Status
const at = (iso: string) => istanbul(new Date(iso))
const NOW = at("2026-12-22T20:28:00Z") // three hours after the fixture's run
const failed = (failed_runs?: number) => ({ ok: false, error: "URLError: <urlopen error timed out>", failed_runs, failing_since: "2026-12-22T08:30:46+00:00" })
const withMenu = (menu: Status["sources"][string]): Status => ({ ...LIVE, sources: { ...LIVE.sources, menu } })

it("uses job/health.py's limits, so the page and the owner's issue agree", () => {
  const health = readFileSync(new URL("../../../job/health.py", import.meta.url), "utf8")
  expect(health).toMatch(new RegExp(`^RUNS = ${FAILED_RUNS}$`, "m"))
  expect(health).toMatch(new RegExp(`^COMING_DAYS = ${COMING_DAYS}$`, "m"))
})

it("a source counts as failing from the third failed run, not before", () => {
  expect(stateOf({ ok: true })).toBe("ok")
  expect(stateOf(failed())).toBe("missed") // a status.json from before the count
  expect(stateOf(failed(2))).toBe("missed")
  expect(stateOf(failed(3))).toBe("failing")
})

// Each new month can start before its menu is out. The university's site works then.
describe("a menu that is not published yet", () => {
  const late = { ok: false, items: 0, error: "no menu days for 2027-01 or the next month", failed_runs: 5, failing_since: "2027-01-01T02:31:00+00:00" }

  it("is not a site that cannot be read, however many runs it takes", () => {
    expect(stateOf(late)).toBe("unpublished")
    expect(verdictOf(withMenu(late), true, NOW)).toBe("noMenu")
    // together with another error the site did not answer in full
    expect(stateOf({ ...late, error: `2027-02: URLError: timed out; ${late.error}` })).toBe("failing")
  })

  it("is told apart by the job's own words", () => {
    const words = /errors\.append\(f"(no menu days for .*)"\)/.exec(readFileSync(new URL("../../../job/run.py", import.meta.url), "utf8"))![1]!
    expect(words.replace("{today:%Y-%m}", "2027-01")).toMatch(UNPUBLISHED)
  })
})

describe("the answer to 'are the menus up to date'", () => {
  it("stays yes while the menu has missed only a run or two, or another source fails", () => {
    expect(verdictOf(LIVE, false, NOW)).toBe("current")
    expect(verdictOf(withMenu(failed(2)), false, NOW)).toBe("current")
    expect(verdictOf({ ...LIVE, sources: { ...LIVE.sources, cinema: failed(9) } }, false, NOW)).toBe("current")
  })

  it("turns to maybe not when the menu keeps failing or is not in the file", () => {
    expect(verdictOf(withMenu(failed(3)), false, NOW)).toBe("maybeOld")
    expect(verdictOf({ ...LIVE, sources: {} }, false, NOW)).toBe("maybeOld")
  })

  // status.json keeps its time when a run finds nothing new, so a day and a
  // half without an update is normal; a job that stopped still reads all "ok".
  it("turns to maybe not when nothing has run for three days, though every source reads ok", () => {
    expect(verdictOf(LIVE, false, at("2026-12-24T03:28:00Z"))).toBe("current")
    expect(verdictOf(LIVE, false, at("2026-12-25T17:28:00Z"))).toBe("maybeOld")
  })

  it("says so when no menu is published for the coming week", () => {
    expect(verdictOf(LIVE, true, NOW)).toBe("noMenu")
  })
})

it("lists the menus first, then what fails, and drops nothing", () => {
  const sources = { ...LIVE.sources, shuttle: failed(1), prices: failed(4) }
  const keys = listed(sources).map(([key]) => key)
  expect(keys.slice(0, 3)).toEqual(["menu", "prices", "shuttle"])
  expect([...keys].sort()).toEqual(Object.keys(sources).sort())
})

it("every source the job publishes has a name in both languages", () => {
  for (const key of Object.keys(LIVE.sources)) {
    expect(STRINGS.tr.sources[key], key).toBeTruthy()
    expect(STRINGS.en.sources[key], key).toBeTruthy()
  }
})

describe("noMenuAhead", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })
  async function ask(answer: (url: string) => Response) {
    vi.resetModules() // api.ts and status.ts keep what they read
    const fetch = vi.fn(async (url: string) => answer(url))
    vi.stubGlobal("fetch", fetch)
    const { noMenuAhead } = await import("./status")
    return { none: await noMenuAhead("2026-12-29"), read: fetch.mock.calls.length }
  }

  it("is true only when all seven days have no file, into the next year", async () => {
    expect(await ask(() => new Response("", { status: 404 }))).toEqual({ none: true, read: 7 })
    expect(await ask((url) => (url.endsWith("/2027/2027-01-04.json") ? new Response("{}") : new Response("", { status: 404 })))).toEqual({ none: false, read: 7 })
  })

  it("stops at the first day with a menu", async () => {
    expect(await ask(() => new Response("{}"))).toEqual({ none: false, read: 1 })
  })

  it("notices a menu published while the page is open", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-29T09:00:00+03:00") })
    try {
      let out = false
      vi.stubGlobal("fetch", async () => new Response("{}", { status: out ? 200 : 404 }))
      const { noMenuAhead } = await import("./status")
      expect(await noMenuAhead("2026-12-29")).toBe(true)
      out = true
      await vi.advanceTimersByTimeAsync(60 * 60_000)
      noMenuAhead("2026-12-29")
      await vi.advanceTimersByTimeAsync(0)
      expect(await noMenuAhead("2026-12-29")).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it("does not claim there is no menu when the days cannot be read", async () => {
    expect((await ask(() => { throw new TypeError("Failed to fetch") })).none).toBe(false)
  })
})
