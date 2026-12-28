import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { adminAccount } from "./helpers";

// The Engineering section of the admin app: the roadmap board, the docs, and observability. The vendors aren't asked
// for real here (nothing depends on their answer); services/admin/tests covers what we make of one.
const ADMIN = "http://localhost:5175";

async function signIn(page: Page) {
  const { email, password } = adminAccount();
  await page.goto(`${ADMIN}/sign-in`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
}

test("a roadmap card moves by drag and by keyboard, and each move is in the audit log", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Roadmap" }).click();
  const column = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(column("Done")).toContainText("Motion in the platform apps");

  const title = `Card ${Date.now()}`;
  await page.getByRole("button", { name: "Add card" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("Issue or pull request").fill("https://github.com/deagleSC/hirevine/pull/102");
  await dialog.getByRole("button", { name: "Add card" }).click();
  const card = page.getByRole("listitem").filter({ hasText: title });
  await expect(column("Coming soon").getByRole("listitem").first()).toContainText(title);
  await expect(card.getByRole("link", { name: "PR 102" })).toBeVisible();

  await card.dragTo(column("Doing"));
  await expect(column("Doing")).toContainText(title);
  await page.reload();
  await expect(column("Doing")).toContainText(title);

  const menu = page.getByRole("button", { name: `Move or edit ${title}` });
  await menu.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Done" }).press("Enter");
  await expect(column("Done").getByRole("listitem").last()).toContainText(title);
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Up" }).press("Enter");
  await expect(column("Done").getByRole("listitem").nth(-2)).toContainText(title);

  await menu.click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Remove card" }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByRole("row").filter({ hasText: title }).filter({ hasText: "Roadmap card moved" })).toHaveCount(3);
});

test("every document in the docs index opens in the app, and search finds one", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Docs" }).click();
  await expect(page.getByRole("region", { name: "Working on the code" }).getByRole("link", { name: /^Local development/ })).toBeVisible();
  // The first column of the index's tables, as docs/README.md has them.
  const index = readFileSync(new URL("../../docs/README.md", import.meta.url), "utf8");
  const listed = [...index.matchAll(/^\| \[[^\]]+\]\(([^)#]+)/gm)].map((m) => m[1]!.replace(/^\.\.\//, ""));
  expect(listed.length).toBeGreaterThan(20);
  for (const slug of listed) {
    await page.goto(`${ADMIN}/engineering/docs/read/${slug}`);
    await expect(page.getByRole("article"), slug).not.toBeEmpty();
  }

  await page.goto(`${ADMIN}/engineering/docs`);
  const tree = page.getByRole("navigation", { name: "Documents" });
  await expect(tree.getByRole("link", { name: "All documents" })).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search the docs" }).fill("deploys only those");
  await expect(page.getByRole("option").first()).toContainText("Deployment");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Deployment", level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The tree shows where the document sits.
  await expect(tree.getByRole("link", { name: "Deployment" })).toHaveAttribute("aria-current", "page");
  // A link from one document to another stays in the app.
  await page.getByRole("article").getByRole("link", { name: "beyond MVP" }).click();
  await expect(page).toHaveURL(`${ADMIN}/engineering/docs/read/product/hirevine-roadmap.md#mvp-to-beyond`);
  await expect(page.getByRole("heading", { name: "MVP to beyond" })).toBeInViewport();

  // These are development servers, where the component library runs on its own. The built app holds a copy, and its
  // build fails without one (`componentLibrary` in apps/admin/vite.config.ts).
  await page.goto(`${ADMIN}/engineering/docs`);
  await expect(page.getByRole("region", { name: "Design files" }).getByRole("link", { name: /^Component library/ })).toHaveAttribute("href", /:6006|\/storybook\/index\.html/);
});

test("a vendor's figure typed in at 80% of its limit shows everywhere", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Observability" }).click();
  for (const vendor of ["Vercel", "Supabase", "Inngest", "OpenRouter", "LiveKit", "Langfuse", "Sentry", "GitHub Actions"]) {
    await expect(page.getByRole("link", { name: `Dashboard of ${vendor}` })).toBeVisible();
  }
  await expect(page.getByRole("row", { name: /^identity/i })).toContainText("Working");

  const type = async (value: string) => {
    await page.getByRole("button", { name: "Set Vercel: Active CPU this month" }).click();
    await page.getByRole("dialog").getByLabel("Used (hours)").fill(value);
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await type("3.2");
  const warning = page.getByText("Vercel: Active CPU this month is over 80% of the limit");
  await expect(warning).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toContainText("require review");
  await type("");
  await expect(warning).toHaveCount(0);
});
