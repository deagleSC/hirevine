import { readFileSync } from "node:fs";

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

test("the admin app shows a week of enquiries and sign-ups, and says that visits aren't connected", async ({ page, request }) => {
  const enquiry = { name: "Asha Rao", email: `asha-${Date.now()}@example.com`, company: "Acme", team_size: "1-10", message: "We are hiring two engineers this month." };
  expect((await request.post("http://localhost:8080/v1/enquiries", { data: enquiry, headers: { "x-forwarded-for": `203.0.113.${Date.now() % 250}` } })).ok()).toBe(true);

  const { email, password } = JSON.parse(readFileSync(new URL("../.admin.json", import.meta.url), "utf8")) as { email: string; password: string };
  await page.goto("http://localhost:5175/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Site visits" }).click();
  await expect(page.getByText("Visits aren't connected yet")).toBeVisible();
  // Today is the last row: a dash for visits, and at least the enquiry just sent.
  const today = page.getByRole("row").last().getByRole("cell");
  await expect(today.nth(1)).toHaveText("–");
  expect(Number(await today.nth(2).textContent())).toBeGreaterThan(0);

  await expect(page.getByRole("button", { name: "The week after" })).toBeDisabled();
  await page.getByRole("button", { name: "The week before" }).click();
  await expect(page).toHaveURL(/\/site\?week=\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole("row")).toHaveCount(8);
  await page.getByRole("link", { name: "How to connect them" }).click();
  await expect(page.getByRole("heading", { name: "Site analytics", level: 1 })).toBeVisible();
});
