import { useEffect, useState, useSyncExternalStore } from "react"
import { onRefresh, refreshes } from "./api"
import { type Clock, istanbul } from "./dates"

/** Istanbul's date and minute, refreshed every 20 seconds and on return to the tab.
 * Each new minute renders the screen, whose load() calls then read its old files again
 * (lib/api.ts); the answers render it once more, through here because every screen uses this. */
export function useNow(): Clock {
  useSyncExternalStore(onRefresh, refreshes, refreshes)
  const [now, setNow] = useState(() => istanbul(new Date()))
  useEffect(() => {
    const tick = () => setNow((prev) => {
      const next = istanbul(new Date())
      return next.minute === prev.minute && next.date === prev.date ? prev : next
    })
    const id = setInterval(tick, 20_000)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [])
  return now
}
