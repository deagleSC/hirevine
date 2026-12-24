// Retakes the product screens on the marketing site, in both themes, from a newly seeded demo workspace.
//
//   pnpm backend:up            # or pnpm infra:up and pnpm dev:services
//   pnpm dev                   # the manager, candidate, marketing and Storybook apps
//   pnpm screens:marketing
//
// The voice interview comes from Storybook, because a local stack has no voice project. Everything else is the
// running app.
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";

import { chromium } from "@playwright/test";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = `${ROOT}apps/marketing/public/screens`;
const MANAGER = "http://localhost:5173";
const CANDIDATE = "http://localhost:5174";
const MARKETING = "http://localhost:3002";
const STORYBOOK = "http://localhost:6006";
const PASSWORD = "correct horse battery"; // the local demo password (scripts/demo/client.py)
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const JD = `Senior Backend Engineer, Payments

We're hiring a Senior Backend Engineer in Bengaluru to build payments infrastructure. You will design REST APIs in Python (FastAPI), own PostgreSQL schema design and performance, run services on AWS, and mentor two engineers.

Requirements:
- 5+ years building backend services in Python
- Strong PostgreSQL and data modelling
- Experience running services on AWS
- Native English speaker`;

/** Seeds a workspace and returns the tag that its accounts share. */
function seed() {
  return new Promise((ok, fail) => {
    const child = spawn("pnpm", ["seed:demo", "--", "--fresh", "--hold-outcomes"], { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("exit", (code) => {
      const tag = out.match(/demo-([0-9a-f]{6})@/)?.[1];
      if (code === 0 && tag) ok(tag);
      else fail(new Error(`Seeding failed:\n${out}`));
    });
  });
}

const browser = await chromium.launch();
const encoder = await browser.newPage();

async function save(name, png) {
  const webp = await encoder.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    canvas.getContext("2d").drawImage(img, 0, 0);
    return canvas.toDataURL("image/webp", 0.88).split(",")[1];
  }, png.toString("base64"));
  await writeFile(`${OUT}/${name}.webp`, Buffer.from(webp, "base64"));
  console.log(`  ${name}`);
}

/** Takes the page as it stands in both themes. next-themes follows a storage event without a reload. */
async function shoot(page, name) {
  for (const theme of ["dark", "light"]) {
    await page.evaluate((t) => {
      localStorage.setItem("theme", t);
      window.dispatchEvent(new StorageEvent("storage", { key: "theme", newValue: t }));
    }, theme);
    await page.waitForTimeout(600);
    await save(`${name}-${theme}`, await page.screenshot({ animations: "disabled" }));
  }
}

async function open(viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: "reduce", timezoneId: "Asia/Kolkata", locale: "en-IN" });
  return context.newPage();
}

async function signIn(app, email, viewport) {
  const page = await open(viewport);
  await page.goto(`${app}/sign-in`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"));
  return page;
}

/** The apps poll, so the network never goes quiet: wait for the skeletons to go instead. */
async function settle(page) {
  await page.waitForTimeout(400);
  await page.waitForFunction(() => !document.querySelector("[data-slot=skeleton]"));
  await page.waitForTimeout(1_000);
}

/** The assistant panel may be open; the board and reports read better at full width. */
async function closeAssistant(page) {
  const button = page.getByRole("button", { name: "Close Ask about candidates" });
  if (await button.isVisible().catch(() => false)) await button.click();
}

async function managerScreens(tag) {
  const page = await signIn(MANAGER, `demo-${tag}@northwind.example`, DESKTOP);
  await page.getByRole("link", { name: /Senior Backend Engineer/ }).first().click();
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}/);
  const listing = page.url().match(/.*\/listings\/[0-9a-f-]{36}/)[0];

  await page.goto(`${listing}/candidates`);
  await page.getByRole("link", { name: /Meera Pillai/ }).first().waitFor();
  await closeAssistant(page);
  await settle(page);
  await shoot(page, "board");

  await page.getByRole("link", { name: /Meera Pillai/ }).first().click();
  await page.waitForURL(/\/candidates\/[0-9a-f-]{36}/);
  await closeAssistant(page);
  await page.getByRole("tab", { name: /Resume/ }).click();
  await settle(page);
  await shoot(page, "report");

  await page.goto(`${listing}/analytics`);
  await settle(page);
  await shoot(page, "analytics");
}

