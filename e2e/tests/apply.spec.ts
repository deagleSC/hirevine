import { expect, test } from "@playwright/test";

import { CANDIDATE, draftFromJd, openCandidate, PASSWORD, pdf, publish, resolveFlags, RESUME, signUp } from "./helpers";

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
  await candidate.getByRole("searchbox", { name: "Search jobs" }).fill(company);
  await candidate.getByRole("link", { name: /Senior Backend Engineer/ }).first().click();
  await expect(candidate.getByText(company)).toBeVisible();
  await expect(candidate.getByText("Resume analysis")).toBeVisible();
  await candidate.getByTestId("apply").click();
  await candidate.waitForURL(/\/sign-in\?redirect=/);
  await candidate.getByRole("link", { name: "Create an account" }).click();
  await candidate.getByLabel("Full name").fill("Meera Iyer");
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
  await candidate.getByRole("button", { name: "Send application" }).click();
  await candidate.waitForURL(/\/applications\/[0-9a-f-]{36}$/);
  await expect(candidate.getByRole("heading", { level: 1, name: /Senior Backend Engineer/ })).toBeVisible();
  await expect(candidate.getByText("Under review").first()).toBeVisible();

  // The manager sees the scored resume with evidence, and advances the candidate.
  await manager.goto(`${listingUrl}/candidates`);
  // They say when to expect a decision, and the candidate's page shows it instead of "has not provided a decision date".
  await expect(candidate.getByText(/has not provided a decision date/)).toBeVisible();
  await manager.getByRole("button", { name: "Set date" }).click();
  await manager.getByRole("dialog").getByRole("button", { name: "Share with candidates" }).click();
  await expect(manager.getByText(/^Decision date shared with candidates: /)).toBeVisible();
  await candidate.reload();
  await expect(candidate.getByText(/expects to decide by \d+ \w+/)).toBeVisible();

  const row = manager.getByRole("row", { name: /Meera Iyer/ });
  await expect(row).toBeVisible();
  await expect(row.getByText("Scored")).toBeVisible({ timeout: 90_000 });
  const sheet = await openCandidate(manager, row, /Meera Iyer/);
  await expect(sheet.getByText("AI scored")).toBeVisible();
  await expect(sheet.getByRole("note", { name: "AI recommendation" })).toContainText(/(Advance|Do not advance) this candidate/);
  await expect(manager.getByRole("button", { name: "Advance" })).toBeVisible();
  // The candidate chat opens beside any page of the listing. It names the candidate, says where they stand and
  // shows the evidence behind the score.
  await manager.getByRole("button", { name: "Open Ask about candidates" }).click();
  const chat = manager.getByRole("complementary", { name: "Ask about candidates" });
  await chat.getByRole("button", { name: "Which candidates are awaiting my decision?" }).click();
  const person = chat.getByTestId("candidate-row");
  await expect(person).toContainText("Meera Iyer");
  await expect(person).toContainText("Awaiting your decision");
  await person.getByRole("button", { name: "View resume score details" }).click();
  await expect(person.locator("blockquote").first()).toBeVisible();
  await manager.getByRole("button", { name: "Close Ask about candidates" }).click();
  await expect(sheet.locator("blockquote").first()).toBeVisible();
  await expect(sheet.getByText("Resume as processed by the AI")).toBeVisible();
  const lines = sheet.locator('[id^="resume-line-"]');
  await expect(lines.filter({ hasText: "Ledgerly" })).toHaveCount(1);
  await expect(lines.filter({ hasText: /Meera|Iyer|meera\.iyer|98450/ })).toHaveCount(0);
  await expect(manager.getByText("1 of 1 awaiting your decision")).toBeVisible();
  await manager.goBack();

  // Search narrows the table and stays in the address; the decision names who it's for and offers reasons.
  await manager.getByLabel("Search candidates").fill("nobody here");
  await expect(manager.getByText(/^No candidates match/)).toBeVisible();
  await manager.getByLabel("Search candidates").fill("meera");
  await expect(manager).toHaveURL(/q=meera/);
  await row.getByRole("checkbox").check();
  await manager.getByRole("toolbar").getByRole("button", { name: "Advance" }).click();
  const decide = manager.getByRole("dialog", { name: "Advance Meera Iyer?" });
  await decide.getByRole("group", { name: "Suggested reasons" }).getByRole("button", { name: /^Scored/ }).click();
  await expect(decide.getByLabel(/^Reason/)).toHaveValue(/^Scored \d/);
  await decide.getByRole("button", { name: "Advance", exact: true }).click();
  await expect(manager.getByText("Meera Iyer moved to Take-home")).toBeVisible();
  await expect(row.getByText("Invited")).toBeVisible();

  // Nothing to decide while the next step is the candidate's: no Advance or Stop on their page.
  await openCandidate(manager, row, /Meera Iyer/);
  await expect(manager.getByText("Invited")).toBeVisible();
  await expect(manager.getByRole("button", { name: /^(Advance|Stop)$/ })).toHaveCount(0);

  // The candidate is told about the next step, live, and the tracker moves on.
  await expect(candidate.getByRole("button", { name: /Notifications, \d+ unread/ })).toBeVisible({ timeout: 30_000 });
  await candidate.getByTestId("notification-bell").click();
  await expect(candidate.getByText(/You are invited to/)).toBeVisible();
  await candidate.keyboard.press("Escape");
  await expect(candidate.getByRole("list", { name: "Application steps" }).getByText("Action required")).toBeVisible();
});
