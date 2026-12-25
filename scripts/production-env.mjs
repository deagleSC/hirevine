// Builds the production environment variables for every Vercel project, and optionally pushes them.
//
//   node scripts/production-env.mjs            # writes .vercel-env.production.json (never committed)
//   VERCEL_TOKEN=... node scripts/production-env.mjs --push [--only identity,listing]
//
// Inputs live in .env.production (gitignored, mode 600). Fill in the values you get from Supabase,
// Inngest and the model provider; the script generates everything else on its first run (each
// service's database password and Ed25519 signing key, identity's access-token key, the interview
// agent secret) and writes it back to .env.production, so later runs keep the same keys. Lose that
// file and a re-run makes new keys: push all of them together, then re-run `hirevine-migrate` with
// the new DB_PASSWORD_* values.
//
// The services' public keys are written to infra/production/public-keys.json, which is committed: a
// new service's trust list can be built from it without the private keys.
//
// Services call each other at https://hirevine-<service>.vercel.app; browsers reach the API through
// each app's own origin (apps/*/vercel.json rewrites /v1/* to the gateway), so refresh cookies stay
// first-party.
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const inputPath = new URL(".env.production", root);
const outPath = new URL(".vercel-env.production.json", root);
const pubPath = new URL("infra/production/public-keys.json", root);
const TEAM_ID = process.env.VERCEL_TEAM_ID || "team_POS8E6TthpQoIWBN4USXpkGw";

const SERVICES = ["identity", "template", "listing", "builder", "application", "screening", "notification",
  "plan", "admin", "assessment", "interview", "outcome", "analytics"];
const url = (name) => `https://hirevine-${name}.vercel.app`;
const GATEWAY = url("gateway");
const APPS = { manager: url("manager"), candidate: url("candidate"), admin: url("admin-app"), marketing: "https://hirevine.vercel.app" };

// Who may call whom with a service token (the callee lists the caller's public key). Every service
// trusts admin: its Jobs page reads and retries each service's failed background work.
// Keep in step with scripts/setup-env.mjs.
const TRUSTS = {
  identity: ["application", "screening", "listing"],
  template: [],
  listing: ["builder", "application", "screening", "notification", "assessment", "interview", "outcome", "analytics"],
  builder: ["listing"],
  application: ["builder", "outcome"],
  screening: ["application", "interview", "outcome"],
  notification: [],
  plan: ["listing", "application", "builder", "screening", "assessment", "interview", "outcome"],
  admin: [],
  assessment: ["outcome"],
  interview: ["outcome"],
  outcome: ["analytics"],
  analytics: [],
};
const AI = new Set(["builder", "screening", "assessment", "interview", "outcome"]);
const STORAGE = new Set(["screening", "assessment"]);
const USES_PLAN = new Set(["listing", "application", "builder", "screening", "assessment", "interview", "outcome"]);
// <SERVICE>_<CALLEE>_URL settings each service reads (its config.py), besides PLAN_URL.
const CALLS = {
  listing: ["builder", "identity"],
  builder: ["listing", "application"],
  application: ["listing", "screening", "identity"],
  screening: ["listing", "identity"],
  notification: ["listing"],
  admin: ["identity", "listing", "plan"],
  assessment: ["listing"],
  interview: ["listing", "screening"],
  outcome: ["listing", "application", "screening", "assessment", "interview"],
  analytics: ["listing", "outcome"],
};

const REQUIRED = [
  ["SUPABASE_PROJECT_REF", "the project id in your Supabase URL"],
  ["SUPABASE_POOLER_HOST", "host of the Transaction pooler string, e.g. aws-1-ap-south-1.pooler.supabase.com"],
  ["SUPABASE_SERVICE_ROLE_KEY", "Project Settings → API Keys → service_role / secret key"],
  ["OPENROUTER_API_KEY", "openrouter.ai → Keys"],
];

// Optional, for the admin service only: what its Observability page reads the vendors with.
const VENDOR_KEYS = ["ADMIN_VENDOR_VERCEL_TOKEN", "ADMIN_VENDOR_INNGEST_API_KEY", "ADMIN_VENDOR_SENTRY_TOKEN",
  "ADMIN_VENDOR_SENTRY_ORG", "ADMIN_VENDOR_GITHUB_TOKEN"];
// Optional, for the admin service only: the marketing site's Google Analytics figures.
const SITE_KEYS = ["ADMIN_GA_PROPERTY_ID", "ADMIN_GA_CREDENTIALS"];

