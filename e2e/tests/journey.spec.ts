import { mkdirSync, readFileSync } from "node:fs";

import { expect, type Page, test } from "@playwright/test";

import { advanceWhenScored, applyAsNewCandidate, draftFromJd, hold, MANAGER, openCandidate, publish, resolveFlags, signUp } from "./helpers";

// Phase 8 exit check (the demo checklist's "end-to-end journey green: JD to release, across all node types"): one
// manager pastes a JD and publishes the default five-step pipeline; one candidate goes through every stage (resume,
// take-home, online assessment, typed AI interview); a second is stopped at the resume. The manager closes the
// listing, releases the outcomes, the candidate reads the decision, and the analytics pages show the journey. Runs
// against MODEL_PROVIDER=fake (every service's offline rules) with the Inngest dev server.

const SHOTS = process.env.E2E_SCREENSHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

const APPROACH = `# Approach

I built the payments API in Python with FastAPI and kept the ledger in PostgreSQL, one immutable row per entry.

## Testing

Automated tests cover each endpoint, a duplicate payment and a refund larger than the payment.

## Trade-offs

One database, no queue, synchronous refunds; the README explains when each would need to change.
`;

const ANSWER =
  "At Ledgerly I designed the payouts API in FastAPI on PostgreSQL. Every request carries an idempotency key stored " +
  "with a unique index, so a retried payout replays the first response instead of paying twice.";

/** The manager has just advanced the candidate (the board shows "Invited"), so the application page has the link. */
async function openStage(candidate: Page, applicationUrl: string, link: string) {
  await expect(async () => {
    await candidate.goto(applicationUrl);
    await expect(candidate.getByRole("link", { name: link })).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 60_000, intervals: [2_000] });
  await candidate.getByRole("link", { name: link }).click();
}

