// Retakes the product screens on the marketing site, in both themes, from a newly seeded demo workspace.
//
//   pnpm backend:up            # or pnpm infra:up and pnpm dev:services
//   pnpm dev                   # the manager, candidate and Storybook apps
//   pnpm screens:marketing
//
// The voice interview comes from Storybook, because a local stack has no voice project. Everything else is the
// running app. The lists that would be nearly empty in a new workspace (listings, jobs, applications) are filled in
// with examples on the way to the page, in the API's own shape.
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";

import { chromium } from "@playwright/test";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = `${ROOT}apps/marketing/public/screens`;
const SHARE = `${ROOT}apps/marketing/public/share`;
const MANAGER = "http://localhost:5173";
const CANDIDATE = "http://localhost:5174";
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
  // The report reads better at full width, without the assistant beside it.
  await context.addInitScript(() => localStorage.setItem("hirevine-assistant-collapsed", "1"));
  return context.newPage();
}

async function signIn(app, email, viewport) {
  const page = await open(viewport);
  await page.goto(`${app}/sign-in`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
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

const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
const inDays = (days) => ago(-days);
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Changes what the API answers on its way to the page. */
async function edit(page, url, change) {
  await page.route(url, async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    await route.fulfill({ response, json: change(await response.json()) });
  });
}

// title, place, level, status, applicants, waiting, days since it was published
const LISTINGS = [
  ["Data Analyst", "Bengaluru", "mid", "published", 148, 6, 12],
  ["Frontend Engineer", "Remote", "mid", "published", 96, 4, 9],
  ["Growth Marketer", "Mumbai", "senior", "published", 64, 2, 6],
  ["Support Engineer", "Pune", "junior", "closed", 200, 0, 40],
  ["Finance Associate", "Bengaluru", "junior", "draft", 0, 0, null],
];

async function managerHome(page) {
  const extra = LISTINGS.map(([title, location, seniority, status, applicants, waiting, days], i) => ({ id: uuid(i + 1), title, location, seniority, status, applicants, waiting, days }));
  await edit(page, /\/v1\/listing\/listings\?/, (answer) => {
    // Not the draft that builderScreen makes at the same time.
    const r = { ...answer, items: answer.items.filter((l) => l.status !== "draft") };
    const all = extra.map((l) => ({
      ...r.items[0], id: l.id, title: l.title, location: l.location, seniority: l.seniority, status: l.status,
      published_at: l.days === null ? null : ago(l.days), closed_at: l.status === "closed" ? ago(3) : null, created_at: ago(l.days ?? 1), updated_at: ago(1),
    }));
    return r.page ? { ...r, items: [...r.items, ...all], total: r.items.length + all.length } : { ...r, items: [...r.items, ...all] };
  });
  await edit(page, /\/v1\/application\/overview/, (r) => ({
    ...r,
    items: [...r.items, ...extra.filter((l) => l.status !== "draft").map((l) => ({
      ...r.items[0], listing_id: l.id, applicants: l.applicants, waiting: l.waiting, recommended: Math.ceil(l.waiting / 2), waiting_since: l.waiting ? ago(l.days / 5) : null,
      in_progress: 5, to_release: 0, cutoff_at: null, closed_at: l.status === "closed" ? ago(3) : null,
    }))],
  }));
  await edit(page, /\/v1\/plan\/usage/, (r) => ({ ...r, listings_used: 6, listings_quota: 10, listings: [...r.listings, ...extra.map((l) => ({ listing_id: l.id, applicants: l.applicants, cap: 200, cap_reached: l.applicants >= 200 }))] }));
  await edit(page, /\/v1\/analytics\/overview/, (r) => ({ ...r, listings: 6, live: 4, applicants: 522, applicants_in_period: 87, agreement: { team_decisions: 214, agreed: 180, rate: 0.84 } }));
}

async function managerScreens(tag) {
  const page = await signIn(MANAGER, `demo-${tag}@northwind.example`, DESKTOP);
  await page.getByRole("link", { name: /Senior Backend Engineer/ }).first().click();
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}/);
  const listing = page.url().match(/.*\/listings\/[0-9a-f-]{36}/)[0];

  await page.goto(`${listing}/candidates`);
  await page.getByRole("link", { name: /Meera Pillai/ }).first().click();
  await page.waitForURL(/\/candidates\/[0-9a-f-]{36}/);
  await page.getByRole("tab", { name: /Resume/ }).click();
  await settle(page);
  await shoot(page, "report");

  await page.goto(`${listing}/analytics`);
  await settle(page);
  await shoot(page, "analytics");

  await managerHome(page);
  await page.goto(MANAGER);
  await page.getByText("Growth Marketer").first().waitFor();
  await settle(page);
  await shoot(page, "home");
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
  await page.getByLabel("Enter the listing title to confirm").fill("Product Designer, Merchant Dashboard");
  await page.getByRole("button", { name: /^Release to/ }).click();
  await page.getByText(/^Released /).waitFor();
  await releasedScreens(tag);
}

