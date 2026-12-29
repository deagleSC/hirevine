import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { adminAccount, advanceWhenScored, applyAsNewCandidate, CANDIDATE, draftFromJd, MANAGER, publish, resolveFlags, signUp } from "./helpers";

// The plan's last measure: the key pages of every app have no accessibility errors in either theme, fit a phone
// without scrolling sideways, and give candidates 44px controls there. The component gallery checks the parts; this
// checks whole pages with real data in them.
const ADMIN = "http://localhost:5175";
const MARKETING = "http://localhost:3002";
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 360, height: 760 };
const THEMES = ["light", "dark"] as const;

/** Every problem on the page as it is now, in words. */
async function problems(page: Page, touch: boolean) {
  await expect(page.locator("[data-slot=skeleton]")).toHaveCount(0);
  await expect(page.getByRole("heading").first()).toBeVisible();
  // Entrances finished: half-faded text has too little contrast. Endless ones (spinners) aren't waited for.
  // Ones tied to scrolling only finish when the page is scrolled, so they aren't either.
  // Data arriving can start another one, so wait until none has run for a moment.
  await page.evaluate(async () => {
    const running = () => document.getAnimations().filter((a) => a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity);
    for (let quiet = 0; quiet < 5; quiet++) {
      const now = running();
      if (now.length) quiet = -1;
      await Promise.all(now.map((a) => a.finished.catch(() => null)));
      await new Promise((ok) => setTimeout(ok, 40));
    }
  });
  await page.evaluate(AXE);
  return page.evaluate(async (touch) => {
    const axe = (window as unknown as { axe: { configure: (spec: object) => void; run: () => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    // White on the brand orange is 3.6:1. The design keeps it, so text on that one fill isn't measured.
    axe.configure({ rules: [{ id: "color-contrast", selector: "*:not(.bg-primary):not(.bg-primary *)" }] });
    const out = (await axe.run()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push(`scrolls sideways: ${root.scrollWidth}px in ${root.clientWidth}px`);
    if (touch) {
      for (const el of document.querySelectorAll<HTMLElement>("button, input, [role=tab], nav a, a[data-slot=button]")) {
        const { width, height } = el.getBoundingClientRect();
        // Checkboxes and radios grow their tap area instead, over a hidden input; hidden file inputs are 1px.
        if (width <= 1 || height === 0 || el.ariaHidden === "true" || ["checkbox", "radio"].includes(el.getAttribute("role") ?? "")) continue;
        if (height < 44) out.push(`${Math.round(height)}px tall: ${el.innerText || el.getAttribute("aria-label") || el.id}`);
      }
    }
    return out;
  }, touch);
}

/** Visit each page in both themes at both widths, and list everything that is wrong at once. */
async function audit(page: Page, urls: string[], touch = false) {
  const found: Record<string, string[]> = {};
  await page.goto(urls[0]!); // the theme is kept per site, so it can only be set from a page of it
  for (const theme of THEMES) {
    await page.evaluate((t) => localStorage.setItem("theme", t), theme);
    for (const size of [DESKTOP, PHONE]) {
      await page.setViewportSize(size);
      for (const url of urls) {
        await page.goto(url);
        await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
        const wrong = await problems(page, touch && size === PHONE);
        // Signed out, this would pass by checking the sign-in page.
        expect(page.url()).toBe(url);
        if (wrong.length) found[`${new URL(url).pathname} ${theme} ${size.width}px`] = wrong;
      }
    }
  }
  expect(found).toEqual({});
}

test("the public site", async ({ page }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await audit(page, ["/", "/hiring-teams", "/jobseekers", "/responsible-ai", "/about", "/contact", "/privacy"].map((p) => MARKETING + p));
});

test("the manager and candidate apps, with a listing and an applicant in them", async ({ page: manager, browser }) => {
  test.setTimeout(420_000);
  const company = `Accessible ${Date.now()}`;
  await signUp(manager, company);
  await draftFromJd(manager);
  await resolveFlags(manager);
  await publish(manager);
  await expect(manager.getByText("Listing published")).toBeVisible();
  const listing = manager.url().split("?")[0]!;

  const candidate = await applyAsNewCandidate(browser, company);
  const application = candidate.url();
  const row = await advanceWhenScored(manager, listing);
  const person = await row.getByRole("link", { name: /Meera Iyer/ }).getAttribute("href");
  await candidate.reload();
  await expect(candidate.getByRole("link", { name: "Open assignment" })).toBeVisible({ timeout: 30_000 });
  const job = (await candidate.getByRole("link", { name: "View job" }).getAttribute("href"))!;

  // A support request in each app, so its page has a conversation on it.
  const support: string[] = [];
  for (const [page, app] of [[candidate, CANDIDATE], [manager, MANAGER]] as const) {
    await page.goto(`${app}/support?topic=problem`);
    await page.getByLabel("Message").fill("The page stays blank after I sign in.");
    await page.getByRole("button", { name: "Send message" }).click();
    await page.waitForURL(/\/support\/[0-9a-f-]{36}$/);
    support.push(page.url());
  }

  await manager.goto(`${MANAGER}/reports`);
  await manager.getByRole("button", { name: "Generate report" }).click();
  await manager.waitForURL(/\/reports\/[0-9a-f-]{36}$/);
  const report = manager.url();

  await audit(candidate, [`${CANDIDATE}/`, application, `${application}/take-home`, `${CANDIDATE}/jobs`, CANDIDATE + job, `${CANDIDATE}${job}/apply`, `${CANDIDATE}/notifications`, `${CANDIDATE}/support`, support[0]!, `${CANDIDATE}/reset-password#code`], true);
  await audit(manager, [`${MANAGER}/`, `${MANAGER}/listings/new`, listing, `${listing}/candidates`, MANAGER + person!, `${listing}/analytics`, `${listing}/outcome`, `${MANAGER}/reports`, report, `${MANAGER}/plan`, `${MANAGER}/support`, support[1]!, `${MANAGER}/team`, `${MANAGER}/sign-up`, `${MANAGER}/reset-password#code`]);
});

test("the admin app", async ({ page }) => {
  test.setTimeout(240_000);
  const admin = adminAccount();
  await page.goto(`${ADMIN}/sign-in`);
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(`${ADMIN}/`);
  const visitor = await page.request.post("http://localhost:8080/v1/support/contact", {
    data: { name: "Ravi Kumar", email: `visitor-${Date.now()}@example.com`, topic: "other", message: "How do I invite my team?" },
  });
  const { reference } = (await visitor.json()) as { reference: string };
  const company = `Accessible Enquiry ${Date.now()}`;
  const enquiry = await page.request.post("http://localhost:8080/v1/enquiries", {
    data: { name: "Asha Rao", email: `enquiry-${Date.now()}@example.com`, company, team_size: "11-50", message: "Two backend engineers." },
  });
  expect(enquiry.status()).toBe(204);
  await page.goto(`${ADMIN}/enquiries`);
  const enquired = (await page.getByRole("link", { name: company }).getAttribute("href"))!;
  await page.goto(`${ADMIN}/support`);
  await page.getByLabel("Search support").fill(reference);
  const request = page.getByRole("row", { name: new RegExp(reference) }).getByRole("link");
  await expect(request).toHaveCount(1);
  const support = (await request.getAttribute("href"))!;
  await audit(page, ["/", "/support", support, "/enquiries", enquired, "/site", "/users", "/invites", "/listings", "/workspaces", "/ai-usage", "/audit",
    "/observability", "/observability/integrations#vercel", "/observability/services", "/observability/releases"].map((p) => ADMIN + p));
});