test("JD to released outcome across every stage, with the analytics to show for it", async ({ browser }) => {
  test.setTimeout(12 * 60_000);
  const company = `Demo Journey ${Date.now()}`;

  // 1. The manager publishes the default pipeline from a pasted JD.
  const manager = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signUp(manager, company);
  await draftFromJd(manager);
  await resolveFlags(manager);
  await publish(manager);
  await expect(manager.getByText("Listing published")).toBeVisible();
  const listingUrl = manager.url();
  const listingId = listingUrl.split("/").pop()!;
  const title = (await manager.getByRole("heading", { level: 1 }).first().textContent())?.trim() ?? "";

  // 2. Two candidates apply. Meera goes all the way; Ravi is stopped at the resume.
  const meera = await applyAsNewCandidate(browser, company, "Meera Iyer");
  const meeraApplication = meera.url();
  const ravi = await applyAsNewCandidate(browser, company, "Ravi Kumar");
  const row = await advanceWhenScored(manager, listingUrl, "Meera Iyer");
  const raviRow = manager.getByRole("row", { name: /Ravi Kumar/ });
  await expect(raviRow.getByText("Scored")).toBeVisible({ timeout: 90_000 });
  await raviRow.getByRole("checkbox").check();
  await manager.getByRole("toolbar").getByRole("button", { name: "Stop" }).click();
  // A reason from the evidence, in one tap.
  await manager.getByRole("group", { name: "Suggested reasons" }).getByRole("button", { name: /^Scored/ }).click();
  await hold(manager.getByRole("dialog").getByRole("button", { name: "Hold to stop" }));
  await expect(manager.getByRole("dialog")).toBeHidden();

  // 3. Take-home: a Markdown document, reviewed.
  await openStage(meera, meeraApplication, "Open assignment");
  await meera.waitForURL(/\/take-home$/);
  await meera.getByRole("tab", { name: "Document" }).click();
  await meera.getByLabel("Document to submit").setInputFiles({ name: "approach.md", mimeType: "text/markdown", buffer: Buffer.from(APPROACH) });
  await meera.getByRole("button", { name: "Submit", exact: true }).click();
  await meera.getByRole("dialog").getByRole("button", { name: "Submit" }).click();
  await expect(meera.getByText("Assignment submitted")).toBeVisible({ timeout: 30_000 });
  await advanceWhenScored(manager, listingUrl, "Meera Iyer");

  // 4. Online assessment: answer one question and submit.
  await openStage(meera, meeraApplication, "Open assessment");
  await meera.waitForURL(/\/assessment$/);
  await meera.getByRole("button", { name: "Start assessment" }).click();
  await expect(meera.getByRole("timer")).toBeVisible();
  await meera.getByRole("radio").first().check();
  await expect(meera.getByText("All answers saved").first()).toBeVisible();
  await meera.getByRole("button", { name: "Submit assessment" }).click();
  await meera.getByRole("dialog").getByRole("button", { name: "Submit", exact: true }).click();
  await expect(meera.getByText("Assessment submitted")).toBeVisible();
  await advanceWhenScored(manager, listingUrl, "Meera Iyer");

  // 5. AI interview, typed (no LiveKit project here), ended early.
  await openStage(meera, meeraApplication, "Open interview");
  await meera.waitForURL(/\/interview$/);
  await expect(meera.getByText("How it works", { exact: true })).toBeVisible({ timeout: 30_000 });
  await meera.getByRole("button", { name: "Enter full screen" }).click();
  await meera.getByRole("checkbox", { name: /interviewer is an AI/ }).check();
  await meera.getByRole("button", { name: "Start interview" }).click();
  await meera.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await expect(meera.getByLabel("Your answer")).toBeVisible();
  await meera.getByLabel("Your answer").fill(ANSWER);
  await meera.getByRole("button", { name: "Send answer" }).click();
  await expect(meera.getByRole("list", { name: "Interview so far" }).getByText(ANSWER)).toBeVisible();
  await meera.getByRole("button", { name: "End interview" }).click();
  await hold(meera.getByRole("dialog").getByRole("button", { name: "Hold to end and submit" }));
  await expect(meera.getByText("Interview submitted")).toBeVisible();
  // The home page says who is waiting, and leads to them.
  await expect(async () => {
    await manager.goto(MANAGER);
    await expect(manager.getByText("1 candidate awaiting your decision")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 90_000 });
  await manager.getByRole("link", { name: "Review" }).click();
  await expect(row.getByText("Awaiting your decision")).toBeVisible();
  const sheet = await openCandidate(manager, row, /Meera Iyer/);
  await expect(sheet.locator("[data-slot=card]", { hasText: "AI interview" }).getByText("AI scored")).toBeVisible();

  // 6. Close now, review and release.
  await manager.goto(`${listingUrl}/outcome`);
  await manager.getByRole("button", { name: "Close listing" }).click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("End now").check();
  await dialog.getByRole("button", { name: "Close listing" }).click();
  await expect(manager.getByText("Ready to release")).toBeVisible({ timeout: 90_000 });
  await manager.getByRole("row", { name: /Meera Iyer/ }).getByRole("link", { name: /Meera Iyer/ }).click();
  await manager.getByRole("group", { name: "Decision" }).getByRole("button", { name: "Shortlist" }).click();
  await expect(manager.getByLabel(/Message to Meera/)).toHaveValue(/shortlisted/, { timeout: 60_000 });
  await manager.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Outcome" }).click();
  await expect(manager.getByText("Ready to release")).toBeVisible({ timeout: 60_000 });
  await manager.getByRole("button", { name: "Release outcomes" }).click();
  await manager.getByRole("dialog").getByLabel("Enter the listing title to confirm").fill(title);
  await manager.getByRole("dialog").getByRole("button", { name: /Release to 2/ }).click();
  await expect(manager.getByText(/^Released /)).toBeVisible();

  // 7. Candidates read their decision: no score, no rank.
  await expect(async () => {
    await meera.goto(meeraApplication);
    await expect(meera.getByText("You have been shortlisted", { exact: true })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await ravi.reload();
  await expect(ravi.getByText("Your application was not successful")).toBeVisible({ timeout: 30_000 });
  await expect(meera.getByText(/percentile|ranked|\b\d+ of \d+\b|score/i)).toHaveCount(0);

  // 8. The listing's analytics: the funnel through every stage, agreement, frozen outcomes.
  await expect(async () => {
    await manager.goto(`${MANAGER}/listings/${listingId}/analytics`);
    const funnel = manager.getByRole("table", { name: "Pipeline funnel" });
    await expect(funnel.getByRole("row", { name: /Completed AI interview 1/ })).toBeAttached({ timeout: 3_000 });
    await expect(funnel.getByRole("row", { name: /Shortlisted 1/ })).toBeAttached({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
  const funnel = manager.getByRole("table", { name: "Pipeline funnel" });
  await expect(funnel.getByRole("row", { name: /^Applied 2/ })).toBeAttached();
  await expect(funnel.getByRole("row", { name: /Completed take-home 1/ })).toBeAttached();
  await expect(funnel.getByRole("row", { name: /Completed online assessment 1/ })).toBeAttached();
  await expect(manager.getByTestId("agreement-breakdown")).toHaveText(/\d of 4 decisions matched/);
  await expect(manager.getByText("Released", { exact: false }).first()).toBeVisible();
  await expect(manager.getByRole("heading", { name: "Score distributions" })).toBeVisible();
  await shot(manager, "02-listing-analytics");

  // 9. The overview lists the listing with its shortlist.
  await manager.getByRole("link", { name: "Analytics", exact: true }).first().click();
  await manager.waitForURL(/\/analytics$/);
  const listingRow = manager.getByRole("row", { name: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) });
  await expect(listingRow).toContainText("AI interview (1)");
  await shot(manager, "01-analytics-overview");

  // 10. Two saved reports: the summary has the shortlist, and the AI decision record's log has every decision.
  await manager.getByRole("link", { name: "Reports", exact: true }).click();
  await expect(manager.getByText("No saved reports")).toBeVisible();
  await manager.getByRole("button", { name: "Generate report" }).click();
  await manager.waitForURL(/\/reports\/[0-9a-f-]{36}$/);
  await expect(manager.getByRole("row", { name: /Outcomes released/ })).toContainText(title);
  const figure = (name: string) => manager.locator("dl > div").filter({ has: manager.getByText(name, { exact: true }) });
  await expect(figure("Candidates shortlisted")).toContainText("1");
  await shot(manager, "04-report-summary");

  await manager.getByRole("link", { name: "Reports", exact: true }).first().click();
  await manager.getByRole("radio", { name: "AI decision record" }).click();
  await manager.getByRole("button", { name: "Generate report" }).click();
  await expect(manager.getByRole("heading", { level: 1, name: "AI decision record" })).toBeVisible();
  const decided = Number(await figure("Stage decisions").locator("dd").first().textContent());
  expect(decided).toBeGreaterThanOrEqual(4);
  const [log] = await Promise.all([manager.waitForEvent("download"), manager.getByRole("button", { name: "Download log" }).click()]);
  const lines = readFileSync(await log.path(), "utf8").trim().split("\r\n");
  expect(lines).toHaveLength(decided + 1);
  expect(lines.join()).not.toContain("Meera");
  await shot(manager, "05-report-ai-decisions");

  await manager.getByRole("button", { name: "Delete" }).click();
  await hold(manager.getByRole("dialog").getByRole("button", { name: "Hold to delete report" }));
  await manager.waitForURL(/\/reports$/);
  await expect(manager.getByRole("link", { name: "Hiring summary" })).toBeVisible();
  await expect(manager.getByRole("link", { name: "AI decision record" })).toHaveCount(0);
});
