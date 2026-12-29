import { expect, test, type Page } from "@playwright/test";

import { signUp } from "./helpers";

// How much moves is each person's choice, and starts from their device. Nothing they read ever waits for it.
const MARKETING = "http://localhost:3002";

const level = (page: Page) => page.locator("html");
/** The longest animation of anything in the page's content, in seconds, as the styles have it. */
const longest = (page: Page) =>
  page.evaluate(() => Math.max(0, ...[...document.querySelectorAll("[role=group], [role=group] *")].map((el) => parseFloat(getComputedStyle(el).animationDuration) || 0)));

/** How long the page's own arrival takes, in seconds. */
const arrival = (page: Page) => page.locator(".motion-page").evaluate((el) => parseFloat(getComputedStyle(el).animationDuration));

async function choose(page: Page, name: "Full" | "Reduced" | "Off") {
  await page.getByRole("button", { name: /Asha Rao/ }).click();
  await page.getByRole("menuitem", { name: "User preferences" }).click();
  await page.getByRole("radiogroup", { name: "Motion" }).getByRole("radio", { name, exact: true }).click();
}

test("someone turns motion off in User preferences, and it stays off", async ({ page }) => {
  await signUp(page, `Still ${Date.now()}`);
  await expect(level(page)).toHaveAttribute("data-motion", "full");
  expect(await arrival(page)).toBe(0.3);

  await choose(page, "Off");
  await expect(level(page)).toHaveAttribute("data-motion", "off");
  await page.reload();
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(level(page)).toHaveAttribute("data-motion", "off");
  expect(await longest(page)).toBeLessThan(0.001);

  // The first page is simply there; what a click opens arrives.
  await choose(page, "Full");
  await page.reload();
  await expect(page.getByRole("heading").first()).toBeVisible();
  expect(await arrival(page)).toBe(0);
  await page.getByRole("link", { name: "Team", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Team", level: 1 })).toBeVisible();
  expect(await arrival(page)).toBe(0.3);

  // Their own choice wins over the device's.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(level(page)).toHaveAttribute("data-motion", "full");
});

test("the public site's sections arrive once, and are still for someone who asked for less motion", async ({ page }) => {
  await page.goto(`${MARKETING}/hiring-teams`);
  // The headline can be read from the first frame.
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("opacity", "1");
  const pricing = page.locator("#pricing");
  await expect(pricing).toHaveAttribute("data-arrive", "waiting");
  await pricing.scrollIntoViewIfNeeded();
  await expect(pricing).toHaveAttribute("data-arrive", "arrived");
  await expect(pricing.getByRole("heading", { name: "Preview" })).toBeVisible();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(level(page)).toHaveAttribute("data-motion", "reduced");
  await expect(page.locator("#contact").getByRole("button")).toBeEnabled();
  await expect(page.locator("[data-arrive]")).toHaveCount(0);
});

test("scrolling the hiring page walks through what each AI stage reads", async ({ page }) => {
  const pressed = page.locator("#grounded button[aria-pressed=true]");
  const extra = () => page.locator(".evidence").evaluate((el) => el.clientHeight - (el.firstElementChild as HTMLElement).offsetHeight);
  await page.goto(`${MARKETING}/hiring-teams`);
  const room = await extra();
  expect(room).toBeGreaterThan(1000);
  await page.locator(".evidence").evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior: "instant" }));
  await expect(pressed).toContainText("Resume review");
  await page.evaluate((by) => window.scrollBy({ top: by, behavior: "instant" }), room * 0.5);
  await expect(pressed).toContainText("Online assessment");
  // The diagram is still on screen, and choosing a stage goes to it.
  await expect(page.getByRole("button", { name: /AI interview/ })).toBeInViewport();
  await page.getByRole("button", { name: /Take-home review/ }).click();
  await expect(pressed).toContainText("Take-home review");
  await expect(pressed.getByText("Cited")).toHaveCSS("opacity", "1");

  // With less motion the page scrolls past as usual, and a stage is only ever chosen.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  expect(await extra()).toBe(0);
  await page.getByRole("button", { name: /Outcome feedback/ }).click();
  await expect(pressed).toContainText("Outcome feedback");
});
