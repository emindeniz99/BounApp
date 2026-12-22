// The browser tests (e2e/): the production build in Chromium, with fixture
// data. Run `pnpm run build` first, then `pnpm run test:browser`.
import { defineConfig, devices } from "@playwright/test"

const baseURL = "http://127.0.0.1:4173"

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
    // A page's service worker makes requests page.route cannot answer.
    serviceWorkers: "block",
    contextOptions: { reducedMotion: "reduce" },
    trace: "off",
    // An installed Chromium, where Playwright's own build cannot be downloaded.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort",
    url: baseURL,
  },
})
