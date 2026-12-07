import { describe, expect, it } from "vitest"
import { OLD_PATHS, TAB_PATHS } from "./routes"

describe("old tab paths", () => {
  // Bookmarks and shared links from before 2026-12-07 use the Turkish paths:
  // each must land on a tab that exists, and must not shadow a current one.
  it("redirect to a current tab and never reuse a current path", () => {
    for (const [old, path] of Object.entries(OLD_PATHS)) {
      expect(TAB_PATHS).toContain(path)
      expect(TAB_PATHS).not.toContain(old)
    }
  })
})
