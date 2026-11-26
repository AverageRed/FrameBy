import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:3317";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    trace: "retain-on-failure",
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: baseURL + "/api/health",
    timeout: 60_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    env: {
      HOSTNAME: "localhost",
      PORT: "3317",
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: "frameby-e2e-local-only-secret-do-not-reuse",
      FRAMEBY_WORKSPACE_LOCK: "1",
      FRAMEBY_DISABLE_AUTH_RATE_LIMIT: "1",
      DISABLE_SIGNUP: "0",
      FRAMEBY_MOCK_PROVIDER: "1",
      AI_BASE_URL: "http://127.0.0.1:11434/v1",
      AI_TEXT_MODEL: "fixture-vision",
    },
  },
});
