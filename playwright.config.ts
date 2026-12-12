import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 75000,
  expect: { timeout: 12000 },
  use: {
    baseURL: "http://127.0.0.1:18788",
    channel: existsSync("/usr/bin/google-chrome") ? "chrome" : undefined,
    locale: "ja-JP",
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: "node scripts/preview.mjs --test",
    url: "http://127.0.0.1:18788",
    timeout: 90000,
    reuseExistingServer: false,
  },
});
