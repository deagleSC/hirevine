import { expect, test, type Page } from "@playwright/test";

import { acceptInvite, ADMIN, adminPage, CANDIDATE, candidateSignUp, hold, MANAGER, PASSWORD, signUp, testEmail } from "./helpers";

// Hiring accounts open only from an invite: Hirevine brings an organisation's first admin on, who brings the rest.
// And someone who forgot their password gets back in with a link from an admin.
const MARKETING = "http://localhost:3002";

/** Invite someone from the Team page, and return their link. */
async function inviteToTeam(admin: Page, email: string, role?: "Admin") {
  await admin.goto(`${MANAGER}/team`);
  await admin.getByRole("button", { name: "Invite member" }).click();
  await admin.getByLabel("Work email").fill(email);
  if (role) {
    await admin.getByLabel("Role").click();
    await admin.getByRole("option", { name: role }).click();
  }
  await admin.getByRole("button", { name: "Generate link" }).click();
  const link = await admin.getByLabel(`Link for ${email}`).inputValue();
  await admin.getByRole("button", { name: "Done" }).click();
  return link;
}

test("a hiring team writes to us, is invited from their enquiry, and starts their organisation", async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const email = testEmail("enquiry");
  const company = `Enquiry ${Date.now()}`;
  const visitor = await (await browser.newContext()).newPage();

  // The sign-up page is closed without a link, and points to the form.
  await visitor.goto(`${MANAGER}/sign-up`);
  await expect(visitor.getByRole("heading", { name: "Hiring accounts require an invitation" })).toBeVisible();
  await expect(visitor.getByLabel("Password")).toHaveCount(0);
  await expect(visitor.getByRole("link", { name: "Request access" })).toHaveAttribute("href", `${MARKETING}/hiring-teams#contact`);

  await visitor.goto(`${MARKETING}/hiring-teams#contact`);
  await visitor.getByLabel("Your name").fill("Asha Rao");
  await visitor.getByLabel("Work email").fill(email);
  await visitor.getByRole("textbox", { name: "Company", exact: true }).fill(company);
  await visitor.getByRole("button", { name: "Request access" }).click();
  await expect(visitor.getByText("Select your company size")).toBeVisible();
  await visitor.getByLabel("Company size").click();
  await visitor.getByRole("option", { name: "11 to 50" }).click();
  await visitor.getByLabel("What are you hiring for?").fill("Two backend engineers, about 300 applicants each.");
  await visitor.getByRole("button", { name: "Request access" }).click();
  await expect(visitor.getByText("Thank you. Your enquiry has been received")).toBeVisible();

  // It is an enquiry, not a support request.
  const admin = await adminPage(browser);
  await admin.goto(`${ADMIN}/support`);
  await admin.getByLabel("Search support").fill(email);
  await expect(admin.getByRole("link", { name: /Two backend engineers/ })).toHaveCount(0);
  await admin.getByRole("link", { name: /^Enquiries/ }).click();
  await admin.getByRole("link", { name: company }).click();
  await expect(admin.getByText("Two backend engineers, about 300 applicants each.")).toBeVisible();
  await admin.getByRole("button", { name: "Invite to Hirevine" }).click();
  await expect(admin.getByLabel("Organisation", { exact: true })).toHaveValue(company);
  await expect(admin.getByLabel("First administrator's email")).toHaveValue(email);
  await admin.getByLabel("Listings").fill("5");
  await admin.getByLabel("Reason").fill("Pilot customer");
  await admin.getByRole("button", { name: "Generate link" }).click();
  const link = await admin.getByLabel(`Link for ${email}`).inputValue();
  expect(link).toMatch(new RegExp(`^${MANAGER}/sign-up#`));
  await admin.getByRole("button", { name: "Done" }).click();
  await expect(admin.getByText("Invited", { exact: true })).toBeVisible();

  const person = await (await browser.newContext()).newPage();
  await person.goto(link);
  await expect(person.getByRole("heading", { name: `Set up ${company} on Hirevine` })).toBeVisible();
  await expect(person.getByLabel("Email")).toHaveValue(email);
  await expect(person.getByLabel("Email")).not.toBeEditable();
  await acceptInvite(person, link);
  await expect(person.getByText("No listings yet")).toBeVisible();
  await person.goto(`${MANAGER}/plan`);
  await expect(person.getByText("0 of 5", { exact: true })).toBeVisible();

  // The link is spent.
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { name: "This invitation has already been used" })).toBeVisible();
  await admin.goto(`${ADMIN}/invites`);
  await expect(admin.getByRole("row", { name: new RegExp(email) })).toContainText("Joined");

  // A cancelled one is dead too.
  const cancelled = testEmail("cancelled");
  await admin.getByRole("button", { name: "Invite an organisation" }).click();
  await admin.getByLabel("Organisation", { exact: true }).fill("Never Started");
  await admin.getByLabel("First administrator's email").fill(cancelled);
  await admin.getByLabel("Reason").fill("Pilot customer");
  await admin.getByRole("button", { name: "Generate link" }).click();
  const dead = await admin.getByLabel(`Link for ${cancelled}`).inputValue();
  await admin.getByRole("button", { name: "Done" }).click();
  await admin.getByRole("button", { name: `Cancel the invitation for ${cancelled}` }).click();
  await admin.getByLabel("Reason").fill("Wrong address");
  await hold(admin.getByRole("button", { name: "Hold to cancel invitation" }));
  await expect(admin.getByRole("row", { name: new RegExp(cancelled) })).toContainText("Cancelled");
  await visitor.goto("about:blank");
  await visitor.goto(dead);
  await expect(visitor.getByRole("heading", { name: "This invitation was cancelled" })).toBeVisible();
});

