// The install hint must match the phone: an iPhone has no install button and
// needs Safari's Share menu, an Android phone gets the Play Store app. Showing
// the wrong one tells the student to tap something that is not there.
import { describe, expect, test } from "vitest"
import { platform } from "./install"

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15"
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

describe("platform", () => {
  test("an iPhone gets the Safari hint", () => {
    expect(platform(IPHONE, 5)).toBe("ios")
  })

  test("an iPad says it is a Mac, but its touch screen gives it away", () => {
    expect(platform(IPAD, 5)).toBe("ios")
    expect(platform(IPAD, 0)).toBe("other") // a real Mac: no Share-menu hint
  })

  test("an Android phone gets the Play Store app", () => {
    expect(platform(ANDROID, 5)).toBe("android")
  })
})
