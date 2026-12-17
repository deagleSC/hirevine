import { expect, test, type Page } from "@playwright/test";

// Phase 1 exit check: paste a JD and publish a five-step pipeline in under 5 minutes, with a chat edit,
// a form edit and the policy check on the way. Runs against MODEL_PROVIDER=fake (the builder's offline
// mode) in CI; with a real model it measures the same journey.
const MANAGER = "http://localhost:5173";
const PASSWORD = "correct horse battery";
const JD = `Senior Backend Engineer, Payments

We're hiring a Senior Backend Engineer in Bengaluru to build payments infrastructure for a fintech startup. You will design REST APIs in Python (FastAPI), own PostgreSQL schema design and performance, run services on AWS, and mentor two engineers.

Requirements:
- 5+ years building backend services in Python
- Strong PostgreSQL and data modelling
- Experience running services on AWS
- Native English speaker
Nice to have: Kafka, payments or ledger experience.`;

async function signUp(page: Page) {
  await page.goto(`${MANAGER}/sign-up`);
  await page.getByLabel("Your name").fill("Asha Rao");
  await page.getByLabel("Company or team").fill("Builder Journey");
  await page.getByLabel("Email").fill(`builder-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("No listings yet")).toBeVisible();
}

async function draftFromJd(page: Page) {
  await page.goto(`${MANAGER}/listings/new`);
  await page.getByLabel("Message the assistant").fill(JD);
  await page.getByLabel("Message the assistant").press("Enter");
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  for (const stage of ["Resume analysis", "Take-home assignment", "Online assessment", "AI interview", "Outcome"]) {
    await expect(page.getByRole("button", { name: stage, exact: true })).toBeVisible();
  }
}

async function resolveFlags(page: Page) {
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

async function publish(page: Page) {
  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
}

test("a manager pastes a JD and publishes a five-step pipeline in under 5 minutes", async ({ page }) => {
  test.setTimeout(6 * 60_000);
  await signUp(page);
  const started = Date.now();
  await draftFromJd(page);

  // A chat edit, shown as a suggestion and applied on approval.
  await page.getByLabel("Message the assistant").fill("Make the online assessment 45 minutes");
  await page.getByLabel("Message the assistant").press("Enter");
  const proposal = page.getByTestId("proposal").last();
  await expect(proposal).toContainText("45");
  await expect(page.getByText("Changed")).toBeVisible();
  await proposal.getByRole("button", { name: "Apply" }).click();
  await expect(proposal.getByText("Applied")).toBeVisible();
  await expect(page.getByTestId("rf__node-online_assessment").getByText("45 min", { exact: true })).toBeVisible();

  // A form edit on the canvas.
  await page.getByRole("button", { name: "Online assessment", exact: true }).click();
  await page.getByLabel("Questions").fill("25");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.getByText(/Saved as version \d+/)).toBeVisible();

  await resolveFlags(page);
  await publish(page);
  await expect(page.getByText("Listing published")).toBeVisible();
  expect(Date.now() - started).toBeLessThan(5 * 60_000);
});

test("the free plan publishes 2 listings and keeps the third as a draft", async ({ page }) => {
  test.setTimeout(6 * 60_000);
  await signUp(page);
  for (let i = 0; i < 3; i++) {
    await draftFromJd(page);
    await resolveFlags(page);
    await publish(page);
    if (i < 2) {
      await expect(page.getByText("Listing published")).toBeVisible();
    } else {
      await expect(page.getByText("The free plan allows 2 listings")).toBeVisible();
      await expect(page.getByRole("link", { name: "Contact us" })).toBeVisible();
    }
  }
  await page.goto(MANAGER);
  await expect(page.getByText("Draft")).toHaveCount(1);
  await expect(page.getByText("Published")).toHaveCount(2);
});