test("an admin runs their team: invites, roles, a lost password and removal", async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const company = `Team ${Date.now()}`;
  const admin = await (await browser.newContext()).newPage();
  await signUp(admin, company);

  const email = testEmail("member");
  const link = await inviteToTeam(admin, email);
  await expect(admin.getByRole("row", { name: new RegExp(email) })).toContainText("Member");
  const member = await (await browser.newContext()).newPage();
  await member.goto(link);
  await expect(member.getByRole("heading", { name: `Join ${company} on Hirevine` })).toBeVisible();
  await acceptInvite(member, link, "Vikram Iyer");
  await expect(member.getByText("No listings yet")).toBeVisible();
  await expect(member.getByTestId("workspace-name")).toHaveText(company);

  // A member hires, but doesn't manage the team.
  await expect(member.getByRole("link", { name: "Team", exact: true })).toHaveCount(0);
  await member.goto(`${MANAGER}/team`);
  await expect(member.getByRole("button", { name: "Invite member" })).toHaveCount(0);
  await expect(member.getByRole("main").getByRole("table")).toHaveCount(0);

  // Made an admin, they do.
  await admin.reload();
  await admin.getByRole("button", { name: "Actions for Vikram Iyer" }).click();
  await admin.getByRole("menuitem", { name: "Change to admin" }).click();
  await admin.getByRole("button", { name: "Change to admin" }).click();
  await expect(admin.getByRole("row", { name: /Vikram Iyer/ })).toContainText("Admin");
  await member.reload();
  await expect(member.getByRole("button", { name: "Invite member" })).toBeVisible();

  // They lose their password: their own admin helps, without us.
  await admin.getByRole("button", { name: "Actions for Vikram Iyer" }).click();
  await admin.getByRole("menuitem", { name: "Reset password" }).click();
  await admin.getByRole("button", { name: "Generate link" }).click();
  await expect(admin.getByLabel(`Link for ${email}`)).toHaveValue(new RegExp(`^${MANAGER}/reset-password#`));
  await admin.getByRole("button", { name: "Done" }).click();

  // Removed, they are signed out and can't get back in.
  await admin.getByRole("button", { name: "Actions for Vikram Iyer" }).click();
  await admin.getByRole("menuitem", { name: "Remove" }).click();
  await hold(admin.getByRole("dialog").getByRole("button", { name: "Hold to remove" }));
  await expect(admin.getByRole("row", { name: /Vikram Iyer/ })).toHaveCount(0);
  await member.reload();
  await expect(member).toHaveURL(/\/sign-in/);
  await member.getByLabel("Email").fill(email);
  await member.getByLabel("Password").fill(PASSWORD);
  await member.getByRole("button", { name: "Sign in" }).click();
  await expect(member.getByText("You are no longer part of an organisation on Hirevine")).toBeVisible();
  await expect(member).toHaveURL(/\/sign-in/);
});

test("a candidate who forgot their password gets back in with a link from an admin", async ({ browser }) => {
  const person = await (await browser.newContext()).newPage();
  const email = await candidateSignUp(person, "Ravi Kumar", testEmail("forgot"));

  const admin = await adminPage(browser);
  await admin.goto(`${ADMIN}/users`);
  await admin.getByLabel("Search users").fill(email);
  await expect(admin.getByRole("row")).toHaveCount(2);
  await admin.getByRole("button", { name: "Reset password" }).click();
  await admin.getByLabel("Reason").fill("Asked through contact support");
  await admin.getByRole("button", { name: "Generate link" }).click();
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
  await expect(person.getByRole("heading", { name: "This link is no longer valid" })).toBeVisible();
});
