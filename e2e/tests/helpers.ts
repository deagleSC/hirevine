import { expect, type Page } from "@playwright/test";

// Shared steps for the journeys. A manager signs up, drafts a listing from a JD with the builder (offline
// mode in CI) and publishes it.
export const MANAGER = "http://localhost:5173";
export const PASSWORD = "correct horse battery";
export const JD = `Senior Backend Engineer, Payments

We're hiring a Senior Backend Engineer in Bengaluru to build payments infrastructure for a fintech startup. You will design REST APIs in Python (FastAPI), own PostgreSQL schema design and performance, run services on AWS, and mentor two engineers.

Requirements:
- 5+ years building backend services in Python
- Strong PostgreSQL and data modelling
- Experience running services on AWS
- Native English speaker
Nice to have: Kafka, payments or ledger experience.`;

export async function signUp(page: Page, company = "Builder Journey") {
  await page.goto(`${MANAGER}/sign-up`);
  await page.getByLabel("Your name").fill("Asha Rao");
  await page.getByLabel("Company or team").fill(company);
  await page.getByLabel("Email").fill(`builder-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("No listings yet")).toBeVisible();
}

export async function draftFromJd(page: Page) {
  await page.goto(`${MANAGER}/listings/new`);
  await page.getByLabel("Message the assistant").fill(JD);
  await page.getByLabel("Message the assistant").press("Enter");
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  for (const stage of ["Resume analysis", "Take-home assignment", "Online assessment", "AI interview", "Outcome"]) {
    await expect(page.getByRole("button", { name: stage, exact: true })).toBeVisible();
  }
}

export async function resolveFlags(page: Page) {
  await page.getByRole("tab", { name: /Details/ }).click();
  const flags = page.getByTestId("policy-flag");
  await expect(flags.first()).toBeVisible();
  while (await flags.count()) {
    await flags.first().getByRole("button", { name: "Keep with a reason" }).click();
    await page.getByLabel("Why the role needs it").fill("Client calls are in English with UK customers.");
    await page.getByRole("button", { name: "Keep it" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  }
}

export async function publish(page: Page) {
  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
}