async function builderScreen(tag) {
  const page = await signIn(MANAGER, `demo-${tag}@northwind.example`, DESKTOP);
  await page.goto(`${MANAGER}/listings/new`);
  await page.getByLabel("Message the assistant").fill(JD);
  await page.getByLabel("Message the assistant").press("Enter");
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await page.getByRole("button", { name: "Outcome", exact: true }).waitFor();
  await settle(page);
  await shoot(page, "builder");
}

// title, company, place, level, days since it was posted, summary
const JOBS = [
  ["Senior Backend Engineer", "Northwind Pay", "Bengaluru", "senior", 1, "Build payments infrastructure in Python, own the PostgreSQL schema and mentor two engineers."],
  ["Product Designer", "Lumen Health", "Remote", "mid", 2, "Design how clinics book, reschedule and follow up with patients, from research to release."],
  ["Data Analyst", "Kestrel Logistics", "Pune", "junior", 3, "Turn delivery data into the weekly numbers that route planners and city teams work from."],
  ["Frontend Engineer", "Quill Learning", "Hyderabad", "mid", 4, "Build the lesson player and its editor in React, with accessibility from the first commit."],
  ["Site Reliability Engineer", "Northwind Pay", "Bengaluru", "senior", 5, "Keep payment services within their targets, and make on-call quiet enough to sleep through."],
  ["Customer Support Lead", "Terrace Homes", "Mumbai", "lead", 6, "Lead a team of eight and turn the questions customers ask most into fixes."],
];
// title, company, how many stages are done, the state of the current one, days to its deadline
const APPLICATIONS = [
  ["Product Designer", "Lumen Health", "take_home", "action", 3.2],
  ["Data Analyst", "Kestrel Logistics", "online_assessment", "review", null],
  ["Frontend Engineer", "Quill Learning", "resume_analysis", "review", null],
  ["Platform Engineer", "Ledgerly", "outcome", "released", null],
];

function applications(r) {
  const [real] = r.items;
  const words = { action: "Action required", review: "Under review", released: "Completed" };
  return {
    ...r,
    items: [real, ...APPLICATIONS.map(([title, company, node, state, days], i) => {
      const at = real.stages.findIndex((s) => s.node_type === node);
      const stages = real.stages.map((s, k) => ({
        ...s,
        state: k < at || state === "released" ? "done" : k === at ? state : "upcoming",
        status_text: k < at || state === "released" ? "Completed" : k === at ? words[state] : "Not started",
        deadline: k === at && days ? inDays(days) : null,
      }));
      return { ...real, id: uuid(i + 1), listing_id: uuid(i + 11), listing_title: title, company, applied_at: ago(6 + i), stages, current_stage: stages[at], outcome_released: state === "released", reply_by: null };
    })],
  };
}

async function candidateScreens(tag) {
  const email = `arjun.bose.${tag}@example.com`;
  const home = async (viewport, name) => {
    const page = await signIn(CANDIDATE, email, viewport);
    await edit(page, /\/v1\/application\/applications\/mine/, applications);
    await page.goto(CANDIDATE);
    await page.getByText("Quill Learning").first().waitFor();
    await settle(page);
    await shoot(page, name);
  };
  const jobs = async () => {
    const page = await open(DESKTOP);
    await edit(page, /\/v1\/listing\/public\/listings\?/, (r) => ({
      ...r, total: JOBS.length, items: JOBS.map(([title, company, location, seniority, days, summary], i) => ({ id: uuid(i + 1), title, company, location, seniority, summary, published_at: ago(days) })),
    }));
    await page.goto(`${CANDIDATE}/jobs`);
    await page.getByText("Quill Learning").first().waitFor();
    await settle(page);
    await shoot(page, "jobs");
  };
  const job = async () => {
    const page = await signIn(CANDIDATE, `nisha.verma.${tag}@example.com`, PHONE);
    await page.goto(`${CANDIDATE}/jobs?q=Northwind+Pay`);
    await page.getByRole("link", { name: /Senior Backend Engineer/ }).first().click();
    await page.waitForURL(/\/jobs\/[0-9a-f-]{36}/);
    await settle(page);
    await shoot(page, "phone-job");
  };
  await Promise.all([home(DESKTOP, "applications"), home(PHONE, "phone-applications"), jobs(), job()]);
}

