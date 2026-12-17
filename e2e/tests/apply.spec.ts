import { expect, test } from "@playwright/test";

import { draftFromJd, MANAGER, PASSWORD, publish, resolveFlags, signUp } from "./helpers";

// Phase 2 exit check: a candidate finds a published job, applies with a resume, the resume is analysed,
// the manager sees the score with quoted evidence and advances them, and the candidate is notified of
// the next step. Runs against MODEL_PROVIDER=fake in CI (screening's offline rules).
const CANDIDATE = "http://localhost:5174";

const RESUME = [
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
function pdf(lines: string[]): Buffer {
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

test("a candidate applies, the resume is scored, and the manager advances them", async ({ browser }) => {
  test.setTimeout(6 * 60_000);
  const company = `Apply Journey ${Date.now()}`;

  // The manager publishes a listing.
  const manager = await browser.newPage();
  await signUp(manager, company);
  await draftFromJd(manager);
  await resolveFlags(manager);
  await publish(manager);
  await expect(manager.getByText("Listing published")).toBeVisible();
  const listingUrl = manager.url();

  // A candidate finds it on the public board without signing in, then signs up from the Apply button.
  const candidate = await (await browser.newContext()).newPage();
  await candidate.goto(`${CANDIDATE}/jobs`);
  await candidate.getByRole("searchbox").fill(company);
  await candidate.getByRole("link", { name: /Senior Backend Engineer/ }).first().click();
  await expect(candidate.getByText(company)).toBeVisible();
  await expect(candidate.getByText("Resume analysis")).toBeVisible();
  await candidate.getByTestId("apply").click();
  await candidate.waitForURL(/\/sign-in\?redirect=/);
  await candidate.getByRole("link", { name: "Create an account" }).click();
  await candidate.getByLabel("Your name").fill("Meera Iyer");
  await candidate.getByLabel("Email").fill(`candidate-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`);
  await candidate.getByLabel("Password").fill(PASSWORD);
  await candidate.getByRole("button", { name: "Create account" }).click();
  await candidate.waitForURL(/\/jobs\/[0-9a-f-]{36}\/apply$/);

  // Apply: resume, India fields, consent.
  await candidate.getByTestId("resume-input").setInputFiles({ name: "meera-iyer.pdf", mimeType: "application/pdf", buffer: pdf(RESUME) });
  await expect(candidate.getByTestId("resume-ready")).toBeVisible({ timeout: 30_000 });
  await candidate.getByLabel("Current CTC").fill("28");
  await candidate.getByLabel("Expected CTC").fill("38");
  await candidate.getByLabel("Notice period").click();
  await candidate.getByRole("option", { name: "60 days" }).click();
  await candidate.getByLabel("Current city").fill("Bengaluru");
  await candidate.getByLabel("Yes").check();
  await candidate.getByTestId("consent").click();
  await candidate.getByRole("button", { name: "Submit application" }).click();
  await candidate.waitForURL(/\/applications\/[0-9a-f-]{36}$/);
  await expect(candidate.getByRole("heading", { level: 2, name: /Senior Backend Engineer/ })).toBeVisible();
  await expect(candidate.getByText("Under review").first()).toBeVisible();

  // The manager sees the scored resume with evidence, and advances the candidate.
  await manager.goto(`${listingUrl}/candidates`);
  const row = manager.getByRole("row", { name: /Meera Iyer/ });
  await expect(row).toBeVisible();
  await expect(row.getByText("Scored")).toBeVisible({ timeout: 90_000 });
  await row.getByRole("button", { name: /Meera Iyer/ }).click();
  const sheet = manager.getByRole("dialog");
  await expect(sheet.getByText("AI scored")).toBeVisible();
  await expect(sheet.locator("blockquote").first()).toBeVisible();
  await expect(sheet.getByText("Resume as the AI saw it")).toBeVisible();
  const lines = sheet.locator('[id^="resume-line-"]');
  await expect(lines.filter({ hasText: "Ledgerly" })).toHaveCount(1);
  await expect(lines.filter({ hasText: /Meera|Iyer|meera\.iyer|98450/ })).toHaveCount(0);
  await manager.keyboard.press("Escape");
  await row.getByRole("checkbox").check();
  await manager.getByRole("toolbar").getByRole("button", { name: "Advance" }).click();
  await manager.getByRole("dialog").getByRole("button", { name: "Advance" }).click();
  await expect(row.getByText("Invited")).toBeVisible();

  // The candidate is told about the next step, live, and the tracker moves on.
  await expect(candidate.getByRole("button", { name: /Notifications, \d+ unread/ })).toBeVisible({ timeout: 30_000 });
  await candidate.getByTestId("notification-bell").click();
  await expect(candidate.getByText(/You're invited to/)).toBeVisible();
  await candidate.keyboard.press("Escape");
  await expect(candidate.getByRole("list", { name: "Application steps" }).getByText("Your turn")).toBeVisible();
});
