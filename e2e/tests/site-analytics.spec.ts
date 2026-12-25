import { expect, test, type Page } from "@playwright/test";

// The marketing site counts a visit only after a yes. Google's script is replaced here, so nothing leaves the machine.
const SITE = "http://localhost:3002";
const banner = (page: Page) => page.getByRole("region", { name: "Cookies" });

/** Every request to Google, answered with an empty script. */
async function google(page: Page) {
  const asked: string[] = [];
  await page.route(/google(tagmanager|-analytics)\.com/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: "text/javascript", body: "" });
  });
  return asked;
}
const sent = (page: Page) => page.evaluate(() => ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []).map((a) => [...Array.from(a)].slice(0, 3)));

test("nothing loads from Google before a yes, or after a no", async ({ page }) => {
  const asked = await google(page);
  await page.goto(SITE);
  await expect(banner(page)).toBeVisible();
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(banner(page)).toBeHidden();
  await page.goto(`${SITE}/hiring-teams`);
  await expect(page.getByRole("button", { name: "Cookie choices" })).toBeVisible();
  await expect(banner(page)).toBeHidden();
  expect(asked).toEqual([]);
  expect(await sent(page)).toEqual([]);
});

test("a yes counts the visit and the two clicks, and can be taken back", async ({ page, context }) => {
  const asked = await google(page);
  await page.goto(`${SITE}/hiring-teams`);
  await page.getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => asked).toEqual(["https://www.googletagmanager.com/gtag/js?id=G-TEST"]);
  await page.getByRole("banner").getByRole("link", { name: "Contact us" }).click();
  // Stay here, so what was sent can be read.
  await page.evaluate(() => window.addEventListener("click", (e) => e.preventDefault(), { once: true }));
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
  const all = await sent(page);
  expect(all[0]).toEqual(["consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }]);
  expect(all.filter((a) => a[0] === "event").map((a) => a[1])).toEqual(["contact_us_click", "sign_in_click"]);

  // The next page counts without asking again.
  await page.goto(`${SITE}/about`);
  await expect.poll(() => asked.length).toBe(2);
  await expect(banner(page)).toBeHidden();

  await context.addCookies([{ name: "_ga", value: "x", url: SITE }, { name: "_ga_TEST", value: "x", url: SITE }]);
  await page.getByRole("button", { name: "Cookie choices" }).click();
  await page.getByRole("button", { name: "Decline" }).click();
  expect((await context.cookies(SITE)).map((c) => c.name).filter((n) => n.startsWith("_ga"))).toEqual([]);
  await page.getByRole("banner").getByRole("link", { name: "For hiring teams" }).click();
  await page.getByRole("banner").getByRole("link", { name: "Contact us" }).click();
  expect((await sent(page)).filter((a) => a[0] === "event")).toEqual([]);
  await page.goto(SITE);
  await expect(page.getByRole("button", { name: "Cookie choices" })).toBeVisible();
  expect(asked).toHaveLength(2);
});
