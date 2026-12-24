import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

const MANAGER = "http://localhost:5173";
const CANDIDATE = "http://localhost:5174";
const ADMIN = "http://localhost:5175";
const PASSWORD = "correct horse battery";
const unique = (role: string) => `${role}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

async function signUp(page: Page, base: string, email: string, name: string, workspace?: string) {
  await page.goto(`${base}/sign-up`);
  await page.getByLabel("Your name").fill(name);
  if (workspace) await page.getByLabel("Company or team").fill(workspace);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

test("a manager signs up, lands on the hiring app, stays signed in and sends a test event", async ({ page }) => {
  await page.goto(MANAGER);
  await expect(page).toHaveURL(`${MANAGER}/sign-in`);

  await signUp(page, MANAGER, unique("manager"), "Asha Rao", "Acme Hiring");
  await expect(page.getByRole("heading", { name: "Welcome, Asha Rao" })).toBeVisible();
  await expect(page.getByTestId("workspace-name")).toHaveText("Acme Hiring");

  // The access token is in memory only: a reload restores the session from the refresh cookie.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome, Asha Rao" })).toBeVisible();

  // Outbox → Inngest → consumer, applied exactly once (the developer check page).
  await page.goto(`${MANAGER}/platform`);
  await page.getByRole("button", { name: "Send a test event" }).click();
  await expect(page.getByText("Delivered")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("deliveries")).toHaveText("1");

  await page.getByRole("button", { name: /Asha Rao/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${MANAGER}/sign-in`);
  await page.reload();
  await expect(page).toHaveURL(`${MANAGER}/sign-in`);
});

test("a manager returns to the page they asked for, and several tabs keep one session", async ({ page, context }) => {
  const email = unique("manager");
  await signUp(page, MANAGER, email, "Asha Rao", "Acme Hiring");
  await expect(page.getByRole("heading", { name: "Welcome, Asha Rao" })).toBeVisible();

  // Tabs restored together each refresh the session with the same cookie: none may be signed out.
  const tabs = await Promise.all(Array.from({ length: 4 }, () => context.newPage()));
  await Promise.all(tabs.map((t) => t.goto(`${MANAGER}/plan`)));
  for (const t of tabs) await expect(t.getByRole("heading", { level: 1, name: "Plan" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome, Asha Rao" })).toBeVisible();
  await Promise.all(tabs.map((t) => t.close()));

  // A link opened while signed out comes back after sign-in, with its query.
  await context.clearCookies();
  await page.goto(`${MANAGER}/analytics?from=email`);
  await expect(page).toHaveURL(/\/sign-in\?redirect=/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${MANAGER}/analytics?from=email`);
});

test("a candidate signs up and lands on the candidate app", async ({ page }) => {
  await signUp(page, CANDIDATE, unique("candidate"), "Vikram Iyer");
  await expect(page.getByRole("heading", { level: 1, name: "My applications" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Vikram Iyer/ })).toBeVisible();
  await expect(page.getByText("No applications yet")).toBeVisible();
});

test("an admin signs in and lands on the admin app; admins cannot sign up", async ({ page }) => {
  const admin = JSON.parse(readFileSync(new URL("../.admin.json", import.meta.url), "utf8"));
  await page.goto(`${ADMIN}/sign-in`);
  await expect(page.getByRole("link", { name: /create an account/i })).toHaveCount(0);
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Admin overview" })).toBeVisible();
});

test("signing in to another role's app sends you to your own app", async ({ page }) => {
  const email = unique("candidate");
  await signUp(page, CANDIDATE, email, "Neha Kapoor");
  await expect(page.getByRole("button", { name: /Neha Kapoor/ })).toBeVisible();
  // The manager app on the same site sees the candidate's session.
  await page.goto(MANAGER);
  await expect(page.getByRole("heading", { name: "This app is for hiring managers" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Open the candidate app/ })).toHaveAttribute("href", CANDIDATE);
});

test("a wrong password shows the error from the identity service", async ({ page }) => {
  const email = unique("manager");
  await signUp(page, MANAGER, email, "Ravi Menon");
  await expect(page.getByRole("heading", { name: "Welcome, Ravi Menon" })).toBeVisible();
  await page.context().clearCookies();
  await page.goto(`${MANAGER}/sign-in`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("The email or password is not right")).toBeVisible();
});
