import { expect, test } from "@playwright/test";

import { CANDIDATE, draftFromJd, PASSWORD, pdf, publish, resolveFlags, RESUME, signUp } from "./helpers";

// Phase 2 exit check: a candidate finds a published job, applies with a resume, the resume is analysed,
// the manager sees the score with quoted evidence and advances them, and the candidate is notified of
// the next step. Runs against MODEL_PROVIDER=fake in CI (screening's offline rules).
test("a candidate applies, the resume is scored, and the manager advances them", async ({ browser }) => {
  test.setTimeout(6 * 60_000);
  const company = `Apply Journey ${Date.now()}`;

  // The manager publishes a listing.
  const manager = await browser.newPage();
  await signUp(manager, company);
  await draftFromJd(manager);
  await resolveFlags(manager);
  await publish(manager);
  await expect(manager.getByText("Listing published")).toBeVisible();
  const listingUrl = manager.url();

  // A candidate finds it on the public board without signing in, then signs up from the Apply button.
  const candidate = await (await browser.newContext()).newPage();
  await candidate.goto(`${CANDIDATE}/jobs`);
  await candidate.getByRole("searchbox").fill(company);
  await candidate.getByRole("link", { name: /Senior Backend Engineer/ }).first().click();
  await expect(candidate.getByText(company)).toBeVisible();
  await expect(candidate.getByText("Resume analysis")).toBeVisible();
  await candidate.getByTestId("apply").click();
  await candidate.waitForURL(/\/sign-in\?redirect=/);
  await candidate.getByRole("link", { name: "Create an account" }).click();
  await candidate.getByLabel("Your name").fill("Meera Iyer");
  await candidate.getByLabel("Email").fill(`candidate-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`);
  await candidate.getByLabel("Password").fill(PASSWORD);
  await candidate.getByRole("button", { name: "Create account" }).click();
  await candidate.waitForURL(/\/jobs\/[0-9a-f-]{36}\/apply$/);

  // Apply: resume, India fields, consent.
  await candidate.getByTestId("resume-input").setInputFiles({ name: "meera-iyer.pdf", mimeType: "application/pdf", buffer: pdf(RESUME) });
  await expect(candidate.getByTestId("resume-ready")).toBeVisible({ timeout: 30_000 });
  await candidate.getByLabel("Current CTC").fill("28");
  await candidate.getByLabel("Expected CTC").fill("38");
  await candidate.getByLabel("Notice period").click();
  await candidate.getByRole("option", { name: "60 days" }).click();
  await candidate.getByLabel("Current city").fill("Bengaluru");
  await candidate.getByLabel("Yes").check();
  await candidate.getByTestId("consent").click();
  await candidate.getByRole("button", { name: "Submit application" }).click();
  await candidate.waitForURL(/\/applications\/[0-9a-f-]{36}$/);
  await expect(candidate.getByRole("heading", { level: 2, name: /Senior Backend Engineer/ })).toBeVisible();
  await expect(candidate.getByText("Under review").first()).toBeVisible();

  // The manager sees the scored resume with evidence, and advances the candidate.
  await manager.goto(`${listingUrl}/candidates`);
  const row = manager.getByRole("row", { name: /Meera Iyer/ });
  await expect(row).toBeVisible();
  await expect(row.getByText("Scored")).toBeVisible({ timeout: 90_000 });
  await row.getByRole("button", { name: /Meera Iyer/ }).click();
  const sheet = manager.getByRole("dialog");
  await expect(sheet.getByText("AI scored")).toBeVisible();
  await expect(sheet.locator("blockquote").first()).toBeVisible();
  await expect(sheet.getByText("Resume as the AI saw it")).toBeVisible();
  const lines = sheet.locator('[id^="resume-line-"]');
  await expect(lines.filter({ hasText: "Ledgerly" })).toHaveCount(1);
  await expect(lines.filter({ hasText: /Meera|Iyer|meera\.iyer|98450/ })).toHaveCount(0);
  await manager.keyboard.press("Escape");
  await row.getByRole("checkbox").check();
  await manager.getByRole("toolbar").getByRole("button", { name: "Advance" }).click();
  await manager.getByRole("dialog").getByRole("button", { name: "Advance" }).click();
  await expect(row.getByText("Invited")).toBeVisible();

  // The candidate is told about the next step, live, and the tracker moves on.
  await expect(candidate.getByRole("button", { name: /Notifications, \d+ unread/ })).toBeVisible({ timeout: 30_000 });
  await candidate.getByTestId("notification-bell").click();
  await expect(candidate.getByText(/You're invited to/)).toBeVisible();
  await candidate.keyboard.press("Escape");
  await expect(candidate.getByRole("list", { name: "Application steps" }).getByText("Your turn")).toBeVisible();
});
