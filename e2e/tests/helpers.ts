import { readFileSync } from "node:fs";

import { type Browser, expect, type Locator, type Page } from "@playwright/test";

// Shared steps for the journeys. A manager signs up from an invite, drafts a listing from a JD with the builder (offline
// mode in CI) and publishes it.
//
// The production journeys (e2e/production) use these steps too, against the deployed apps: they set the addresses,
// an email prefix that marks every account as theirs, and a longer wait for real models.
export const MANAGER = process.env.E2E_MANAGER_URL ?? "http://localhost:5173";
/** How long a stage may take to be scored. */
export const SCORED_MS = Number(process.env.E2E_SCORED_MS ?? 90_000);
export const testEmail = (role: string) =>
  `${process.env.E2E_EMAIL_PREFIX ?? ""}${role}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
export const PASSWORD = process.env.E2E_PASSWORD ?? "correct horse battery";
export const JD = `Senior Backend Engineer, Payments

We're hiring a Senior Backend Engineer in Bengaluru to build payments infrastructure for a fintech startup. You will design REST APIs in Python (FastAPI), own PostgreSQL schema design and performance, run services on AWS, and mentor two engineers.

Requirements:
- 5+ years building backend services in Python
- Strong PostgreSQL and data modelling
- Experience running services on AWS
- Native English speaker
Nice to have: Kafka, payments or ledger experience.`;

export const ADMIN = process.env.E2E_ADMIN_URL ?? "http://localhost:5175";
/** The API. Every app passes /v1 on to it, but only once deployed. */
const API = process.env.E2E_ADMIN_URL ?? "http://localhost:8080";

/** The admin that global setup made, or the one a production run was given. */
export function adminAccount(): { email: string; password: string } {
  const { E2E_ADMIN_EMAIL: email, E2E_ADMIN_PASSWORD: password } = process.env;
  if (email && password) return { email, password };
  return JSON.parse(readFileSync(new URL("../.admin.json", import.meta.url), "utf8"));
}

async function post<T>(path: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID(), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path}: ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

let adminToken: { value: string; until: number } | null = null;

/** Kept between calls, because sign-ins from one address are limited. Tokens last 15 minutes. */
async function adminSession() {
  if (!adminToken || Date.now() > adminToken.until) {
    const { access_token } = await post<{ access_token: string }>("/v1/identity/sign-in", adminAccount());
    adminToken = { value: access_token, until: Date.now() + 10 * 60_000 };
  }
  return adminToken.value;
}

/** The link that starts an organisation, for its first admin. invites.spec.ts makes one through the admin app. */
export async function organisationInvite(organisation: string, email: string, listings = 2) {
  const { code } = await post<{ code: string }>("/v1/admin/invites", { organisation, email, listings, expires_in_days: 7, reason: "End-to-end test" }, await adminSession());
  return `${MANAGER}/sign-up#${code}`;
}

