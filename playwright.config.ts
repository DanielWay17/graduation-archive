import { defineConfig, devices } from "@playwright/test";

const PORT = 5273;
const STATE = ".wrangler/e2e";

/**
 * End-to-end tests: a real browser uploads photos through the site.
 * Run with `bun run test:e2e`. The dev server starts with an empty database
 * in .wrangler/e2e, so tests never touch your local preview data.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    // Every browser on iPhone is WebKit, so this stands in for Safari and Chrome on iPhone.
    { name: "iphone", use: { ...devices["iPhone 15"] } },
    { name: "android", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `rm -rf ${STATE} && wrangler d1 migrations apply DB --local --persist-to ${STATE} && E2E_STATE_DIR=${STATE} react-router dev --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    timeout: 120_000,
    reuseExistingServer: false,
    env: { CI: "1" },
  },
});