async function releasedScreens(tag) {
  const page = await signIn(CANDIDATE, `nisha.verma.${tag}@example.com`, PHONE);
  // A decided application is under Closed, or opens from the home page when there is no other.
  await page.getByRole("link", { name: /Product Designer/ }).first().click();
  await page.waitForURL(/\/applications\//);
  await settle(page);
  await shoot(page, "phone-outcome");
}

async function interviewScreens() {
  await Promise.all([[DESKTOP, "interview"], [PHONE, "phone-interview"]].map(async ([viewport, name]) => {
    const page = await open(viewport);
    await page.goto(`${STORYBOOK}/iframe.html?id=blocks-interview-call--interviewer-speaking&viewMode=story`);
    await page.getByRole("button", { name: "End interview" }).waitFor();
    await settle(page);
    for (const theme of ["dark", "light"]) {
      await page.evaluate((t) => {
        document.documentElement.classList.remove("dark", "light");
        document.documentElement.classList.add(t);
      }, theme);
      await page.waitForTimeout(300);
      await save(`${name}-${theme}`, await page.screenshot({ animations: "disabled" }));
    }
  }));
}

/** The pictures that links to the site show in chat apps and on social sites: the logo, and on the two audience pages
 *  the product below it. There are no words in them, because the page's title is shown right underneath. */
async function sharePictures() {
  await mkdir(SHARE, { recursive: true });
  const mark = await readFile(`${ROOT}apps/marketing/public/favicon.svg`, "base64");
  const screen = async (name) => `data:image/webp;base64,${await readFile(`${OUT}/${name}-dark.webp`, "base64")}`;
  const phones = await Promise.all(["phone-applications", "phone-interview", "phone-outcome"].map(screen));
  const logo = (style) => `<img src="data:image/svg+xml;base64,${mark}" style="position:absolute;left:50%;border-radius:22%;${style}">`;
  const phone = (src, i) => `<div style="width:236px;padding:9px;border-radius:38px;background:#0d0d0d;box-shadow:0 30px 70px -20px #000,inset 0 0 0 1px #ffffff1f;margin-top:${i === 1 ? -36 : 0}px"><img src="${src}" style="display:block;width:100%;border-radius:30px"></div>`;
  const pictures = {
    home: logo("top:50%;width:300px;transform:translate(-50%,-50%);box-shadow:0 48px 120px -20px #df60358c"),
    "hiring-teams": `${logo("top:52px;width:128px;transform:translateX(-50%)")}<img src="${await screen("report")}" style="position:absolute;left:170px;top:228px;width:860px;border-radius:18px 18px 0 0;border:1px solid #ffffff26;box-shadow:0 40px 90px -20px #000">`,
    jobseekers: `${logo("top:44px;width:120px;transform:translateX(-50%)")}<div style="position:absolute;left:0;right:0;top:256px;display:flex;align-items:flex-start;justify-content:center;gap:44px">${phones.map(phone).join("")}</div>`,
  };
  const ring = (size, alpha) => `<span style="position:absolute;left:50%;top:50%;width:${size}px;height:${size}px;transform:translate(-50%,-50%);border-radius:50%;border:2px dashed #ffffff${alpha}"></span>`;
  for (const [name, picture] of Object.entries(pictures)) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.setContent(`<body style="margin:0;position:relative;width:1200px;height:630px;overflow:hidden;background:radial-gradient(90% 120% at 50% 110%,#3a2219 0,#1b1a1a 55%,#161617 100%)">${ring(816, "24")}${ring(1248, "14")}${picture}</body>`);
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    await writeFile(`${SHARE}/${name}.png`, await page.screenshot());
    console.log(`  share/${name}`);
    await page.close();
  }
}

const only = process.argv[2]; // `interview`, `seeded` or `share`, to retake one group
const groups = {
  interview: interviewScreens,
  seeded: async () => {
    const tag = process.env.DEMO_TAG || (await seed());
    await Promise.all([managerScreens(tag), outcomeScreens(tag), candidateScreens(tag), builderScreen(tag)]);
  },
};
try {
  await Promise.all(Object.entries(groups).filter(([k]) => !only || k === only).map(([, run]) => run()));
  // Last, because it uses the others.
  if (!only || only === "share") await sharePictures();
} finally {
  await browser.close();
}
