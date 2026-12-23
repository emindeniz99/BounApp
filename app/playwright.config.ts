// The browser tests (e2e/): the production build with fixture data. Run `pnpm run build` first, then
// `pnpm run test:browser` for Chromium, or `pnpm run test:browsers` for an iPhone's WebKit and Firefox,
// after `pnpm exec playwright install --with-deps webkit firefox`.
import { defineConfig, devices } from "@playwright/test"

// E2E_PORT: another port, so that two checkouts can run their tests at once.
const baseURL = `http://127.0.0.1:${process.env.E2E_PORT ?? 4173}`

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL,
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    // Only the offline test needs it; it would download the whole app in each of the others.
    serviceWorkers: "block",
    contextOptions: { reducedMotion: "reduce" },
    trace: "off",
  },
  projects: [
    // CHROMIUM_PATH: an installed Chromium, where Playwright's own build cannot be downloaded.
    { name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { executablePath: process.env.CHROMIUM_PATH } } },
    // WebKit has no setting for the text size, which text-size.spec.ts needs. Without a graphics card it draws the
    // page for each view transition (ui/Shell.tsx) in up to 4 s, less with one pixel to a point, not an iPhone's three.
    { name: "iphone", use: { ...devices["iPhone 15"], deviceScaleFactor: 1 }, testIgnore: "text-size.spec.ts", expect: { timeout: 15_000 } },
    { name: "firefox", use: devices["Desktop Firefox"] },
  ],
  webServer: {
    command: "node e2e/server.ts",
    url: baseURL,
  },
})
