import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

// Tests read the same .env.local the app uses (CRON_SECRET, Supabase keys).
loadEnvConfig(process.cwd());

const port = Number(process.env.PORT ?? 3000);
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "off" },
  // A local stand-in for the Anthropic API (see e2e/mock-anthropic.ts).
  globalSetup: "./e2e/mock-anthropic.ts",
  // Mobile first: the main project runs at phone size.
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: process.env.CI
          ? `npm run start -- -p ${port}`
          : `npm run dev -- -p ${port}`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: { ANTHROPIC_BASE_URL: "http://127.0.0.1:54399", ANTHROPIC_API_KEY: "test-key-not-real" },
      },
});
