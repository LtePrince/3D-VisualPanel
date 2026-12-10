import { defineConfig } from "@playwright/test";
const baseURL = process.env.PDSE_TEST_URL || "http://127.0.0.1:3010";
export default defineConfig({
  testDir: "./tests",
  timeout: 30000,
  workers: 1,
  use: {
    baseURL,
    headless: true,
    viewport: { width: 1440, height: 1000 },
    launchOptions: process.env.PDSE_BROWSER_PATH
      ? { executablePath: process.env.PDSE_BROWSER_PATH }
      : {},
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port ${new URL(baseURL).port || "3010"}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 90000,
  },
});
