import { defineConfig, devices } from "@playwright/test";

/**
 * Smoke tests against a production build of the web app, pointed at the
 * LOCAL Supabase in Docker (never the hosted project). See e2e/local-env.ts.
 */
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  // The specs share one test user and reset its data, so they run one at a time.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `node e2e/serve.mjs ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
