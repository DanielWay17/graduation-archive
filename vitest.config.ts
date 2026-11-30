import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";

// Separate from vite.config.ts so tests don't start the Cloudflare/React Router plugins.
// Run with `bun run test` (Vitest), not `bun test` (Bun's own runner).
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["app/**/*.test.ts"],
          exclude: ["app/**/*.browser.test.ts"],
          environment: "node",
        },
      },
      {
        // Browser code (resizing, HEIC conversion) runs in the three engines people use:
        // Chromium (Chrome, Edge, Android), Firefox, and WebKit (Safari, every iPhone browser).
        extends: true,
        test: {
          name: "browser",
          include: ["app/**/*.browser.test.ts"],
          testTimeout: 30_000,
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }, { browser: "firefox" }, { browser: "webkit" }],
          },
        },
      },
    ],
  },
});
