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
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }], ["json", { outputFile: "test-results/results.json" }]] : "list",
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
        env: {
          ANTHROPIC_BASE_URL: "http://127.0.0.1:54399",
          ANTHROPIC_API_KEY: "test-key-not-real",
          // The iMessage adapter talks to the same mock, which records what it would send.
          MESSAGING_API_BASE_URL: "http://127.0.0.1:54399/sendblue",
          MESSAGING_API_KEY_ID: "test-key-id",
          MESSAGING_API_SECRET: "test-secret-not-real",
          MESSAGING_FROM_NUMBER: "+15550000000",
          MESSAGING_WEBHOOK_SECRET: "e2e-webhook-secret",
          // Calendar connect runs against the built-in fake Google adapter.
          CALENDAR_FAKE: "1",
          // Flight search runs against the built-in fake; Duffel stays off.
          FLIGHTS_FAKE: "1",
          SPLITWISE_FAKE: "1",
          WAITLIST_HASH_SALT: "e2e-salt-not-secret-0123456789abcdef0123456789",
          // The e2e admins, one per screen size (e2e/admin.spec.ts creates them).
          ADMIN_USER_IDS: "00000000-0000-4000-8000-00000000ad01,00000000-0000-4000-8000-00000000ad02",
          CONTACT_EMAIL: "contact@example.com",
          // Maps and weather go to the same mock (test-only base URLs, ignored in production).
          GEOAPIFY_API_KEY: "test-geoapify-not-real",
          GEOAPIFY_BASE_URL: "http://127.0.0.1:54399",
          OPEN_METEO_BASE_URL: "http://127.0.0.1:54399",
          CALENDAR_TOKEN_KEY: "AwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwM=",
        },
      },
});
