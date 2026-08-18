import {defineConfig} from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: {timeout: 12_000},
  reporter: "line",
  use: {
    baseURL: "http://127.0.0.1:3100",
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure"
  },
  webServer: {
    command: "npm run demo",
    url: "http://127.0.0.1:3100/readyz",
    env: {PORT: "3100"},
    reuseExistingServer: false,
    timeout: 30_000
  }
});
