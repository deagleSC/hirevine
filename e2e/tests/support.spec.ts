import { readFileSync } from "node:fs";

import { expect, test, type Browser } from "@playwright/test";

import { CANDIDATE, MANAGER, PASSWORD, signUp, testEmail } from "./helpers";

// Phase 9 exit check: a manager and a visitor contact support; an admin answers from the inbox. The manager is told
// in the app and writes back; the visitor's reply is recorded, because it goes out by email.
const ADMIN = "http://localhost:5175";
const MARKETING = "http://localhost:3002";

async function adminPage(browser: Browser) {
  const creds = JSON.parse(readFileSync(new URL("../.admin.json", import.meta.url), "utf8"));
  const admin = await (await browser.newContext()).newPage();
  await admin.goto(`${ADMIN}/sign-in`);
  await admin.getByLabel("Email").fill(creds.email);
  await admin.getByLabel("Password").fill(creds.password);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin.getByRole("heading", { name: "Admin overview" })).toBeVisible();
  return admin;
}

test("a manager asks for help, an admin answers, and the manager reads it from the notification", async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const question = `Can we have two more listings? ${Date.now()}`;
  const manager = await (await browser.newContext()).newPage();
  await signUp(manager, "Support Journey");
  await manager.getByRole("link", { name: "Contact support" }).click();
  await manager.getByLabel("What is it about?").click();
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
  await admin.getByLabel("Note for other admins").fill("Pilot customer, grant them");
  await admin.getByRole("button", { name: "Add note" }).click();
  await expect(admin.getByText("Note, only admins see it")).toBeVisible();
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
  await manager.getByLabel("Write back").fill("Thank you");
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
  await expect(visitor.getByLabel("What is it about?")).toContainText("Signing in or my account");
  await visitor.getByLabel("Your name").fill("Ravi Kumar");
  await visitor.getByLabel("Email").fill(email);
  await visitor.getByLabel("Message").fill("I forgot my password.");
  await visitor.getByRole("button", { name: "Send message" }).click();
  await expect(visitor.getByText("We have your message")).toBeVisible();
  const reference = /HV-\d+/.exec(await visitor.getByRole("status").innerText())?.[0] ?? "";

  const admin = await adminPage(browser);
  await admin.goto(`${ADMIN}/support`);
  await admin.getByLabel("Search support").fill(reference);
  await admin.getByRole("link", { name: "I forgot my password." }).click();
  await expect(admin.getByText("Reply to visitors by email")).toBeVisible();
  await admin.getByLabel("The reply you send").fill("We can help with that.");
  await expect(admin.getByRole("link", { name: "Open in email app" })).toHaveAttribute("href", new RegExp(`^mailto:${encodeURIComponent(email)}\\?subject=.*${reference}`));
  await admin.getByRole("button", { name: "Record and resolve" }).click();
  await expect(admin.getByText("Resolved", { exact: true })).toBeVisible();
});

test("a candidate reaches support from a phone, and can't open someone else's request", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await page.goto(`${CANDIDATE}/sign-up`);
  await page.getByLabel("Your name").fill("Meera Iyer");
  await page.getByLabel("Email").fill(testEmail("support"));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Contact support" }).click();
  await expect(page.getByRole("heading", { name: "Write to us" })).toBeVisible();
  await expect(page.getByText("No requests yet")).toBeVisible();
  await page.goto(`${CANDIDATE}/support/00000000-0000-4000-8000-000000000000`);
  await expect(page.getByText("We can't find that request")).toBeVisible();
});
