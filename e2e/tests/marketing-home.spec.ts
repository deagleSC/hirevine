import { expect, test } from "@playwright/test";

// The home page is one screen: everything on it, down to the footer, is in view without scrolling.
const SITE = "http://localhost:3002";
const WINDOWS = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 1280, height: 620 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 390, height: 664 },
  { width: 360, height: 640 },
];

test("the home page fits in the window", async ({ page }) => {
  await page.goto(SITE);
  for (const size of WINDOWS) {
    await page.setViewportSize(size);
    const name = `${size.width}x${size.height}`;
    await expect(page.getByRole("contentinfo"), name).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), name).toBeLessThanOrEqual(0);
  }
});
