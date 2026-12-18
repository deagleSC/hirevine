import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { expect, type Page, test } from "@playwright/test";

import { advanceWhenScored, applyAsNewCandidate, draftFromJd, publish, resolveFlags, signUp } from "./helpers";

// Phase 4 exit check: a manager publishes a listing with an online assessment, the question pool is written,
// an advanced candidate takes the timed assessment, reconnects and picks up where they were, and either hands
// it in or runs out of time (the saved answers are handed in for them). The manager sees the graded report.
// Runs against MODEL_PROVIDER=fake in CI (the assessment service's offline rules).

/** The time-out case moves the server deadline in the database, since nobody waits out a real timer. */
function sql(query: string) {
  const env = readFileSync(new URL("../../.env", import.meta.url), "utf8");
  const url = env.match(/^MIGRATE_DATABASE_URL=(.+)$/m)?.[1];
  if (!url) throw new Error("MIGRATE_DATABASE_URL is missing from .env (run pnpm setup:env)");
  return execFileSync("psql", [url, "-tAc", query], { encoding: "utf8" }).trim();
}

/** A listing without the take-home (Phase 5), so the assessment comes right after resume analysis. */
async function publishWithAssessment(manager: Page, company: string) {
  await signUp(manager, company);
  await draftFromJd(manager);
  await manager.getByLabel("Message the assistant").fill("Drop the take-home assignment");
  await manager.getByLabel("Message the assistant").press("Enter");
  const proposal = manager.getByTestId("proposal").last();
  await proposal.getByRole("button", { name: "Apply" }).click();
  await expect(proposal.getByText("Applied")).toBeVisible();
  await expect(manager.getByRole("button", { name: "Take-home assignment", exact: true })).toBeHidden();
  await resolveFlags(manager);
  await publish(manager);
  await expect(manager.getByText("Listing published")).toBeVisible();
  await manager.getByRole("dialog").getByRole("button", { name: "Close" }).first().click();
  const listingUrl = manager.url();

  // The pool is written once the listing is published, and the manager can read it with the keys.
  await manager.getByRole("tab", { name: "Question pool" }).click();
  await expect(manager.getByRole("list", { name: "Question pool" })).toBeVisible({ timeout: 60_000 });
  await expect(manager.getByLabel("Answer key").first()).toBeVisible();
  return listingUrl;
}

async function openAssessment(candidate: Page) {
  await expect(candidate.getByRole("button", { name: /Notifications, \d+ unread/ })).toBeVisible({ timeout: 30_000 });
  await candidate.getByRole("link", { name: "Open the assessment" }).click();
  await candidate.waitForURL(/\/assessment$/);
  await expect(candidate.getByRole("heading", { name: "Online assessment" })).toBeVisible();
  await candidate.getByRole("button", { name: "Start assessment" }).click();
  await expect(candidate.getByRole("timer")).toBeVisible();
}

const OPEN_ANSWER = "I would add automated tests that run on every change and read the error first.";

async function answerSome(candidate: Page) {
  // The first question is multiple choice; the last is an open answer.
  await candidate.getByRole("radio").first().check();
  await expect(candidate.getByText("All answers saved").first()).toBeVisible();
  const grid = candidate.getByRole("navigation", { name: "Questions" }).last();
  await grid.getByRole("button").last().click();
  await candidate.getByLabel("Your answer").fill(OPEN_ANSWER);
  await expect(candidate.getByText("All answers saved").first()).toBeVisible({ timeout: 10_000 });
}

test("a candidate takes the timed assessment, reconnects, submits, and the manager sees the graded report", async ({ browser }) => {
  test.setTimeout(6 * 60_000);
  const company = `Assessment Journey ${Date.now()}`;
  const manager = await browser.newPage();
  const listingUrl = await publishWithAssessment(manager, company);

  const candidate = await applyAsNewCandidate(browser, company);
  const row = await advanceWhenScored(manager, listingUrl);
  await openAssessment(candidate);
  await answerSome(candidate);

  // A reload is a reconnect: same attempt, same answers, and the clock kept running.
  const before = await candidate.getByRole("timer").textContent();
  await candidate.reload();
  await expect(candidate.getByRole("timer")).toBeVisible();
  await expect(candidate.getByRole("radio").first()).toBeChecked();
  const grid = candidate.getByRole("navigation", { name: "Questions" }).last();
  await grid.getByRole("button").last().click();
  await expect(candidate.getByLabel("Your answer")).toHaveValue(OPEN_ANSWER);
  await expect(candidate.getByRole("timer")).not.toHaveText(before ?? "");

  await candidate.getByRole("button", { name: "Submit assessment" }).click();
  const confirm = candidate.getByRole("dialog");
  await expect(confirm.getByText(/questions have no answer yet/)).toBeVisible();
  await confirm.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(candidate.getByText("Assessment submitted")).toBeVisible();

  // The manager sees the graded report: MCQs marked in code, the open answer with quoted evidence.
  await expect(row.getByText("Scored")).toBeVisible({ timeout: 90_000 });
  await row.getByRole("button", { name: /Meera Iyer/ }).click();
  const sheet = manager.getByRole("dialog");
  const report = sheet.locator("[data-slot=card]", { hasText: "Online assessment" });
  await expect(report.getByText("AI graded")).toBeVisible();
  await expect(report.getByText(/Handed in after/)).toBeVisible();
  await expect(report.getByText("Reconnected 1 time")).toBeVisible();
  await expect(report.getByRole("list", { name: "Questions and answers" })).toBeVisible();
});

test("when the time runs out, the saved answers are handed in", async ({ browser }) => {
  test.setTimeout(6 * 60_000);
  const company = `Assessment Timeout ${Date.now()}`;
  const manager = await browser.newPage();
  const listingUrl = await publishWithAssessment(manager, company);

  const candidate = await applyAsNewCandidate(browser, company);
  const applicationId = candidate.url().split("/").pop()!;
  const row = await advanceWhenScored(manager, listingUrl);
  await openAssessment(candidate);
  await answerSome(candidate);

  // Five seconds left on the server's clock. The page counts down, says time's up, and once the server's
  // grace for in-flight saves has passed, shows the attempt handed in by the time-out.
  sql(`update assessment.attempts set deadline_at = now() + interval '5 seconds' where application_id = '${applicationId}'`);
  await candidate.reload();
  await expect(candidate.getByText("Time's up")).toBeVisible({ timeout: 15_000 });
  await expect(candidate.getByText("Time ran out, and your saved answers were handed in")).toBeVisible({ timeout: 45_000 });
  expect(sql(`select submitted_by || ' ' || (select count(*) from assessment.answers n where n.attempt_id = a.id)
              from assessment.attempts a where application_id = '${applicationId}'`)).toBe("timeout 2");

  await expect(row.getByText("Scored")).toBeVisible({ timeout: 90_000 });
  await row.getByRole("button", { name: /Meera Iyer/ }).click();
  const report = manager.getByRole("dialog").locator("[data-slot=card]", { hasText: "Online assessment" });
  await expect(report.getByText("Time ran out: saved answers submitted")).toBeVisible();
});
