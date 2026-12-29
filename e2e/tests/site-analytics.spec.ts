import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { expect, test, type Page, type Request } from "@playwright/test";

// The marketing site counts a visit only after a yes. PostHog's servers are answered for here, so nothing leaves the
// machine, but its real code runs.
const SITE = "http://localhost:3002";
const banner = (page: Page) => page.getByRole("region", { name: "Cookies" });
type Sent = { event: string; properties: Record<string, unknown> };

function eventsIn(request: Request): Sent[] {
  const body = request.postDataBuffer();
  if (!body) return [];
  const text = (body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body).toString("utf8");
  const json = JSON.parse(text.startsWith("data=") ? Buffer.from(decodeURIComponent(text.slice(5)), "base64").toString("utf8") : text) as Sent | Sent[] | { batch: Sent[] };
  return Array.isArray(json) ? json : "batch" in json ? json.batch : [json];
}

/** Everything sent to PostHog, and every address asked. */
async function posthog(page: Page) {
  const sent: Sent[] = [];
  const asked: string[] = [];
  // PostHog leaves out browsers that are run by a script, which is right for the real site.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    Object.defineProperty(navigator, "userAgentData", { get: () => undefined });
  });
  await page.route(/posthog\.com/, (route) => {
    asked.push(route.request().url());
    sent.push(...eventsIn(route.request()));
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" });
  });
  return { sent, asked };
}
const stored = (page: Page) => page.evaluate(() => [...document.cookie.split("; ").map((c) => c.split("=")[0]!), ...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((n) => /ph_/.test(n)));
const names = (sent: Sent[]) => sent.map((e) => (e.event === "$pageview" ? String(e.properties.$pathname) : e.event));

test("nothing is sent or stored before a yes, or after a no", async ({ page }) => {
  const { asked } = await posthog(page);
  await page.goto(SITE);
  await expect(banner(page)).toBeVisible();
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(banner(page)).toBeHidden();
  await page.goto(`${SITE}/hiring-teams`);
  await expect(page.getByRole("button", { name: "Cookie choices" })).toBeVisible();
  await expect(banner(page)).toBeHidden();
  expect(asked).toEqual([]);
  expect(await stored(page)).toEqual([]);
});

test("a yes counts pages and the two clicks, and can be taken back", async ({ page }) => {
  const { sent, asked } = await posthog(page);
  await page.goto(`${SITE}/about`);
  await page.getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => names(sent)).toEqual(["/about"]);
  await page.getByRole("banner").getByRole("link", { name: "For hiring teams" }).click();
  await expect.poll(() => names(sent)).toEqual(["/about", "/hiring-teams"]);
  // Stay here for the two links, so what they send can be read.
  await page.evaluate(() => window.addEventListener("click", (e) => e.preventDefault()));
  await page.getByRole("banner").getByRole("link", { name: "Request access" }).click();
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
  await expect.poll(() => names(sent)).toEqual(["/about", "/hiring-teams", "contact_us_click", "sign_in_click"]);
  expect(sent.every((e) => e.properties.$process_person_profile === false)).toBe(true);
  // Only events are sent: no settings, recordings or scripts are asked for.
  expect(asked.every((u) => /^https:\/\/eu\.i\.posthog\.com\/(i\/v\d\/)?(e|batch)\//.test(u)), asked.join(" ")).toBe(true);
  expect(await stored(page)).not.toEqual([]);

  // The next visit counts without asking again.
  await page.goto(`${SITE}/privacy`);
  await expect.poll(() => names(sent)).toContain("/privacy");
  await expect(banner(page)).toBeHidden();

  await page.getByRole("button", { name: "Cookie choices" }).click();
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(banner(page)).toBeHidden();
  expect(await stored(page)).toEqual([]);
  const before = sent.length;
  await page.getByRole("banner").getByRole("link", { name: "For hiring teams" }).click();
  await expect(page).toHaveURL(`${SITE}/hiring-teams`);
  await page.goto(SITE);
  await expect(page.getByRole("button", { name: "Cookie choices" })).toBeVisible();
  expect(names(sent.slice(before))).toEqual([]);
  expect(await stored(page)).toEqual([]);

  // And a second yes starts it again.
  await page.getByRole("button", { name: "Cookie choices" }).click();
  await page.getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => names(sent.slice(before))).toEqual(["/"]);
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
  await expect(page.getByText("Visit tracking is not connected")).toBeVisible();
  // Today is the last row: a dash for visits, and at least the enquiry just sent.
  const today = page.getByRole("row").last().getByRole("cell");
  await expect(today.nth(1)).toHaveText("–");
  expect(Number(await today.nth(2).textContent())).toBeGreaterThan(0);

  await expect(page.getByRole("button", { name: "Next week" })).toBeDisabled();
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page).toHaveURL(/\/site\?week=\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole("row")).toHaveCount(8);
  await page.getByRole("link", { name: "View the PostHog integration" }).click();
  await expect(page.getByRole("link", { name: /^Open dashboard of PostHog/ })).toBeInViewport();
});
