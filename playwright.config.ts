import { defineConfig, devices } from "@playwright/test";
import { baseURL } from "./e2e/config";

export default defineConfig({
  testDir: "./e2e",
  // The two authenticated scenarios share the unmodified 10 POSTs/minute limit.
  workers: 1,
  retries: 0,
  // The full walkthrough takes about 13 seconds locally; allow for slower CI runners.
  timeout: 60_000,
  reporter: process.env.CI ? [["list"], ["./e2e/ci-reporter.ts"]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    serviceWorkers: "block",
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  webServer: {
    command: "exec node --import tsx e2e/preview.ts",
    url: `${baseURL}/api/health`,
    env: { REGISTRATION_OPEN: "true", REGISTRATION_CODE: "" },
    reuseExistingServer: false,
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
});
