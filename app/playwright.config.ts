// The browser tests (e2e/): the production build in Chromium, with fixture
// data. Run `pnpm run build` first, then `pnpm run test:browser`.
import { defineConfig, devices } from "@playwright/test"

// E2E_PORT: another port, so that two checkouts can run their tests at once.
const baseURL = `http://127.0.0.1:${process.env.E2E_PORT ?? 4173}`

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    // Only the offline test needs it; it would download the whole app in each of the others.
    serviceWorkers: "block",
    contextOptions: { reducedMotion: "reduce" },
    trace: "off",
    // An installed Chromium, where Playwright's own build cannot be downloaded.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "node e2e/server.ts",
    url: baseURL,
  },
})
