import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";
const authURL = "http://127.0.0.1:3101";

export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node tests/e2e/fixtures/supabase-auth.mjs",
      url: `${authURL}/health`,
    },
    {
      command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100",
      url: baseURL,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: authURL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_playwright_fixture",
        AUTH_APP_ORIGIN: baseURL,
      },
    },
  ],
});
