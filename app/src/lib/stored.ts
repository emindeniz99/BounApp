// A value kept on the phone (localStorage) and shared by every open tab. Each
// tab once wrote its own old copy of the whole object, so a choice made in one
// tab erased those made in another since: a value is now read again before
// each change, and when another tab changes it.

/** parse gets whatever is stored under the key, null when nothing or no JSON is, and must make a sound value of it. */
export function stored<T>(key: string, parse: (json: unknown) => T) {
  let text: string | null | undefined
  let current: T
  const listeners = new Set<() => void>()

  /** Reads the value if another tab changed it. One this tab could not save (below) stays. */
  function sync(): boolean {
    let now: string | null = null
    let json: unknown = null
    try {
      now = localStorage.getItem(key)
    } catch {
      // no storage
    }
    if (now === text) return false
    try {
      json = JSON.parse(now ?? "null")
    } catch {
      // not JSON
    }
    text = now
    current = parse(json)
    return true
  }
  sync()

  const tell = () => listeners.forEach((l) => l())
  const onOther = () => void (sync() && tell())

  return {
    get: () => current,
    set(change: (now: T) => T) {
      sync()
      current = change(current)
      try {
        const next = JSON.stringify(current)
        localStorage.setItem(key, next)
        text = next
      } catch {
        // private mode or a full disk: the change lasts for this visit only
      }
      tell()
    },
    subscribe(listener: () => void) {
      if (listeners.size === 0) {
        addEventListener("storage", onOther)
        addEventListener("pageshow", onOther) // a page back from the back/forward cache heard no storage events
      }
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) {
          removeEventListener("storage", onOther)
          removeEventListener("pageshow", onOther)
        }
      }
    },
  }
}
