import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:4174";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  workers: 2,
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    contextOptions: { reducedMotion: "reduce" },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4174 --strictPort --bypass-lock",
    url: baseURL,
    reuseExistingServer: false,
  },
});
