import { expect, test, type Page } from "@playwright/test";

import { adminAccount } from "./helpers";

// Observability in the admin app. The vendors aren't asked for real here (nothing depends on their answer);
// services/admin/tests covers what we make of one.
const ADMIN = "http://localhost:5175";

async function signIn(page: Page) {
  const { email, password } = adminAccount();
  await page.goto(`${ADMIN}/sign-in`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Admin overview", level: 1 })).toBeVisible();
}

test("every integration shows, and a metric entered at 80% of its limit raises an alert everywhere", async ({ page }) => {
  await signIn(page);
  const menu = page.getByRole("navigation", { name: "Main" });
  await menu.getByRole("link", { name: "Observability" }).click();
  const tabs = page.getByRole("navigation", { name: "Observability" });
  await tabs.getByRole("link", { name: "Integrations" }).click();
  for (const vendor of ["Vercel", "Supabase", "Inngest", "GitHub Actions", "OpenRouter", "LiveKit", "Langfuse", "Sentry", "PostHog"]) {
    await expect(page.getByRole("main").getByRole("link", { name: new RegExp(`^${vendor}`) })).toBeVisible();
  }

  const enter = async (value: string) => {
    await page.getByRole("button", { name: "Set Vercel: Active CPU this month" }).click();
    await page.getByRole("dialog").getByLabel("Used (hours)").fill(value);
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByLabel("Used (hours)")).toHaveCount(0);
    // The integration's own panel is still open.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await page.getByRole("main").getByRole("link", { name: /^Vercel/ }).click();
  await enter("3.2");
  await expect(menu).toContainText("requiring action");
  await tabs.getByRole("link", { name: "Summary" }).click();
  const alert = page.getByRole("region", { name: /Action required/ }).getByRole("listitem").filter({ hasText: "Active CPU this month is over 80% of its limit" });
  await alert.getByRole("link", { name: "View integration for Vercel" }).click();
  // The link opens the integration it is about.
  await expect(page.getByRole("dialog", { name: /^Vercel/ }).getByRole("link", { name: /^Open dashboard/ })).toBeInViewport();
  await enter("");
  await tabs.getByRole("link", { name: "Summary" }).click();
  await expect(alert).toHaveCount(0);
});

test("the old addresses lead to Observability, and the engineering pages are gone", async ({ page }) => {
  await signIn(page);
  await page.goto(`${ADMIN}/jobs`);
  await expect(page).toHaveURL(`${ADMIN}/observability/services`);
  await expect(page.getByRole("row", { name: /^identity/i })).toContainText("Operational");
  await expect(page.getByRole("heading", { name: "Failed jobs" })).toBeVisible();
  await page.goto(`${ADMIN}/engineering/observability`);
  await expect(page).toHaveURL(`${ADMIN}/observability`);
  await page.goto(`${ADMIN}/engineering/roadmap`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Main" });
  await page.goto(ADMIN);
  await expect(menu.getByRole("link", { name: "Observability" })).toBeVisible();
  for (const gone of ["Roadmap", "Docs", "Jobs"]) await expect(menu.getByRole("link", { name: gone })).toHaveCount(0);
});
