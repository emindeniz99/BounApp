// What a student picks in one tab must show in the others without a reload,
// or the other tab offers a choice that was already made.
import { afterEach, expect, test, vi } from "vitest"
import { stored } from "./stored"

afterEach(() => vi.unstubAllGlobals())

test("another tab's change is told to the screens, one's own old value is not", () => {
  const store = new Map([["k", "1"]])
  const page = new EventTarget()
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page))
  vi.stubGlobal("removeEventListener", page.removeEventListener.bind(page))
  const value = stored<number>("k", (json) => Number(json))
  const screen = vi.fn()
  const stop = value.subscribe(screen)

  store.set("other", "x")
  page.dispatchEvent(new Event("storage")) // some other key
  expect(screen).not.toHaveBeenCalled()

  store.set("k", "2")
  page.dispatchEvent(new Event("storage"))
  expect(screen).toHaveBeenCalledTimes(1)
  expect(value.get()).toBe(2)

  store.set("k", "3") // while this page was in the back/forward cache
  page.dispatchEvent(new Event("pageshow"))
  expect(value.get()).toBe(3)

  stop()
  store.set("k", "4")
  page.dispatchEvent(new Event("storage"))
  expect(screen).toHaveBeenCalledTimes(2)
})
