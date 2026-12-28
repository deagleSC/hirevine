import { mkdirSync } from "node:fs";

import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

import { advanceWhenScored, applyAsNewCandidate, CANDIDATE, draftFromJd, hold, MANAGER, openCandidate, publish, resolveFlags, SCORED_MS, signUp } from "../tests/helpers";

// The production journeys: one hiring round on the deployed apps, with real models, as a manager, two candidates and
// an admin. Each test is one step of the same round, so a failure names the step that broke and the rest are skipped.
// Assertions are about what the product promises (a scored stage, a released outcome), never a model's exact words.
//
// Not covered here: the voice call itself, which needs someone to talk. The interview runs in typed mode, which the
// server still accepts; see the "AI interview" step.
const ADMIN = process.env.E2E_ADMIN_URL!;
const MARKETING = process.env.E2E_MARKETING_URL!;
const RUN = process.env.E2E_RUN_ID!;
// Unique per attempt, so a run can be tried again before its cleanup.
const COMPANY = `E2E test ${RUN} ${Date.now().toString(36)}, please ignore`;
const GRANT = `Production journey test ${RUN}`;

const APPROACH = `# Approach

I built the payments API in Python with FastAPI and kept the ledger in PostgreSQL, one immutable row per entry.
Each request carries an idempotency key, stored with a unique index, so a retried payment is never charged twice.

## Testing

Automated tests cover each endpoint, a duplicate payment and a refund larger than the payment.

## Trade-offs

One database, no queue, synchronous refunds; the README explains when each would need to change.
`;
const OPEN_ANSWER =
  "I would reproduce the problem with a failing test, read the error and the query plan, fix the cause, and keep the " +
  "test so it can't come back. For payments I would also check idempotency keys and reconcile the ledger.";
const INTERVIEW_ANSWERS = [
  "At Ledgerly I designed the payouts API in FastAPI on PostgreSQL. Every request carries an idempotency key stored " +
  "with a unique index, so a retried payout replays the first response instead of paying twice.",
  "To reach 3,000 requests a second I used async FastAPI workers behind an AWS load balancer, PgBouncer for " +
  "connections and a Redis cache for reads. I chose a read replica over sharding, because sharding would have broken " +
  "ledger transactions; the trade-off was up to a second of replica lag, so balance checks still read the primary.",
];

test.describe.configure({ mode: "serial" });

let browser: Browser;
let manager: Page;
let meera: Page;
let ravi: Page;
let admin: Page;
let listingUrl: string;
let title: string;
let meeraApplication: string;
/** Server errors and page crashes from any of the four people's browsers: the last step expects none. */
const problems: string[] = [];

