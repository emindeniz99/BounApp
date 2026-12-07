import { useEffect, useState } from "react"
import { type Clock, istanbul } from "./dates"

/** Istanbul's date and minute, refreshed every 20 seconds and on return to the tab. */
export function useNow(): Clock {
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