/** The closed listing's outcomes, ready to release. Releases them afterwards, so the candidate has one to read. */
async function outcomeScreens(tag) {
  const page = await signIn(MANAGER, `demo-${tag}@northwind.example`, DESKTOP);
  await page.getByRole("link", { name: /Product Designer/ }).first().click();
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}/);
  await page.goto(`${page.url().match(/.*\/listings\/[0-9a-f-]{36}/)[0]}/outcome`);
  await page.getByText("Ready to release").waitFor({ timeout: 60_000 });
  await settle(page);
  await shoot(page, "outcome");
  await page.getByRole("button", { name: "Release outcomes" }).click();
  await page.getByLabel("Type the listing's title to confirm").fill("Product Designer, Merchant Dashboard");
  await page.getByRole("button", { name: /^Release to/ }).click();
  await page.getByText(/^Released /).waitFor();
  await releasedScreens(tag);
}

async function builderScreen() {
  const page = await open(DESKTOP);
  await page.goto(`${MANAGER}/sign-up`);
  await page.getByLabel("Your name").fill("Priya Raman");
  await page.getByLabel("Company or team").fill("Northwind Pay");
  await page.getByLabel("Email").fill(`screens-${Date.now()}@example.com`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await page.goto(`${MANAGER}/listings/new`);
  await page.getByLabel("Message the assistant").fill(JD);
  await page.getByLabel("Message the assistant").press("Enter");
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await page.getByRole("button", { name: "Outcome", exact: true }).waitFor();
  await settle(page);
  await shoot(page, "builder");
}

async function candidateScreens(tag) {
  const page = await signIn(CANDIDATE, `arjun.bose.${tag}@example.com`, PHONE);
  const card = page.getByRole("link", { name: /Senior Backend Engineer/ }).first();
  await card.waitFor();
  await card.click();
  await page.waitForURL(/\/applications\//);
  await settle(page);
  await shoot(page, "phone-application");
  await page.getByRole("link", { name: "View job" }).click();
  await page.waitForURL(/\/jobs\//);
  await settle(page);
  await shoot(page, "phone-job");
}

async function releasedScreens(tag) {
  const page = await signIn(CANDIDATE, `nisha.verma.${tag}@example.com`, PHONE);
  await page.getByRole("link", { name: /Product Designer/ }).first().click();
  await page.waitForURL(/\/applications\//);
  await settle(page);
  await shoot(page, "phone-outcome");
  await page.goto(`${CANDIDATE}/jobs`);
  await page.getByRole("searchbox").fill("Northwind Pay");
  await page.waitForTimeout(800);
  await page.getByRole("link", { name: /Senior Backend Engineer/ }).first().click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await page.waitForURL(/\/apply$/);
  await settle(page);
  await shoot(page, "phone-apply");
}

async function interviewScreen() {
  const page = await open(PHONE);
  await page.goto(`${STORYBOOK}/iframe.html?id=blocks-interview-call--interviewer-speaking&viewMode=story`);
  await page.getByRole("button", { name: "End interview" }).waitFor();
  await settle(page);
  for (const theme of ["dark", "light"]) {
    await page.evaluate((t) => {
      document.documentElement.classList.remove("dark", "light");
      document.documentElement.classList.add(t);
    }, theme);
    await page.waitForTimeout(300);
    await save(`phone-interview-${theme}`, await page.screenshot({ animations: "disabled" }));
  }
}

/** The picture that links to the site show in chat apps. */
async function sharePicture() {
  const page = await open({ width: 1200, height: 630 });
  await page.goto(MARKETING);
  await settle(page);
  await writeFile(`${ROOT}apps/marketing/public/share.png`, await page.screenshot({ animations: "disabled" }));
  console.log("  share");
}

const only = process.argv[2]; // e.g. `share`, to retake one group
const groups = {
  builder: builderScreen,
  interview: interviewScreen,
  share: sharePicture,
  seeded: async () => {
    const tag = await seed();
    await Promise.all([managerScreens(tag), outcomeScreens(tag), candidateScreens(tag)]);
  },
};
try {
  await Promise.all(Object.entries(groups).filter(([k]) => !only || k === only).map(([, run]) => run()));
} finally {
  await browser.close();
}
