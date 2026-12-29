import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { draftFromJd, hold, MANAGER, publish, resolveFlags, signUp } from "./helpers";

// Phase 3 exit check: the free plan's third listing is refused, an admin grants one more with a reason,
// the manager publishes it and sees the admin's grant on the plan page, and the grant is in the audit log.
// (The 201st applicant under concurrency is checked in services/plan/tests, where 200+ applies run at once.)
const ADMIN = "http://localhost:5175";
const CANDIDATE = "http://localhost:5174";

async function publishedListing(page: Page) {
  await draftFromJd(page);
  await resolveFlags(page);
  await publish(page);
  await expect(page.getByText("Listing published")).toBeVisible();
  await page.keyboard.press("Escape");
}

test("the third listing is refused until an admin grants one, and the grant shows on the plan page", async ({ browser }) => {
  test.setTimeout(8 * 60_000);
  const company = `Plan Journey ${Date.now()}`;
  const manager = await browser.newPage();
  await signUp(manager, company);
  await publishedListing(manager);
  await publishedListing(manager);

  // The third is refused by the plan service, with a way to see the plan.
  await draftFromJd(manager);
  await resolveFlags(manager);
  await publish(manager);
  const refusal = manager.getByRole("dialog");
  await expect(refusal.getByText("Your plan allows 2 listings")).toBeVisible();
  await expect(refusal.getByRole("link", { name: "View your plan" })).toBeVisible();
  await manager.keyboard.press("Escape");
  const thirdUrl = manager.url();

  await manager.goto(`${MANAGER}/plan`);
  await expect(manager.getByText("2 of 2", { exact: true })).toBeVisible();
  await expect(manager.getByText("Limit reached")).toBeVisible();

  // An admin finds the organisation and grants one listing, with a reason.
  const creds = JSON.parse(readFileSync(new URL("../.admin.json", import.meta.url), "utf8"));
  const admin = await (await browser.newContext()).newPage();
  await admin.goto(`${ADMIN}/sign-in`);
  await admin.getByLabel("Email").fill(creds.email);
  await admin.getByLabel("Password").fill(creds.password);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin.getByRole("heading", { name: "Admin overview" })).toBeVisible();
  await admin.getByRole("link", { name: "Organisations" }).click();
  await admin.getByLabel("Search organisations").fill(company);
  await admin.getByRole("link", { name: company }).click();
  await expect(admin.getByRole("heading", { name: company })).toBeVisible();
  await admin.getByRole("button", { name: "Adjust listing quota" }).click();
  const grant = admin.getByRole("dialog");
  await expect(grant.getByRole("button", { name: "Grant 1" })).toBeDisabled();
  await grant.getByLabel("Reason").fill("Pilot customer: one more listing for the launch");
  await grant.getByRole("button", { name: "Grant 1" }).click();
  await expect(grant).toBeHidden();
  await expect(admin.getByText("2 / 3")).toBeVisible();

  // The manager publishes the third listing and sees the admin's grant on the plan page.
  await manager.goto(thirdUrl);
  await publish(manager);
  await expect(manager.getByText("Listing published")).toBeVisible();
  await manager.goto(`${MANAGER}/plan`);
  await expect(manager.getByText("3 of 3", { exact: true })).toBeVisible();
  const history = manager.getByTestId("plan-history");
  await expect(history.getByText("Added by Hirevine")).toBeVisible();
  await expect(history.getByText("Pilot customer: one more listing for the launch")).toBeVisible();

  // The grant is in the audit log with the admin's reason.
  await admin.getByRole("link", { name: "Audit log" }).click();
  await expect(admin.getByRole("cell", { name: "Pilot customer: one more listing for the launch" }).first()).toBeVisible();
});

test("an admin hides a listing; it leaves the board and the manager sees why", async ({ browser }) => {
  test.setTimeout(5 * 60_000);
  const company = `Moderation Journey ${Date.now()}`;
  const manager = await browser.newPage();
  await signUp(manager, company);
  await publishedListing(manager);
  const listingUrl = manager.url();

  const creds = JSON.parse(readFileSync(new URL("../.admin.json", import.meta.url), "utf8"));
  const admin = await (await browser.newContext()).newPage();
  await admin.goto(`${ADMIN}/sign-in`);
  await admin.getByLabel("Email").fill(creds.email);
  await admin.getByLabel("Password").fill(creds.password);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await admin.getByRole("link", { name: "Listings" }).click();
  await admin.getByLabel("Search listings").fill(company);
  const row = admin.getByRole("row", { name: new RegExp(company) });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "Hide" }).click();
  await admin.getByRole("dialog").getByLabel("Reason").fill("Asks candidates to pay a registration fee");
  await hold(admin.getByRole("dialog").getByRole("button", { name: "Hold to hide listing" }));
  await expect(row.getByText("Hidden", { exact: true })).toBeVisible();

  // Off the public board.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`${CANDIDATE}/jobs`);
  await visitor.getByRole("searchbox", { name: "Search jobs" }).fill(company);
  await expect(visitor.getByText("No matching jobs")).toBeVisible();

  await manager.goto(listingUrl);
  await expect(manager.getByText("This listing has been hidden by Hirevine")).toBeVisible();
  await expect(manager.getByText("Asks candidates to pay a registration fee")).toBeVisible();
});
