import { expect, test, type Page } from "@playwright/test";

import { CANDIDATE, MANAGER } from "./helpers";

// Every site is dark until someone chooses otherwise, whatever their computer prefers. A choice is kept, is there
// before the first paint, and goes along to the other sites.
const ADMIN = "http://localhost:5175";
const MARKETING = "http://localhost:3002";
const SITES = [MARKETING, `${MANAGER}/sign-in`, `${CANDIDATE}/sign-in`, `${CANDIDATE}/jobs`, `${ADMIN}/sign-in`];
const DARK = "oklch(0.255 0.004 260)"; // --background, #222325

const html = (page: Page) => page.locator("html");
const bars = (page: Page) => page.locator('meta[name="theme-color"]');
const toggle = (page: Page) => page.getByRole("button", { name: "Toggle dark mode" });

/** Records every theme the page shows, from its first element on. */
async function watchThemes(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    const look = () => {
      if (!document.body) return;
      const now = document.documentElement.classList.contains("dark") ? "dark" : "light";
      if (seen.at(-1) !== now) seen.push(now);
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
}
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: string[] }).seen);

for (const url of SITES) {
  test(`${url} is dark until someone chooses light, and then never flashes dark`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await watchThemes(page);
    await page.goto(url);
    await expect(toggle(page)).toBeVisible();
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(page.locator("body")).toHaveCSS("background-color", DARK);
    await expect(bars(page)).toHaveAttribute("content", "#222325");
    expect(await seen(page)).toEqual(["dark"]);

    await toggle(page).click();
    await expect(html(page)).toHaveClass(/\blight\b/);
    await expect(bars(page)).toHaveAttribute("content", "#E8EBED");
    await page.reload();
    await expect(toggle(page)).toBeVisible();
    await expect(html(page)).toHaveClass(/\blight\b/);
    await expect(bars(page)).toHaveAttribute("content", "#E8EBED");
    expect(await seen(page)).toEqual(["light"]);
  });
}

test("a choice on the public site goes along to the apps, unless the app has its own", async ({ page }) => {
  await page.goto(`${MARKETING}/hiring-teams`);
  const signIn = page.getByRole("banner").getByRole("link", { name: "Sign in" });

  // Nothing chosen: nothing is carried.
  await signIn.click();
  await expect(page).toHaveURL(`${MANAGER}/sign-in`);
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBeNull();

  await page.goto(`${MARKETING}/hiring-teams`);
  await toggle(page).click();
  await signIn.click();
  // The address is clean again, and the form keeps working from it.
  await expect(page).toHaveURL(`${MANAGER}/sign-in`);
  await expect(html(page)).toHaveClass(/\blight\b/);

  // Dark chosen here wins over light brought along.
  await toggle(page).click();
  await expect(html(page)).toHaveClass(/\bdark\b/);
  await page.goto(`${MARKETING}/hiring-teams`);
  await expect(html(page)).toHaveClass(/\blight\b/);
  await signIn.click();
  await expect(page).toHaveURL(`${MANAGER}/sign-in`);
  await expect(html(page)).toHaveClass(/\bdark\b/);
});
