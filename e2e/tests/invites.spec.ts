import { expect, test } from "@playwright/test";

import { ADMIN, adminPage, CANDIDATE, MANAGER, PASSWORD, testEmail } from "./helpers";

// Phase 9 exit check: an invite link grants its listings once, to the address it was made for. And someone who forgot
// their password gets back in with a link from an admin.
test("an invite adds its listings once, and only for its own address", async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const email = testEmail("invited");
  const admin = await adminPage(browser);
  const makeInvite = async (to: string) => {
    await admin.goto(`${ADMIN}/invites`);
    await admin.getByRole("button", { name: "New invite" }).click();
    await admin.getByLabel("Email").fill(to);
    await admin.getByLabel("Listings").fill("5");
    await admin.getByLabel("Reason").fill("Pilot customer");
    await admin.getByRole("button", { name: "Make the link" }).click();
    const link = await admin.getByLabel(`Link for ${to}`).inputValue();
    await admin.getByRole("button", { name: "Done" }).click();
    return link;
  };
  const link = await makeInvite(email);
  expect(link).toMatch(new RegExp(`^${MANAGER}/invite#`));

  const person = await (await browser.newContext()).newPage();
  await person.goto(link);
  await expect(person.getByLabel("Email")).toHaveValue(email);
  await expect(person.getByLabel("Email")).not.toBeEditable();
  await person.getByLabel("Your name").fill("Asha Rao");
  await person.getByLabel("Company or team").fill("Invited Ltd");
  await person.getByLabel("Password").fill(PASSWORD);
  await person.getByRole("button", { name: "Create account" }).click();
  await expect(person.getByRole("heading", { name: "5 listings added" })).toBeVisible();
  await expect(person.getByText("You can have 7 listings published in all")).toBeVisible();
  await person.goto(`${MANAGER}/plan`);
  await expect(person.getByRole("cell", { name: "Invite link" }).first()).toBeVisible();

  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(link);
  await expect(stranger.getByRole("heading", { name: "This invite has already been used" })).toBeVisible();

  // Someone with an account opens another person's invite, and then their own.
  await person.goto(await makeInvite(testEmail("other")));
  await expect(person.getByRole("heading", { name: "This invite is for another account" })).toBeVisible();
  await person.goto("about:blank");
  await person.goto(await makeInvite(email));
  await person.getByRole("button", { name: "Add 5 listings" }).click();
  await expect(person.getByText("You can have 12 listings published in all")).toBeVisible();

  const cancelled = testEmail("cancelled");
  const dead = await makeInvite(cancelled);
  await admin.getByRole("button", { name: `Cancel the invite for ${cancelled}` }).click();
  await admin.getByLabel("Reason").fill("Wrong address");
  await admin.getByRole("button", { name: "Cancel invite" }).click();
  await expect(admin.getByRole("row", { name: new RegExp(cancelled) })).toContainText("Cancelled");
  await stranger.goto("about:blank");
  await stranger.goto(dead);
  await expect(stranger.getByRole("heading", { name: "This invite was cancelled" })).toBeVisible();
});

test("a candidate who forgot their password gets back in with a link from an admin", async ({ browser }) => {
  const email = testEmail("forgot");
  const person = await (await browser.newContext()).newPage();
  await person.goto(`${CANDIDATE}/sign-up`);
  await person.getByLabel("Your name").fill("Ravi Kumar");
  await person.getByLabel("Email").fill(email);
  await person.getByLabel("Password").fill(PASSWORD);
  await person.getByRole("button", { name: "Create account" }).click();
  await person.waitForURL(`${CANDIDATE}/`);

  const admin = await adminPage(browser);
  await admin.goto(`${ADMIN}/users`);
  await admin.getByLabel("Search users").fill(email);
  await expect(admin.getByRole("row")).toHaveCount(2);
  await admin.getByRole("button", { name: "Reset password" }).click();
  await admin.getByLabel("Reason").fill("Asked through contact support");
  await admin.getByRole("button", { name: "Make the link" }).click();
  const link = await admin.getByLabel(`Link for ${email}`).inputValue();
  expect(link).toMatch(new RegExp(`^${CANDIDATE}/reset-password#`));

  const phone = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await phone.goto(link);
  await phone.getByLabel("New password").fill("a different battery");
  await phone.getByRole("button", { name: "Save password" }).click();
  await expect(phone.getByRole("heading", { name: "Password changed" })).toBeVisible();
  await phone.getByRole("link", { name: "Sign in" }).click();
  await phone.getByLabel("Email").fill(email);
  await phone.getByLabel("Password").fill("a different battery");
  await phone.getByRole("button", { name: "Sign in" }).click();
  await phone.waitForURL(`${CANDIDATE}/`);

  // The device that was signed in no longer is, and the link is spent.
  await person.reload();
  await expect(person).toHaveURL(/\/sign-in/);
  await person.goto(link);
  await person.getByLabel("New password").fill("another battery");
  await person.getByRole("button", { name: "Save password" }).click();
  await expect(person.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
});