function watch(context: BrowserContext, who: string) {
  context.on("response", (r) => {
    if (r.status() >= 500) problems.push(`${who}: ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
  });
  context.on("weberror", (e) => problems.push(`${who}: ${e.error().message}`));
}

async function person(who: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  watch(context, who);
  return context.newPage();
}

async function shot(page: Page, name: string) {
  const dir = process.env.E2E_SCREENSHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

/** The candidate's application page shows the invitation once the event has arrived. Loads are spaced out: each one
 *  rotates the refresh token, and a load cut short mid-refresh would sign them out. */
async function openStage(link: string) {
  await expect(async () => {
    await meera.goto(meeraApplication);
    await expect(meera.getByRole("link", { name: link })).toBeVisible({ timeout: 15_000 });
  }).toPass({ timeout: 120_000, intervals: [3_000] });
  await meera.getByRole("link", { name: link }).click();
}

/** Wait until a stage has a score. Real models sometimes disagree with each other, and then Hirevine asks the
 *  manager to score the stage ("Couldn't score"): that is the product working, so do what a manager would. */
async function settleScore(name: string) {
  await manager.goto(`${listingUrl}/candidates`);
  const row = manager.getByRole("row", { name: new RegExp(name) });
  await expect(row.getByText(/^(Scored|Scoring failed)$/)).toBeVisible({ timeout: SCORED_MS });
  if (await row.getByText("Scoring failed").isVisible()) {
    test.info().annotations.push({ type: "scored by hand", description: name });
    const page = await openCandidate(manager, row, new RegExp(name));
    await page.getByRole("button", { name: "Change score" }).click();
    await page.getByLabel("Your score (0 to 100)").fill("60");
    await page.getByLabel("Reason", { exact: true }).fill("Read the evidence and scored it by hand");
    await page.getByRole("button", { name: "Save score" }).click();
    await expect(page.getByRole("button", { name: "Save score" })).toBeHidden();
    await manager.goto(`${listingUrl}/candidates`);
  }
  await expect(row.getByText("Scored")).toBeVisible();
  return row;
}

test.beforeAll(async ({ browser: b }) => {
  browser = b;
});

test("the public site, the job board and all three sign-in pages load", async () => {
  const visitor = await person("visitor");
  await visitor.goto(MARKETING);
  await expect(visitor.getByRole("heading", { level: 1 })).toBeVisible();
  await visitor.goto(`${CANDIDATE}/jobs`);
  await expect(visitor.getByRole("searchbox")).toBeVisible();
  // Hiring accounts are by invitation: without a link there is nothing to fill in.
  await visitor.goto(`${MANAGER}/sign-up`);
  await expect(visitor.getByRole("heading", { name: "Hiring accounts require an invitation" })).toBeVisible();
  await expect(visitor.getByLabel("Password")).toHaveCount(0);
  for (const app of [MANAGER, CANDIDATE, ADMIN]) {
    await visitor.goto(`${app}/sign-in`);
    await expect(visitor.getByRole("button", { name: "Sign in" })).toBeVisible();
  }
  await visitor.context().close();
});

test("manager: signs up from an invite, pastes a job description and publishes a five-step pipeline", async () => {
  manager = await person("manager");
  await signUp(manager, COMPANY);
  // The session survives a reload: the refresh cookie is on the app's own address.
  await manager.reload();
  await expect(manager.getByText("No listings yet")).toBeVisible();
  await draftFromJd(manager);
  await resolveFlags(manager);
  await publish(manager);
  await expect(manager.getByText("Listing published")).toBeVisible();
  await manager.keyboard.press("Escape");
  listingUrl = manager.url();
  title = (await manager.getByRole("heading", { level: 1 }).first().textContent())?.trim() ?? "";
  expect(title).not.toBe("");
  await shot(manager, "01-manager-published");
});

test("candidates: two people find the job on the board and apply", async () => {
  meera = await applyAsNewCandidate(browser, COMPANY, "Meera Iyer");
  watch(meera.context(), "candidate Meera");
  meeraApplication = meera.url();
  ravi = await applyAsNewCandidate(browser, COMPANY, "Ravi Kumar");
  watch(ravi.context(), "candidate Ravi");
  await expect(meera.getByText("Under review").first()).toBeVisible();
  await shot(meera, "02-candidate-applied");
});

test("manager: reads the scored resume with its evidence, asks about candidates, advances one and stops one", async () => {
  const row = await settleScore("Meera Iyer");
  const report = await openCandidate(manager, row, /Meera Iyer/);
  await expect(report.getByText("Resume as processed by the AI")).toBeVisible();
  await expect(report.getByRole("note", { name: "AI recommendation" })).toBeVisible();
  await expect(report.locator("blockquote").first()).toBeVisible();
  // What the AI saw has no name or contact details.
  await expect(report.locator('[id^="resume-line-"]').filter({ hasText: /Meera|Iyer|98450/ })).toHaveCount(0);
  await shot(manager, "03-manager-resume-report");

  const assistant = manager.getByRole("complementary", { name: "Ask about candidates" });
  await assistant.getByLabel("Ask about these candidates").fill("How did Meera Iyer do on the resume step?");
  await assistant.getByLabel("Ask about these candidates").press("Enter");
  await expect(assistant.getByText(/Meera/).nth(1)).toBeVisible({ timeout: 90_000 });
  await expect(assistant.getByText("Your question was not sent")).toHaveCount(0);

  await advanceWhenScored(manager, listingUrl, "Meera Iyer");
  const other = await settleScore("Ravi Kumar");
  await other.getByRole("checkbox").check();
  await manager.getByRole("toolbar").getByRole("button", { name: "Stop" }).click();
  await manager.getByRole("dialog").getByLabel(/^Reason/).fill("Not enough backend experience for this role");
  await hold(manager.getByRole("dialog").getByRole("button", { name: "Hold to stop" }));
  await expect(manager.getByRole("dialog")).toBeHidden();
});

test("take-home: the candidate hands in a document and it is reviewed", async () => {
  await openStage("Open assignment");
  await meera.waitForURL(/\/take-home$/);
  await meera.getByRole("tab", { name: "Document" }).click();
  await meera.getByLabel("Document to submit").setInputFiles({ name: "approach.md", mimeType: "text/markdown", buffer: Buffer.from(APPROACH) });
  await meera.getByRole("button", { name: "Submit", exact: true }).click();
  await meera.getByRole("dialog").getByRole("button", { name: "Submit" }).click();
  await expect(meera.getByText("Assignment submitted")).toBeVisible({ timeout: 60_000 });
  await settleScore("Meera Iyer");
  await advanceWhenScored(manager, listingUrl, "Meera Iyer");
});

test("online assessment: the candidate answers, reconnects, submits, and it is graded", async () => {
  await openStage("Open assessment");
  await meera.waitForURL(/\/assessment$/);
  await meera.getByRole("button", { name: "Start assessment" }).click();
  await expect(meera.getByRole("timer")).toBeVisible();
  const questions = meera.getByRole("navigation", { name: "Questions" }).last().getByRole("button");
  const total = await questions.count();
  for (let i = 0; i < total; i++) {
    await questions.nth(i).click();
    const open = meera.getByRole("textbox", { name: "Your answer" });
    await expect(open.or(meera.getByRole("radio").first())).toBeVisible();
    if (await open.isVisible()) await open.fill(OPEN_ANSWER);
    else await meera.getByRole("radio").first().check();
    await expect(meera.getByText("All answers saved").first()).toBeVisible();
  }
  await meera.reload();
  await expect(meera.getByRole("timer")).toBeVisible();
  await expect(meera.getByRole("radio").first()).toBeChecked();
  await shot(meera, "04-candidate-assessment");
  await meera.getByRole("button", { name: "Submit assessment" }).click();
  await meera.getByRole("dialog").getByRole("button", { name: "Submit", exact: true }).click();
  await expect(meera.getByText("Assessment submitted")).toBeVisible();
  await settleScore("Meera Iyer");
  await advanceWhenScored(manager, listingUrl, "Meera Iyer");
});

test("AI interview: voice is offered; a typed interview is held, ended and scored", async () => {
  // Production interviews are voice calls, which a browser with no one speaking can't hold. The page only shows the
  // typed composer when the server has no voice, so the browser is told that. Everything after it is the real server.
  let voiceOffered: boolean | undefined;
  await meera.route(/\/v1\/interview\/sessions\//, async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const body = await response.json();
    if (typeof body.voice_available === "boolean") {
      voiceOffered ??= body.voice_available;
      body.voice_available = false;
    }
    return route.fulfill({ response, json: body });
  });
  await openStage("Open interview");
  await meera.waitForURL(/\/interview$/);
  await expect(meera.getByText("How it works", { exact: true })).toBeVisible({ timeout: 90_000 });
  // E2E_VOICE=off is for rehearsing this suite against a local stack, which has no LiveKit project.
  if (process.env.E2E_VOICE !== "off") expect(voiceOffered, "voice interviews should be switched on").toBe(true);
  await meera.getByRole("button", { name: "Enter full screen" }).click();
  await meera.getByRole("checkbox", { name: /interviewer is an AI/ }).check();
  await meera.getByRole("button", { name: "Start interview" }).click();
  await meera.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  const answer = meera.getByRole("textbox", { name: "Your answer" });
  await expect(answer).toBeVisible({ timeout: 60_000 });
  const turns = meera.getByRole("list", { name: "Interview so far" }).getByRole("listitem");
  for (const text of INTERVIEW_ANSWERS) {
    const before = await turns.count();
    await answer.fill(text);
    await meera.getByRole("button", { name: "Send answer" }).click();
    // The answer, and the interviewer's next question.
    await expect.poll(() => turns.count(), { timeout: 60_000 }).toBeGreaterThanOrEqual(before + 2);
  }
  await shot(meera, "05-candidate-interview");
  await meera.getByRole("button", { name: "End interview" }).click();
  await hold(meera.getByRole("dialog").getByRole("button", { name: "Hold to end and submit" }));
  await expect(meera.getByText("Interview submitted")).toBeVisible();

  const row = await settleScore("Meera Iyer");
  const report = await openCandidate(manager, row, /Meera Iyer/);
  await expect(report.locator("[data-slot=card]", { hasText: "AI interview" }).getByRole("list", { name: "Themes" })).toBeVisible();
  await shot(manager, "06-manager-interview-report");
});

test("admin: every service is up, a listing grant reaches the manager, and a listing can be hidden and restored", async () => {
  admin = await person("admin");
  await admin.goto(`${ADMIN}/sign-in`);
  await admin.getByLabel("Email").fill(process.env.E2E_ADMIN_EMAIL!);
  await admin.getByLabel("Password").fill(process.env.E2E_ADMIN_PASSWORD!);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin.getByRole("heading", { name: "Admin overview" })).toBeVisible();
  // A service reported down fails the run in the last test. One reload lets the other journeys still be tried.
  const loaded = admin.getByText("AI spend today");
  const down = admin.getByText(/^Services not responding: /);
  await expect(loaded).toBeVisible();
  if (await down.isVisible()) {
    problems.push(`admin: ${await down.innerText()}`);
    await admin.reload();
    await expect(loaded).toBeVisible();
  }
  await expect(down).toHaveCount(0);

  await admin.getByRole("link", { name: "Organisations" }).click();
  await admin.getByLabel("Search organisations").fill(COMPANY);
  await admin.getByRole("link", { name: COMPANY }).click();
  await admin.getByRole("button", { name: "Adjust listing quota" }).click();
  await admin.getByRole("dialog").getByLabel("Reason").fill(GRANT);
  await admin.getByRole("dialog").getByRole("button", { name: "Grant 1" }).click();
  await expect(admin.getByRole("dialog")).toBeHidden();
  await expect(admin.getByText("1 / 3")).toBeVisible();
  await manager.goto(`${MANAGER}/plan`);
  await expect(manager.getByText("1 of 3", { exact: true })).toBeVisible();
  await expect(manager.getByTestId("plan-history").getByText(GRANT)).toBeVisible();

  await admin.getByRole("link", { name: "Listings", exact: true }).click();
  await admin.getByLabel("Search listings").fill(COMPANY);
  const listing = admin.getByRole("row", { name: new RegExp(COMPANY) });
  await expect(listing).toHaveCount(1);
  await listing.getByRole("button", { name: "Hide" }).click();
  await admin.getByRole("dialog").getByLabel("Reason").fill(GRANT);
  await hold(admin.getByRole("dialog").getByRole("button", { name: "Hold to hide listing" }));
  await expect(listing.getByText("Hidden", { exact: true })).toBeVisible();
  const visitor = await person("visitor");
  await visitor.goto(`${CANDIDATE}/jobs`);
  await visitor.getByRole("searchbox").fill(COMPANY);
  await expect(visitor.getByText("No matching jobs")).toBeVisible();
  await visitor.context().close();
  await listing.getByRole("button", { name: "Restore" }).click();
  await admin.getByRole("dialog").getByLabel("Reason").fill(GRANT);
  await admin.getByRole("dialog").getByRole("button", { name: "Restore listing" }).click();
  await expect(listing.getByText("Published", { exact: true })).toBeVisible();

  await admin.getByRole("link", { name: "AI usage" }).click();
  await expect(admin.getByText("Spent today")).toBeVisible();
  await expect(admin.getByRole("row", { name: /interview_score/ }).first()).toBeVisible();
  await admin.getByRole("link", { name: "Audit log" }).click();
  await expect(admin.getByRole("cell", { name: GRANT }).first()).toBeVisible();
  await shot(admin, "07-admin-audit-log");
});

test("outcome: the manager closes the listing and releases, and both candidates read their decision", async () => {
  await manager.goto(`${listingUrl}/outcome`);
  await manager.getByRole("button", { name: "Close listing" }).click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("End now").check();
  await dialog.getByRole("button", { name: "Close listing" }).click();
  await expect(manager.getByText("Ready to release")).toBeVisible({ timeout: SCORED_MS });
  await manager.getByRole("row", { name: /Meera Iyer/ }).getByRole("link", { name: /Meera Iyer/ }).click();
  await manager.getByRole("group", { name: "Decision" }).getByRole("button", { name: "Shortlist" }).click();
  await expect(manager.getByRole("group", { name: "Decision" }).getByRole("button", { name: "Shortlist" })).toHaveAttribute("aria-pressed", "true");
  await manager.goto(`${listingUrl}/outcome`);
  await expect(manager.getByText("Ready to release")).toBeVisible({ timeout: SCORED_MS });
  await shot(manager, "08-manager-ready-to-release");
  await manager.getByRole("button", { name: "Release outcomes" }).click();
  await manager.getByRole("dialog").getByLabel("Enter the listing title to confirm").fill(title);
  await manager.getByRole("dialog").getByRole("button", { name: /Release to 2/ }).click();
  await expect(manager.getByText(/^Released /)).toBeVisible();

  for (const [page, url, decision] of [
    [meera, meeraApplication, "You have been shortlisted"],
    [ravi, ravi.url(), "Your application was not successful"],
  ] as const) {
    await expect(async () => {
      await page.goto(url);
      await expect(page.getByText(decision, { exact: true })).toBeVisible({ timeout: 10_000 });
    }).toPass({ timeout: 120_000, intervals: [3_000] });
    await expect(page.getByText(/percentile|ranked|\b\d+ of \d+\b|score/i)).toHaveCount(0);
  }
  await shot(meera, "09-candidate-shortlisted");
});

test("analytics: the listing's funnel shows both candidates and every completed stage", async () => {
  await expect(async () => {
    await manager.goto(`${listingUrl}/analytics`);
    const funnel = manager.getByRole("table", { name: "Pipeline funnel" });
    for (const row of [/^Applied 2/, /Completed take-home 1/, /Completed online assessment 1/, /Completed AI interview 1/, /Shortlisted 1/]) {
      await expect(funnel.getByRole("row", { name: row })).toBeAttached({ timeout: 10_000 });
    }
  }).toPass({ timeout: 120_000, intervals: [3_000] });
  await shot(manager, "10-manager-analytics");
  await manager.goto(`${MANAGER}/analytics`);
  await expect(manager.getByRole("row", { name: /AI interview \(1\)/ })).toBeVisible();
});

test("no server error or page crash happened along the way", async () => {
  expect(problems).toEqual([]);
});
