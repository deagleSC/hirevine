import { expect, test } from "@playwright/test";

import { advanceWhenScored, applyAsNewCandidate, draftFromJd, publish, resolveFlags, signUp } from "./helpers";

// Phase 7 exit check: the manager closes the listing (stop now), scores freeze, every candidate's message is drafted
// from evidence, the manager edits one and switches a decision, and one release reaches both candidates at once.
// Candidates see their decision and feedback, never a score or a rank. MODEL_PROVIDER=fake in CI.
test("closing a listing freezes outcomes and one release reaches every candidate", async ({ browser }) => {
  test.setTimeout(8 * 60_000);
  const company = `Outcome Journey ${Date.now()}`;

  const manager = await browser.newPage();
  await signUp(manager, company);
  await draftFromJd(manager);
  await resolveFlags(manager);
  await publish(manager);
  await expect(manager.getByText("Listing published")).toBeVisible();
  const listingUrl = manager.url();
  const title = (await manager.getByRole("heading", { level: 1 }).first().textContent())?.trim() ?? "";

  // Two candidates apply; one moves on to the take-home, the other stays at the resume.
  const meera = await applyAsNewCandidate(browser, company, "Meera Iyer");
  const ravi = await applyAsNewCandidate(browser, company, "Ravi Kumar");
  await advanceWhenScored(manager, listingUrl, "Meera Iyer");
  await expect(manager.getByRole("row", { name: /Ravi Kumar/ }).getByText("Scored")).toBeVisible({ timeout: 90_000 });

  // While the listing is open the outcome page is live: scores move, and candidates see nothing.
  await manager.getByRole("link", { name: "Outcome", exact: true }).click();
  await expect(manager.getByText("Provisional scores")).toBeVisible();
  await expect(manager.getByRole("row", { name: /Meera Iyer/ })).toBeVisible();

  // Close now: Meera's take-home hadn't started, so it ends; scores freeze and the messages are drafted.
  await manager.getByRole("button", { name: "Close listing" }).click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("End now").check();
  await dialog.getByRole("button", { name: "Close listing" }).click();
  await expect(dialog).toBeHidden();
  await expect(manager.getByText("Ready to release")).toBeVisible({ timeout: 90_000 });
  const meeraRow = manager.getByRole("row", { name: /Meera Iyer/ });
  await expect(meeraRow.getByText("AI draft")).toBeVisible();
  await expect(manager.getByRole("row", { name: /Ravi Kumar/ }).getByText(/^\d of 2$/)).toBeVisible();

  // Nothing reaches candidates before release.
  await meera.reload();
  await expect(meera.getByText("You're on the shortlist")).toHaveCount(0);
  await expect(meera.getByText("You were not selected this time")).toHaveCount(0);

  // Meera: shortlist her (the message is drafted again for the new decision).
  await meeraRow.getByRole("link", { name: /Meera Iyer/ }).click();
  await manager.waitForURL(/\/outcome\/[0-9a-f-]{36}$/);
  await expect(manager.getByText("Evidence", { exact: true })).toBeVisible();
  await manager.getByRole("group", { name: "Decision" }).getByRole("button", { name: "Shortlist" }).click();
  await expect(manager.getByLabel(/Message to Meera/)).toHaveValue(/shortlisted/, { timeout: 60_000 });

  // Ravi: edit his message.
  await manager.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Outcome" }).click();
  await manager.getByRole("row", { name: /Ravi Kumar/ }).getByRole("link", { name: /Ravi Kumar/ }).click();
  const body = manager.getByLabel(/Message to Ravi/);
  await expect(body).toHaveValue(/won't be moving forward/, { timeout: 60_000 });
  await body.fill(`${await body.inputValue()}\n\nThank you again for applying.`);
  await manager.getByRole("button", { name: "Save message" }).click();
  await expect(manager.getByText("Edited").first()).toBeVisible();

  // Release, typing the title to confirm.
  await manager.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Outcome" }).click();
  await expect(manager.getByText("Ready to release")).toBeVisible({ timeout: 60_000 });
  await manager.getByRole("button", { name: "Release outcomes" }).click();
  const release = manager.getByRole("dialog");
  await expect(release.getByText(/1 shortlisted and 1 not selected/)).toBeVisible();
  await release.getByLabel("Enter the listing title to confirm").fill(title);
  await release.getByRole("button", { name: /Release to 2/ }).click();
  await expect(manager.getByText(/^Released /)).toBeVisible();

  // Both candidates get their decision at once: feedback, no score, no rank.
  await expect(meera.getByRole("button", { name: /Notifications, \d+ unread/ })).toBeVisible({ timeout: 30_000 });
  await meera.reload();
  await expect(meera.getByRole("heading", { name: "You're on the shortlist" })).toBeVisible();
  await ravi.reload();
  await expect(ravi.getByRole("heading", { name: "You were not selected this time" })).toBeVisible();
  await expect(ravi.getByText("Thank you again for applying.")).toBeVisible();
  for (const page of [meera, ravi]) {
    await expect(page.getByText(/percentile|ranked|\b\d+ of \d+\b|score/i)).toHaveCount(0);
  }
});
