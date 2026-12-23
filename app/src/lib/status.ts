// What /status/ says about the data: status.json's sources, and whether the
// menus can be trusted. A source that misses a run is normal (the university's
// sites time out now and then) and its earlier data stays, so it counts as a
// problem only where job/health.py would open an issue for it.
import { FRESH_MS, type Status, day, settled } from "./api"
import { type Clock, addDays, istanbul, minutesBetween } from "./dates"

/** As RUNS and COMING_DAYS in job/health.py (status.test.ts compares them). */
export const FAILED_RUNS = 3
export const COMING_DAYS = 7
/** The job runs twice a day but writes run_at only when something changed; the
 * longest gap in December 2026 was 34 hours. Three days means it has stopped. */
export const OLD_MINUTES = 3 * 1440

export type Source = Status["sources"][string]
/** "missed": failed fewer than FAILED_RUNS runs in a row. "unpublished": the site answers, but this month's
 * and the next month's menus are not on it (a run the job counts as failed, so that the owner hears of it). */
export type SourceState = "ok" | "unpublished" | "missed" | "failing"

/** The whole error of such a run, as run_menu in job/run.py words it (status.test.ts compares them). */
export const UNPUBLISHED = /^no menu days for \d{4}-\d\d or the next month$/

export const runsMissed = (src: Source): number => (src.ok ? 0 : (src.failed_runs ?? 1))

export function stateOf(src: Source): SourceState {
  if (src.ok) return "ok"
  if (UNPUBLISHED.test(src.error ?? "")) return "unpublished"
  return runsMissed(src) < FAILED_RUNS ? "missed" : "failing"
}

/** Minutes since an ISO time. A phone whose clock runs behind the server's
 * would otherwise read "-3 min ago". */
export const minutesSince = (iso: string, now: Clock): number => Math.max(0, minutesBetween(istanbul(new Date(iso)), now))

/** The menus come first, as they are what a student asks about; then what fails, then the rest as status.json lists them. */
export function listed(sources: Status["sources"]): [string, Source][] {
  const rank = ([key, src]: [string, Source]) => (key === "menu" ? 0 : { failing: 1, missed: 2, unpublished: 2, ok: 3 }[stateOf(src)])
  return Object.entries(sources).sort((a, b) => rank(a) - rank(b))
}

export type Verdict = "current" | "maybeOld" | "noMenu"

export function verdictOf(s: Status, noMenu: boolean, now: Clock): Verdict {
  const menu = s.sources.menu
  if (minutesSince(s.run_at, now) >= OLD_MINUTES || !menu || stateOf(menu) === "failing") return "maybeOld"
  return noMenu ? "noMenu" : "current"
}

const ahead = new Map<string, { p: Promise<boolean>; at: number }>()

async function noneFrom(today: string): Promise<boolean> {
  for (let i = 0; i < COMING_DAYS; i++) if (await day(addDays(today, i))) return false
  return true
}

/** Whether none of the COMING_DAYS days from today has a menu. Usually the
 * first day has one, so this reads one file. Offline a day may be missing from
 * the phone: that is not known, so not "none". Looked up again when old, as
 * load() does, behind the answer shown. */
export function noMenuAhead(today: string): Promise<boolean> {
  const now = Date.now()
  let have = ahead.get(today)
  if (!have) {
    have = { p: noneFrom(today).catch(() => false), at: now }
    ahead.set(today, have)
  } else if (now - have.at >= FRESH_MS) {
    const shown = have
    shown.at = now
    void noneFrom(today).then((none) => (shown.p = settled(none)), () => undefined)
  }
  return have.p
}
