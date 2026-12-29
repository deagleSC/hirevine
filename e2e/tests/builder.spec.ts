import { expect, test } from "@playwright/test";

import { draftFromJd, JD, MANAGER, pdf, publish, resolveFlags, signUp } from "./helpers";

// Phase 1 exit check: paste a JD and publish a five-step pipeline in under 5 minutes, with a chat edit,
// a form edit and the policy check on the way. Runs against MODEL_PROVIDER=fake (the builder's offline
// mode) in CI; with a real model it measures the same journey.
test("a manager pastes a JD and publishes a five-step pipeline in under 5 minutes", async ({ page }) => {
  test.setTimeout(6 * 60_000);
  await signUp(page);
  const started = Date.now();
  await draftFromJd(page);

  // A chat edit, shown as a suggestion and applied on approval.
  await page.getByLabel("Message the assistant").fill("Set the online assessment to 45 minutes");
  await page.getByLabel("Message the assistant").press("Enter");
  const proposal = page.getByTestId("proposal").last();
  await expect(proposal).toContainText("45");
  await expect(page.getByText("Adjusted")).toBeVisible();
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
      await expect(page.getByRole("link", { name: "View your plan" })).toBeVisible();
      await expect(page.getByRole("link", { name: "contact us" })).toBeVisible();
    }
  }
  await page.goto(MANAGER);
  await expect(page.getByText("Draft", { exact: true })).toHaveCount(1);
  await expect(page.getByText("Published", { exact: true })).toHaveCount(2);
});

test("chat keeps only one step, and approving the draft in chat shows the publish checklist", async ({ page }) => {
  test.setTimeout(4 * 60_000);
  await signUp(page, `Chat Publish ${Date.now()}`);
  await draftFromJd(page);
  const say = async (text: string) => {
    await page.getByLabel("Message the assistant").fill(text);
    await page.getByLabel("Message the assistant").press("Enter");
  };

  await say("only keep the interview node");
  const proposal = page.getByTestId("proposal").last();
  await expect(proposal).toContainText(/take-home/i);
  await expect(proposal).toContainText(/online assessment/i);

  // A change is waiting: approving the draft doesn't skip it.
  await say("looks good to me");
  await expect(page.getByRole("log").getByText(/is not applied yet/)).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await proposal.getByRole("button", { name: "Apply" }).click();
  await expect(proposal.getByText("Applied")).toBeVisible();
  await expect(page.getByRole("button", { name: "Take-home assignment", exact: true })).toBeHidden();
  await expect(page.getByRole("button", { name: "AI interview", exact: true })).toBeVisible();

  // What's left to fix, in the chat. The suggested wording fixes it in one step, and can be taken back.
  await say("looks good to me");
  const card = page.getByTestId("publish-card");
  await expect(card).toContainText("Before you publish");
  await page.getByTestId("chat-flag").getByRole("button", { name: "Use suggestion" }).click();
  await expect(card).toContainText("Ready to publish");
  await page.getByRole("region", { name: /Notifications/ }).getByRole("button", { name: "Undo" }).click();
  await expect(card).toContainText("Before you publish");
  await page.getByTestId("chat-flag").getByRole("button", { name: "Use suggestion" }).click();
  await card.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Listing published")).toBeVisible();

  // The published listing has the candidate chat on its left; opening it is remembered.
  const chat = page.getByRole("complementary", { name: "Ask about candidates" });
  await page.getByRole("button", { name: "Open Ask about candidates" }).click();
  await expect(chat.getByLabel("Ask about these candidates")).toBeVisible();
  await page.getByRole("link", { name: "Candidates", exact: true }).click();
  await expect(page.getByText("No applications yet")).toBeVisible();
  await expect(chat).toBeVisible();
  // Its border drags (or moves with the arrow keys), and the sidebar has folded to make room.
  await expect(page.locator('[data-slot="sidebar"][data-state="collapsed"]')).toBeAttached();
  const width = async () => (await chat.boundingBox())!.width;
  const before = await width();
  await page.getByRole("separator", { name: "Resize the chat" }).press("ArrowRight");
  await expect.poll(width).toBeGreaterThan(before);
  await page.getByRole("button", { name: "Close Ask about candidates" }).click();
  await expect(chat).toBeHidden();
});

test("a job description can come from a file, and an applied change can be undone", async ({ page }) => {
  test.setTimeout(4 * 60_000);
  await signUp(page, `Chat Files ${Date.now()}`);
  await page.goto(`${MANAGER}/listings/new`);
  const files = page.getByLabel("Upload files");
  const composer = page.getByLabel("Message the assistant");

  await files.setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: pdf(["Page 1"]) });
  await expect(page.getByRole("alert")).toContainText("hardly any text");
  await files.setInputFiles({ name: "backend.pdf", mimeType: "application/pdf", buffer: pdf(JD.split("\n").flatMap((l) => l.match(/.{1,90}(\s|$)/g) ?? [""])) });
  await expect(page.getByText(/\d+ words/)).toBeVisible();
  await composer.press("Enter");
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await expect(page.getByText("backend.pdf")).toBeVisible();
  await expect(page.getByRole("button", { name: "Read more" })).toBeVisible();

  const takeHome = page.getByRole("button", { name: "Take-home assignment", exact: true });
  await page.getByRole("button", { name: "Remove the take-home assignment" }).click();
  const proposal = page.getByTestId("proposal").last();
  await proposal.getByRole("button", { name: "Apply" }).click();
  await expect(proposal.getByText("Applied")).toBeVisible();
  await expect(takeHome).toBeHidden();
  await proposal.getByRole("button", { name: "Undo" }).click();
  await expect(proposal.getByText("Undone")).toBeVisible();
  await expect(takeHome).toBeVisible();
});
