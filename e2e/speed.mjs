// Measures how fast Hirevine is, the same way each time, so a change can be compared with the last run.
//
//   pnpm speed                              # local stack, built apps (see docs/engineering/performance.md)
//   pnpm speed -- --target production       # the live sites, public pages and requests only
//   pnpm speed -- --out result.json
//   pnpm speed -- --only script --check     # after pnpm build: what CI runs on every pull request
//
// --check ends with an error when something is over LIMITS.
//
// Three parts:
//   script  the JavaScript a browser must fetch before the first screen, compressed (local builds only). For marketing
//           it is the heaviest page
//   pages   largest contentful paint on a mid-range phone over 4G: Chromium with the CPU slowed 4 times and the
//           network held to 9 Mbps with 165 ms added, the median of 3 fresh visits
//   api     each service through the gateway: the first request, then the median and 95th percentile of 20 more.
//           Locally it signs in with SPEED_EMAIL and SPEED_PASSWORD (a manager with listings) to reach the database.
//           Without them it sends no session, so the time is the network, the gateway and the service's own start.
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";

import { chromium } from "@playwright/test";

const { values: args } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: { target: { type: "string", default: "local" }, out: { type: "string" }, runs: { type: "string", default: "3" }, only: { type: "string" }, check: { type: "boolean", default: false } },
});
const LIVE = args.target === "production";
const SITES = LIVE
  ? {
      marketing: "https://hirevine.vercel.app",
      manager: "https://hirevine-manager.vercel.app",
      candidate: "https://hirevine-candidate.vercel.app",
      admin: "https://hirevine-admin-app.vercel.app",
      gateway: "https://hirevine-gateway.vercel.app",
    }
  : {
      marketing: "http://localhost:3002",
      manager: "http://localhost:5173",
      candidate: "http://localhost:5174",
      admin: "http://localhost:5175",
      gateway: "http://localhost:8080",
    };

// Raise one only with a reason in docs/engineering/performance.md.
const LIMITS = {
  script_kb: { manager: 250, candidate: 250, admin: 250, marketing: 265 },
  lcp_ms: 2500,
  first_ms: 4000,
};

const PAGES = [
  ["Marketing home", "marketing", "/"],
  ["For hiring teams", "marketing", "/hiring-teams"],
  ["For jobseekers", "marketing", "/jobseekers"],
  ["Manager sign-in", "manager", "/sign-in"],
  ["Candidate sign-in", "candidate", "/sign-in"],
  ["Job board", "candidate", "/jobs"],
  ["Admin sign-in", "admin", "/sign-in"],
];

const sorted = (list) => [...list].sort((a, b) => a - b);
const at = (list, p) => sorted(list)[Math.min(list.length - 1, Math.ceil((p / 100) * list.length) - 1)];

/** What index.html loads before the first screen: its script and every module it preloads. */
function script() {
  const out = {};
  for (const app of ["manager", "candidate", "admin"]) {
    const dist = new URL(`../apps/${app}/dist/`, import.meta.url);
    if (!existsSync(new URL("index.html", dist))) continue;
    const html = readFileSync(new URL("index.html", dist), "utf8");
    const files = [...new Set([...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]))];
    const kb = (list) => Math.round(list.reduce((n, f) => n + gzipSync(readFileSync(new URL(f, dist))).length, 0) / 1024);
    out[app] = { first: kb(files), all: kb(readdirSync(new URL("assets/", dist)).filter((f) => f.endsWith(".js")).map((f) => `assets/${f}`)) };
  }
  const next = new URL("../apps/marketing/.next/", import.meta.url);
  if (existsSync(new URL("app-build-manifest.json", next))) {
    const size = (f) => gzipSync(readFileSync(new URL(f, next))).length;
    const pages = Object.entries(JSON.parse(readFileSync(new URL("app-build-manifest.json", next), "utf8")).pages).filter(([p]) => p.endsWith("/page"));
    const kb = (files) => Math.round([...new Set(files)].filter((f) => f.endsWith(".js")).reduce((n, f) => n + size(f), 0) / 1024);
    out.marketing = { first: Math.max(...pages.map(([, files]) => kb(files))), all: kb(pages.flatMap(([, files]) => files)) };
  }
  return out;
}

async function pages() {
  const browser = await chromium.launch();
  const out = [];
  for (const [name, site, path] of PAGES) {
    const lcp = [];
    for (let run = 0; run < Number(args.runs); run++) {
      const context = await browser.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false, latency: 165, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8,
      });
      await page.addInitScript(() => {
        window.lcp = 0;
        new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.lcp = e.startTime))).observe({ type: "largest-contentful-paint", buffered: true });
      });
      await page.goto(SITES[site] + path, { waitUntil: "load", timeout: 60_000 });
      await page.waitForTimeout(1500);
      lcp.push(Math.round(await page.evaluate(() => window.lcp)));
      await context.close();
    }
    out.push({ name, lcp_ms: at(lcp, 50), runs: lcp });
  }
  await browser.close();
  return out;
}