/** Fills in the sign-up page that an invite's link opens. The email is the invite's, and can't be changed. */
export async function acceptInvite(page: Page, link: string, name = "Asha Rao") {
  await page.goto(link);
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

/** A new organisation and its first admin, signed in on the page. Returns their email. */
export async function signUp(page: Page, company = "Builder Journey", name = "Asha Rao") {
  const email = testEmail("builder");
  await acceptInvite(page, await organisationInvite(company, email), name);
  await expect(page.getByText("No listings yet")).toBeVisible();
  return email;
}

/** A new candidate, signed in on the page. Returns their email. */
export async function candidateSignUp(page: Page, name: string, email = testEmail("candidate")) {
  await page.goto(`${CANDIDATE}/sign-up`);
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(`${CANDIDATE}/`);
  return email;
}

export async function draftFromJd(page: Page) {
  await page.goto(`${MANAGER}/listings/new`);
  await page.getByLabel("Message the assistant").fill(JD);
  await page.getByLabel("Message the assistant").press("Enter");
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  for (const stage of ["Resume analysis", "Take-home assignment", "Online assessment", "AI interview", "Outcome"]) {
    await expect(page.getByRole("button", { name: stage, exact: true })).toBeVisible();
  }
}

export async function resolveFlags(page: Page) {
  await page.getByRole("tab", { name: /Details/ }).click();
  const flags = page.getByTestId("policy-flag");
  await expect(flags.first()).toBeVisible();
  while (await flags.count()) {
    await flags.first().getByRole("button", { name: "Keep with justification" }).click();
    await page.getByLabel("Business justification").fill("Client calls are in English with UK customers.");
    await page.getByRole("button", { name: "Keep requirement" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  }
}

export async function publish(page: Page) {
  await page.getByRole("button", { name: "Publish" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
}

export const CANDIDATE = process.env.E2E_CANDIDATE_URL ?? "http://localhost:5174";

export const RESUME = [
  "Meera Iyer",
  "meera.iyer@example.com | +91 98450 12345",
  "Senior Backend Engineer, 7 years",
  "Experience",
  "Ledgerly (2019-2025): Built REST APIs in Python with FastAPI for payments, 3k requests per second.",
  "Owned the PostgreSQL schema and data modelling for the ledger; tuned slow queries.",
  "Ran every service on AWS (ECS, RDS) with Docker and Terraform.",
  "Mentored two engineers and led the Kafka migration for payment events.",
  "Education: B.Tech Computer Science, 2017",
];

/** A one-page PDF with real text (pymupdf reads it), built here so the repo needs no binary fixture. */
export function pdf(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const text = ["BT", "/F1 10 Tf", "14 TL", "40 800 Td", ...lines.map((l) => `(${esc(l)}) Tj T*`), "ET"].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** A new candidate finds the company's listing on the board, signs up from Apply and applies with RESUME. */
export async function applyAsNewCandidate(browser: Browser, company: string, name = "Meera Iyer"): Promise<Page> {
  const candidate = await (await browser.newContext()).newPage();
  await candidate.goto(`${CANDIDATE}/jobs`);
  await candidate.getByRole("searchbox", { name: "Search jobs" }).fill(company);
  // The board filters as you type, so until it has, the first job can be someone else's.
  await candidate.getByRole("link", { name: /Senior Backend Engineer/ }).filter({ hasText: company }).first().click();
  await candidate.getByTestId("apply").click();
  await candidate.waitForURL(/\/sign-in\?redirect=/);
  await candidate.getByRole("link", { name: "Create an account" }).click();
  await candidate.getByLabel("Full name").fill(name);
  await candidate.getByLabel("Email").fill(testEmail("candidate"));
  await candidate.getByLabel("Password").fill(PASSWORD);
  await candidate.getByRole("button", { name: "Create account" }).click();
  await candidate.waitForURL(/\/jobs\/[0-9a-f-]{36}\/apply$/);
  await candidate.getByTestId("resume-input").setInputFiles({ name: "meera-iyer.pdf", mimeType: "application/pdf", buffer: pdf(RESUME) });
  await expect(candidate.getByTestId("resume-ready")).toBeVisible({ timeout: 30_000 });
  await candidate.getByLabel("Current CTC").fill("28");
  await candidate.getByLabel("Expected CTC").fill("38");
  await candidate.getByLabel("Notice period").click();
  await candidate.getByRole("option", { name: "60 days" }).click();
  await candidate.getByLabel("Current city").fill("Bengaluru");
  await candidate.getByLabel("Yes").check();
  await candidate.getByTestId("consent").click();
  await candidate.getByRole("button", { name: "Send application" }).click();
  await candidate.waitForURL(/\/applications\/[0-9a-f-]{36}$/);
  return candidate;
}

/** Presses and holds a button that asks for it, such as "Hold to stop", until it acts. */
export const hold = (button: Locator) => button.click({ delay: 1_100 });

interface InterviewSession {
  id: string;
  voice_available: boolean;
  current_question: number | null;
}

/** An interview held without a voice. Candidates only get the call, which a test has no one to speak in, but the
 *  service still takes typed answers: they are sent to it as the candidate, and the page shows the same interview.
 *  Call it on the interview page. */
export async function typedInterview(candidate: Page) {
  const [seen] = await Promise.all([
    candidate.waitForRequest((r) => r.url().includes("/v1/interview/sessions/by-application/") && !!r.headers().authorization),
    candidate.reload(),
  ]);
  const authorization = seen.headers().authorization!;
  const token = authorization.replace("Bearer ", "");
  let session = (await (await fetch(seen.url(), { headers: { authorization } })).json()) as InterviewSession;
  const send = async (what: string, body: unknown) => {
    session = await post<InterviewSession>(`/v1/interview/sessions/${session.id}/${what}`, body, token);
  };
  return {
    voiceAvailable: session.voice_available,
    async start() {
      await send("start", { mode: "typed" });
      await candidate.reload();
      await expect(candidate.getByRole("region", { name: "Interview call" })).toBeVisible();
    },
    /** Our answer, then the interviewer's next words on the page. */
    async answer(text: string) {
      await send("answers", { question: session.current_question, text });
      await candidate.reload();
      await expect(candidate.getByRole("list", { name: "Interview so far" }).getByText(text)).toBeVisible();
    },
  };
}

/** The manager advances the candidate once their resume is scored. */
export async function advanceWhenScored(manager: Page, listingUrl: string, name = "Meera Iyer") {
  await manager.goto(`${listingUrl}/candidates`);
  const row = manager.getByRole("row", { name: new RegExp(name) });
  await expect(row.getByText("Scored")).toBeVisible({ timeout: SCORED_MS });
  await row.getByRole("checkbox").check();
  await manager.getByRole("toolbar").getByRole("button", { name: "Advance" }).click();
  await manager.getByRole("dialog").getByLabel(/^Reason/).fill("Meets the bar for this stage");
  await manager.getByRole("dialog").getByRole("button", { name: "Advance", exact: true }).click();
  await expect(row.getByText("Invited")).toBeVisible();
  // Their next step is the candidate's to do: there's nothing to decide until it's scored.
  await expect(row.getByRole("checkbox")).toBeDisabled();
  return row;
}

/** Open a candidate's page from their row on the board. Returns the page's main area, where the reports are. */
export async function openCandidate(manager: Page, row: Locator, name: RegExp) {
  await row.getByRole("link", { name }).click();
  await manager.waitForURL(/\/candidates\/[0-9a-f-]{36}/);
  return manager.getByRole("main");
}

/** The admin app, signed in. */
export async function adminPage(browser: Browser) {
  const creds = adminAccount();
  const admin = await (await browser.newContext()).newPage();
  await admin.goto(`${ADMIN}/sign-in`);
  await admin.getByLabel("Email").fill(creds.email);
  await admin.getByLabel("Password").fill(creds.password);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin.getByRole("heading", { name: "Admin overview" })).toBeVisible();
  return admin;
}
