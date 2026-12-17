import { expect, test } from "@playwright/test";

import { draftFromJd, MANAGER, publish, resolveFlags, signUp } from "./helpers";

// Phase 1 exit check: paste a JD and publish a five-step pipeline in under 5 minutes, with a chat edit,
// a form edit and the policy check on the way. Runs against MODEL_PROVIDER=fake (the builder's offline
// mode) in CI; with a real model it measures the same journey.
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
      await expect(page.getByText("Your plan allows 2 listings")).toBeVisible();
      await expect(page.getByRole("link", { name: "See your plan" })).toBeVisible();
      await expect(page.getByRole("link", { name: "contact us" })).toBeVisible();
    }
  }
  await page.goto(MANAGER);
  await expect(page.getByText("Draft")).toHaveCount(1);
  await expect(page.getByText("Published")).toHaveCount(2);
});