async function api() {
  const call = async (path, token) => {
    const start = performance.now();
    const res = await fetch(SITES.gateway + path, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    await res.arrayBuffer();
    return { ms: Math.round(performance.now() - start), status: res.status };
  };
  let token, listing;
  if (!LIVE && process.env.SPEED_EMAIL) {
    const res = await fetch(`${SITES.gateway}/v1/identity/sign-in`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: process.env.SPEED_EMAIL, password: process.env.SPEED_PASSWORD }),
    });
    if (!res.ok) throw new Error(`could not sign in as ${process.env.SPEED_EMAIL}: ${res.status}`);
    token = (await res.json()).access_token;
    const list = await (await fetch(`${SITES.gateway}/v1/listing/listings`, { headers: { authorization: `Bearer ${token}` } })).json();
    listing = (list.items ?? list)[0]?.id;
  }
  const id = listing ?? "00000000-0000-4000-8000-000000000000";
  const requests = [
    ["identity", "/v1/identity/me"],
    ["listing", "/v1/listing/listings"],
    ["listing, public board", "/v1/listing/public/listings"],
    ["application, candidates", `/v1/application/listings/${id}/candidates`],
    ["application, overview", "/v1/application/overview"],
    ["notification", "/v1/notification/notifications"],
    ["plan", "/v1/plan/usage"],
    ["admin, support", "/v1/support/requests"],
    ["assessment", `/v1/assessment/listings/${id}/pool`],
    ["outcome", `/v1/outcome/listings/${id}/candidates`],
    ["analytics", "/v1/analytics/overview"],
    // These answer for one person or conversation. The id is made up: the check and the lookup are what's timed.
    ["builder", "/v1/builder/threads/00000000-0000-4000-8000-000000000000"],
    ["screening", "/v1/screening/reports/00000000-0000-4000-8000-000000000000"],
    ["interview", "/v1/interview/reports/00000000-0000-4000-8000-000000000000"],
  ];
  const measure = async ([name, path]) => {
    const first = await call(path, token);
    const rest = [];
    for (let i = 0; i < 20; i++) rest.push((await call(path, token)).ms);
    return { name, status: first.status, first_ms: first.ms, p50_ms: at(rest, 50), p95_ms: at(rest, 95) };
  };
  // On one machine the services would slow each other down, so they take turns. Live, each runs on its own.
  const out = [];
  if (LIVE) out.push(...(await Promise.all(requests.map(measure))));
  else for (const r of requests) out.push(await measure(r));
  return { signed_in: Boolean(token), requests: out };
}

/** What is over its limit, in words. Nothing measured is a failure too, or a missing build would pass. */
function over({ api, script, pages }) {
  const found = [];
  for (const [app, limit] of Object.entries(LIVE || (args.only && args.only !== "script") ? {} : LIMITS.script_kb)) {
    if (!script[app]) found.push(`${app}: no build to measure`);
    else if (script[app].first > limit) found.push(`${app}: the first script is ${script[app].first} KB, over ${limit} KB`);
  }
  for (const p of pages) if (p.lcp_ms > LIMITS.lcp_ms) found.push(`${p.name}: the main content took ${p.lcp_ms} ms, over ${LIMITS.lcp_ms} ms`);
  for (const r of api.requests) {
    if (r.status >= 500) found.push(`${r.name}: answered ${r.status}`);
    else if (r.first_ms > LIMITS.first_ms) found.push(`${r.name}: the first request took ${r.first_ms} ms, over ${LIMITS.first_ms} ms`);
  }
  return found;
}

/** The same figures on the page of a GitHub run. */
function summary({ api, script, pages }, found) {
  const table = (head, rows) => (rows.length ? [`| ${head.join(" | ")} |`, `|${" --- |".repeat(head.length)}`, ...rows.map((r) => `| ${r.join(" | ")} |`), ""] : []);
  return [
    found.length ? `**Over the limit**\n\n${found.map((f) => `- ${f}`).join("\n")}\n` : "Everything is within its limit.\n",
    ...table(["App", "First script, KB", "All, KB"], Object.entries(script).map(([app, s]) => [app, s.first, s.all])),
    ...table(["Page", "Main content, ms"], pages.map((p) => [p.name, p.lcp_ms])),
    ...table(["Service", "First request, ms", "Median, ms", "95th percentile, ms"], api.requests.map((r) => [r.name, r.first_ms, r.p50_ms, r.p95_ms])),
  ].join("\n");
}

const wants = (part) => !args.only || args.only === part;
const result = { target: args.target, at: new Date().toISOString(), api: wants("api") ? await api() : { signed_in: false, requests: [] }, script: !LIVE && wants("script") ? script() : {}, pages: wants("pages") ? await pages() : [] };
if (args.out) writeFileSync(args.out, JSON.stringify(result, null, 2) + "\n");
if (Object.keys(result.script).length) {
  console.log("\nFirst script, compressed, KB");
  console.table(result.script);
}
if (result.pages.length) {
  console.log("\nLargest contentful paint on a mid-range phone over 4G, ms (target: under 2500)");
  console.table(Object.fromEntries(result.pages.map((p) => [p.name, { median: p.lcp_ms, runs: p.runs.join(", ") }])));
}
if (result.api.requests.length) {
  console.log(`\nServices through the gateway, ms${result.api.signed_in ? "" : " (no session, so most answer 401)"}`);
  console.table(Object.fromEntries(result.api.requests.map(({ name, ...r }) => [name, r])));
}
const found = over(result);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary(result, found));
if (args.check && found.length) {
  console.error(`\nOver the limit:\n${found.map((f) => `- ${f}`).join("\n")}`);
  process.exitCode = 1;
}
