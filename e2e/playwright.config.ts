import { defineConfig, devices } from "@playwright/test";

// Journeys across the three role apps. The backend must be running (`pnpm backend:up`, or
// `pnpm infra:up` + `pnpm dev:services`); the apps and the public site are started here (5173 to 5175, and 3002).
const app = (name: string, port: number, env: Record<string, string> = {}) => ({
  env,
  command: `pnpm --filter @hirevine/${name} dev`,
  url: `http://localhost:${port}`,
  reuseExistingServer: true,
  timeout: 60_000,
  cwd: "..",
});

// CI runs each group on a machine of its own (E2E_GROUP); without one, everything runs. The groups take about as long
// as each other. A spec that isn't named here is in "rest", so a new one always runs.
const GROUPS: Record<string, string[]> = {
  pages: ["accessibility", "marketing-home", "motion", "theme"],
  stages: ["assessment", "builder", "interview"],
  tools: ["apply", "metadata", "observability", "site-analytics", "takehome"],
};
const files = (names: string[]) => names.map((n) => `**/${n}.spec.ts`);
const group = process.env.E2E_GROUP;
if (group && group !== "rest" && !GROUPS[group]) throw new Error(`E2E_GROUP is "${group}", not one of ${Object.keys(GROUPS).join(", ")}, rest`);

export default defineConfig({
  testDir: "tests",
  ...(group === "rest" ? { testIgnore: files(Object.values(GROUPS).flat()) } : group ? { testMatch: files(GROUPS[group]!) } : {}),
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./global-setup.ts",
  use: {
    // A name that changed fails in half a minute, not when the whole journey runs out of time.
    actionTimeout: 30_000,
    ...devices["Desktop Chrome"],
    trace: "off",
    screenshot: "only-on-failure",
    // A fake microphone (a beeping tone) for the interview's device check; permission is still granted per test.
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  },
  webServer: [app("manager", 5173), app("candidate", 5174), app("admin", 5175), app("marketing", 3002, { NEXT_PUBLIC_POSTHOG_KEY: "phc_test" })],
});