function parse(text) {
  const out = {};
  for (const line of text.split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].startsWith('"') ? JSON.parse(m[2]) : m[2];
  }
  return out;
}
const q = (s) => (/[\s"#\n]/.test(s) ? JSON.stringify(s) : s);

const input = existsSync(inputPath) ? parse(readFileSync(inputPath, "utf8")) : {};
const missing = REQUIRED.filter(([k]) => !input[k]);
if (missing.length) {
  if (!existsSync(inputPath)) {
    const template = ["# Production inputs for scripts/production-env.mjs. Never commit this file.",
      ...REQUIRED.map(([k, hint]) => `# ${hint}\n${k}=`), "", "# Optional",
      "# Leave both unset when the Inngest Vercel integration manages them.",
      "# INNGEST_EVENT_KEY=", "# INNGEST_SIGNING_KEY=",
      "MODEL_DEFAULT=openai/gpt-oss-120b,openai/gpt-oss-20b", "STORAGE_BUCKET=hirevine-files",
      "# LIVEKIT_URL=wss://your-project.livekit.cloud", "# LIVEKIT_API_KEY=", "# LIVEKIT_API_SECRET=",
      "# ASSESSMENT_GITHUB_TOKEN=", "# SENTRY_DSN=",
      "# For live figures on the admin app's Observability page (docs/engineering/observability.md)",
      ...VENDOR_KEYS.map((k) => `# ${k}=`),
      "# For the admin app's Site visits page (docs/engineering/site-analytics.md). The credentials are the key file on one line.",
      ...SITE_KEYS.map((k) => `# ${k}=`),
      "# Rupees per million tokens, for budgets and cost per candidate: {\"openai/gpt-oss-120b\": [14, 34]}",
      "# MODEL_PRICES=", "# MODEL_PRICE_DEFAULT=10,40", ""].join("\n");
    writeFileSync(inputPath, template, { mode: 0o600 });
    console.error("wrote .env.production: fill in the empty values and run again");
  } else {
    console.error(`missing in .env.production: ${missing.map(([k]) => k).join(", ")}`);
  }
  process.exit(1);
}

// Generated secrets: made once, then kept in .env.production.
const generated = [];
const keep = (key, make) => {
  if (!input[key]) {
    input[key] = make();
    generated.push(key);
  }
  return input[key];
};
const ed25519 = () => generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const publicOf = (priv) => createPublicKey(createPrivateKey(priv)).export({ type: "spki", format: "pem" }).toString();

const env = (name) => name.toUpperCase();
const signing = {};
const passwords = {};
for (const s of SERVICES) {
  signing[s] = keep(`${env(s)}_SERVICE_SIGNING_KEY`, ed25519);
  passwords[s] = keep(`DB_PASSWORD_${env(s)}`, () => randomBytes(24).toString("hex"));
}
const identityJwtKey = keep("IDENTITY_JWT_PRIVATE_KEY", ed25519);
const agentSecret = keep("INTERVIEW_AGENT_TOKEN_SECRET", () => randomBytes(32).toString("hex"));
const storageSecret = keep("STORAGE_SIGNING_SECRET", () => randomBytes(32).toString("hex"));
if (generated.length) {
  const text = readFileSync(inputPath, "utf8").trimEnd();
  const lines = generated.map((k) => `${k}=${q(input[k])}`).join("\n");
  writeFileSync(inputPath, `${text}\n\n# Generated by scripts/production-env.mjs: keep these.\n${lines}\n`, { mode: 0o600 });
}

const pub = Object.fromEntries(SERVICES.map((s) => [s, publicOf(signing[s])]));
mkdirSync(new URL("infra/production/", root), { recursive: true });
writeFileSync(pubPath, `${JSON.stringify({ identity_jwt: publicOf(identityJwtKey), services: pub }, null, 2)}\n`);

// ---- per project ---------------------------------------------------------------------------------
const ref = input.SUPABASE_PROJECT_REF;
const host = input.SUPABASE_POOLER_HOST;
const modelDefault = input.MODEL_DEFAULT || "openai/gpt-oss-120b,openai/gpt-oss-20b";
const cors = [APPS.manager, APPS.candidate, APPS.admin].join(",");
const projects = {};

for (const s of SERVICES) {
  const P = env(s);
  const v = {
    APP_ENV: "production",
    [`${P}_DATABASE_URL`]: `postgresql://svc_${s}.${ref}:${passwords[s]}@${host}:6543/postgres`,
    JWKS_URL: `${url("identity")}/v1/identity/jwks.json`,
    CORS_ORIGINS: cors,
    EVENT_DISPATCHER: "inngest",
    INNGEST_DEV: "false",
    INNGEST_SERVE_ORIGIN: url(s),
    [`${P}_SERVICE_SIGNING_KEY`]: signing[s],
    [`${P}_SERVICE_TRUSTED_KEYS`]: JSON.stringify(Object.fromEntries(
      [...TRUSTS[s], ...(s === "admin" ? [] : ["admin"])].map((c) => [c, pub[c]]))),
  };
  // The Inngest Vercel integration sets INNGEST_EVENT_KEY and INNGEST_SIGNING_KEY itself; set them here only
  // without it. INNGEST_SERVE_ORIGIN makes Inngest call the public production domain, not the protected
  // per-deployment URL.
  if (input.INNGEST_EVENT_KEY) v.INNGEST_EVENT_KEY = input.INNGEST_EVENT_KEY;
  if (input.INNGEST_SIGNING_KEY) v.INNGEST_SIGNING_KEY = input.INNGEST_SIGNING_KEY;
  for (const callee of CALLS[s] ?? []) v[`${P}_${env(callee)}_URL`] = url(callee);
  if (USES_PLAN.has(s)) v[`${P}_PLAN_URL`] = url("plan");
  if (s === "identity") {
    v.IDENTITY_JWT_PRIVATE_KEY = identityJwtKey;
    v.IDENTITY_JWT_KID = input.IDENTITY_JWT_KID || "prod-1";
  }
  if (s === "admin") {
    v.ADMIN_JOB_SERVICES = SERVICES.filter((x) => !["admin", "template"].includes(x)).map((x) => `${x}=${url(x)}`).join(",");
  }
  if (s === "admin") for (const k of [...VENDOR_KEYS, ...SITE_KEYS]) if (input[k]) v[k] = input[k];
  if (s === "interview") {
    v.INTERVIEW_AGENT_API_URL = GATEWAY;
    v.INTERVIEW_AGENT_TOKEN_SECRET = agentSecret;
    for (const k of ["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"]) if (input[k]) v[k] = input[k];
  }
  if (s === "assessment" && input.ASSESSMENT_GITHUB_TOKEN) v.ASSESSMENT_GITHUB_TOKEN = input.ASSESSMENT_GITHUB_TOKEN;
  if (AI.has(s)) {
    v.MODEL_PROVIDER = input.MODEL_PROVIDER || "openrouter";
    v.MODEL_DEFAULT = modelDefault;
    v.OPENROUTER_API_KEY = input.OPENROUTER_API_KEY;
  }
  if (STORAGE.has(s)) {
    v.STORAGE_BACKEND = "supabase";
    v.STORAGE_BUCKET = input.STORAGE_BUCKET || "hirevine-files";
    v.STORAGE_SIGNING_SECRET = storageSecret;
    v.SUPABASE_URL = `https://${ref}.supabase.co`;
    v.SUPABASE_SERVICE_ROLE_KEY = input.SUPABASE_SERVICE_ROLE_KEY;
  }
  // The plan service's budgets and analytics' cost per candidate price model calls the same way.
  if (s === "plan" || s === "analytics") {
    if (input.MODEL_PRICES) v[`${P}_MODEL_PRICES`] = input.MODEL_PRICES;
    if (input.MODEL_PRICE_DEFAULT) v[`${P}_MODEL_PRICE_DEFAULT`] = input.MODEL_PRICE_DEFAULT;
  }
  if (input.SENTRY_DSN) v.SENTRY_DSN = input.SENTRY_DSN;
  projects[`hirevine-${s}`] = v;
}

projects["hirevine-gateway"] = Object.fromEntries(SERVICES.map((s) => [`${env(s)}_URL`, url(s)]));
for (const project of ["hirevine-manager", "hirevine-candidate", "hirevine-admin-app"]) {
  // VITE_API_URL stays unset: the app calls /v1/* on its own origin, rewritten to the gateway.
  projects[project] = {
    VITE_MANAGER_URL: APPS.manager,
    VITE_CANDIDATE_URL: APPS.candidate,
    VITE_ADMIN_URL: APPS.admin,
    VITE_MARKETING_URL: APPS.marketing,
    ...(input.SENTRY_DSN_WEB ? { VITE_SENTRY_DSN: input.SENTRY_DSN_WEB } : {}),
  };
}

// Anything that grants access is stored as a Vercel "sensitive" variable (write-only after saving).
const SECRET = /(_KEY|_SECRET|_PASSWORD|_DATABASE_URL|_TOKEN|SIGNING_KEY|PRIVATE_KEY)$/;
const typed = Object.fromEntries(Object.entries(projects).map(([p, vars]) => [p, Object.entries(vars).map(
  ([key, value]) => ({ key, value, type: SECRET.test(key) && !key.endsWith("TRUSTED_KEYS") ? "sensitive" : "plain",
    target: ["production"] }))]));
writeFileSync(outPath, JSON.stringify(typed, null, 2), { mode: 0o600 });
console.log(`wrote .vercel-env.production.json for ${Object.keys(typed).length} projects` +
  (generated.length ? ` (generated ${generated.length} new secrets into .env.production)` : ""));

// ---- push ----------------------------------------------------------------------------------------
if (process.argv.includes("--push")) {
  const token = process.env.VERCEL_TOKEN;
  if (!token) {
    console.error("set VERCEL_TOKEN to push");
    process.exit(1);
  }
  const onlyArg = process.argv[process.argv.indexOf("--only") + 1];
  const only = process.argv.includes("--only") ? new Set(onlyArg.split(",").map((s) => `hirevine-${s}`)) : null;
  for (const [project, vars] of Object.entries(typed)) {
    if (only && !only.has(project)) continue;
    const res = await fetch(`https://api.vercel.com/v10/projects/${project}/env?upsert=true&teamId=${TEAM_ID}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(vars),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.failed?.length) {
      console.error(`${project}: ${res.status} ${JSON.stringify(body.error ?? body.failed)}`);
      process.exitCode = 1;
    } else {
      console.log(`${project}: ${vars.length} variables`);
    }
  }
}
