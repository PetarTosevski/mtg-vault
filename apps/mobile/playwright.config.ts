import { defineConfig, devices } from "@playwright/test";

// Rule Q7: e2e on the exported web build (not the dev server), at phone and desktop widths.
const PORT = 8100;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // Each test signs in through the real code screen (some sign in three browsers). Generous
  // limits and few workers keep a busy machine from failing tests; E2E_WORKERS sets another number.
  workers: Number(process.env.E2E_WORKERS ?? 3),
  timeout: 120_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    {
      name: "phone",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      // The local Convex backend in test mode (`pnpm backend:setup` prepares it).
      command: "pnpm --filter @mtg/backend dev",
      url: "http://127.0.0.1:3210/version",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // `pnpm e2e` exports the build first; this only serves it.
      command: `node ../../scripts/serve-web.mjs dist ${PORT}`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
