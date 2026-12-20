import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against a production build, a real worker and a separate database.
// Locally: createdb lead_e2e, `pnpm build`, then `pnpm e2e`. CI runs the same (see .github/workflows/ci.yml).
const PORT = Number(process.env.E2E_PORT ?? 3200);
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://lead:lead@localhost:5432/lead_e2e";
const env = {
  DATABASE_URL,
  APP_URL: `http://localhost:${PORT}`,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "e2e-secret-e2e-secret-e2e-secret-123456",
  ALLOW_SIGNUP: "true",
  REQUIRE_EMAIL_VERIFICATION: "false",
  RESEND_API_KEY: "",
  ENABLE_DEMO_PROVIDER: "true",
  DEMO_PROVIDER_DELAY_MS: "0",
  GOOGLE_PLACES_API_KEY: "",
  GOOGLE_PLACES_SAMPLE: "true",
};

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    trace: "off",
    ...devices["Desktop Chrome"],
  },
  webServer: [
    { command: `pnpm start -p ${PORT}`, url: `http://localhost:${PORT}/api/saglik`, env, reuseExistingServer: false, timeout: 60_000 },
    { command: "pnpm worker", env, reuseExistingServer: false, wait: { stdout: /hazır/ }, timeout: 60_000 },
  ],
});
