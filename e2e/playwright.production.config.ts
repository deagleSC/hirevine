import { randomBytes } from "node:crypto";

import { defineConfig, devices } from "@playwright/test";

// The production journeys (`pnpm test:e2e:production`): the deployed apps, real models, real Inngest. They make
// their own accounts, marked with E2E_RUN_ID, and e2e/production/cleanup.sql removes everything afterwards.
// See docs/engineering/testing.md.
const run = process.env.E2E_RUN_ID;
if (!run || !/^[a-z0-9]{6,20}$/.test(run)) throw new Error("Set E2E_RUN_ID to 6 to 20 lowercase letters and digits");

// Read by tests/helpers.ts, in this process and in the worker.
process.env.E2E_MANAGER_URL ??= "https://hirevine-manager.vercel.app";
process.env.E2E_CANDIDATE_URL ??= "https://hirevine-candidate.vercel.app";
process.env.E2E_ADMIN_URL ??= "https://hirevine-admin-app.vercel.app";
process.env.E2E_MARKETING_URL ??= "https://hirevine.vercel.app";
process.env.E2E_EMAIL_PREFIX = `e2e-${run}-`;
// The accounts are on the public internet for a few minutes, so their password is never the one in the repo.
process.env.E2E_PASSWORD ??= randomBytes(18).toString("base64url");
process.env.E2E_SCORED_MS ??= "240000";

export default defineConfig({
  testDir: "production",
  fullyParallel: false,
  workers: 1,
  // A retry would sign up more accounts and spend more on models: read the failure instead.
  retries: 0,
  timeout: 6 * 60_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  },
});
