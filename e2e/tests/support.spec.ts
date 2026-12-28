import { expect, test } from "@playwright/test";

import { ADMIN, adminPage, CANDIDATE, candidateSignUp, MANAGER, signUp, testEmail } from "./helpers";

// Phase 9 exit check: a manager and a visitor contact support; an admin answers from the inbox. The manager is told
// in the app and writes back; the visitor's reply is recorded, because it goes out by email.
const MARKETING = "http://localhost:3002";

test("a manager asks for help, an admin answers, and the manager reads it from the notification", async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const question = `Can we have two more listings? ${Date.now()}`;
  const manager = await (await browser.newContext()).newPage();
  await signUp(manager, "Support Journey");
  await manager.getByRole("link", { name: "Contact support" }).click();
  await manager.getByLabel("Topic").click();
  await manager.getByRole("option", { name: "Listings and plan limits" }).click();
  await manager.getByLabel("Message").fill(question);
  await manager.getByRole("button", { name: "Send message" }).click();
  await expect(manager).toHaveURL(/\/support\/[0-9a-f-]{36}$/);
  await expect(manager.getByText("Open", { exact: true })).toBeVisible();

  const admin = await adminPage(browser);
  await admin.getByRole("link", { name: "Support", exact: true }).click();
  await admin.getByLabel("Search support").fill("builder-");
  await admin.getByRole("link", { name: question }).click();
  await expect(admin.getByText("Support Journey")).toBeVisible();
  await admin.getByRole("tab", { name: "Note" }).click();
  await admin.getByLabel("Internal note").fill("Pilot customer, grant them");
  await admin.getByRole("button", { name: "Add note" }).click();
  // The box has the same label, so look for the note itself in the conversation.
  await expect(
    admin.getByRole("list", { name: "Messages" }).getByRole("listitem").filter({ hasText: "Pilot customer, grant them" }),
  ).toContainText("Internal note");
  await admin.getByRole("tab", { name: "Reply" }).click();
  await admin.getByLabel("Reply", { exact: true }).last().fill("Done. You can publish two more now.");
  await admin.getByRole("button", { name: "Send reply" }).click();
  await expect(admin.getByText("Answered", { exact: true })).toBeVisible();

  // The manager is told, opens it from the bell, and never sees the note.
  await manager.goto(MANAGER);
  await expect(manager.getByRole("button", { name: /Notifications/ })).toContainText("1", { timeout: 60_000 });
  await manager.getByRole("button", { name: /Notifications/ }).click();
  await manager.getByText("Hirevine support replied").click();
  await expect(manager.getByText("Done. You can publish two more now.")).toBeVisible();
  await expect(manager.getByText("Pilot customer, grant them")).toBeHidden();
  await manager.getByLabel("Reply").fill("Thank you");
  await manager.getByRole("button", { name: "Send message" }).click();
  await expect(manager.getByText("Open", { exact: true })).toBeVisible();

  await admin.reload();
  await expect(admin.getByText("Thank you")).toBeVisible();
  await admin.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect(admin.getByText("Resolved", { exact: true })).toBeVisible();
  await admin.getByRole("link", { name: "Audit log" }).click();
  await expect(admin.getByRole("cell", { name: "Support resolved" }).first()).toBeVisible();
});

test("a visitor who can't sign in writes from the site, and the emailed reply is recorded", async ({ browser }) => {
  const email = testEmail("visitor");
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`${CANDIDATE}/sign-in`);
  await expect(visitor.getByRole("link", { name: "Contact support" })).toHaveAttribute("href", `${MARKETING}/contact?topic=account`);
  await visitor.goto(`${MARKETING}/contact?topic=account`);
  await expect(visitor.getByLabel("Topic")).toContainText("Sign-in or account");
  await visitor.getByLabel("Your name").fill("Ravi Kumar");
  await visitor.getByLabel("Email").fill(email);
  await visitor.getByLabel("Message").fill("I forgot my password.");
  await visitor.getByRole("button", { name: "Send message" }).click();
  await expect(visitor.getByText("Your message has been received")).toBeVisible();
  const reference = /HV-\d+/.exec(await visitor.getByRole("status").innerText())?.[0] ?? "";

  const admin = await adminPage(browser);
  await admin.goto(`${ADMIN}/support`);
  await admin.getByLabel("Search support").fill(reference);
  await admin.getByRole("link", { name: "I forgot my password." }).click();
  await expect(admin.getByText("Reply to this visitor by email")).toBeVisible();
  await admin.getByLabel("Reply sent").fill("We can help with that.");
  await expect(admin.getByRole("link", { name: "Open in email application" })).toHaveAttribute("href", new RegExp(`^mailto:${encodeURIComponent(email)}\\?subject=.*${reference}`));
  await admin.getByRole("button", { name: "Record and resolve" }).click();
  await expect(admin.getByText("Resolved", { exact: true })).toBeVisible();
});

test("a candidate reaches support from a phone, and can't open someone else's request", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await candidateSignUp(page, "Meera Iyer");
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Contact support" }).click();
  await expect(page.getByRole("heading", { name: "Submit a request" })).toBeVisible();
  await expect(page.getByText("No requests yet")).toBeVisible();
  await page.goto(`${CANDIDATE}/support/00000000-0000-4000-8000-000000000000`);
  await expect(page.getByText("We cannot find that request")).toBeVisible();
});
