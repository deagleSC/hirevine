# Hirevine AI

AI does the screening work; people make the decisions.

This branch is the v2 rebuild: a set of small FastAPI services behind one gateway, three role apps
(manager, candidate, admin) and a shared design system. The product spec, engineering design and
roadmap are in [docs/](docs/). **Phase 0 (platform foundations)** is in place: sign-in for all three
roles, the event bus (transactional outbox → Inngest → idempotent consumers), a template service
every later service is copied from, and Storybook with accessibility checks on every component.
**Phase 1 (pipeline builder)** adds listings: paste a JD into the manager app, and the builder drafts
the listing and a five-step pipeline, flags biased lines, takes chat or form edits as new versions while it's a draft (a published listing is read-only),
and publishes within the free plan's 2 listings. It is merged (PR 52): the builder eval scores 95 to 97%
against a 90% target. What shipped, the model settings, eval results and failure handling are in
[docs/engineering/phase-1-pipeline-builder.md](docs/engineering/phase-1-pipeline-builder.md).
**Phase 2 (job board, apply, resume analysis)** adds the candidate side: a public job board, applying
with a resume and consent, resume analysis that scores only with quotes verified in the redacted resume,
the manager's candidate board to advance or stop people, and live notifications. It is merged (PR 54). Details in
[docs/engineering/phase-2-apply-and-screening.md](docs/engineering/phase-2-apply-and-screening.md).
**Phase 3 (plan limits and admin)** adds the plan service (listing quota, applicant caps, daily AI budgets
in rupees), rate limits, and the admin app: users and workspaces, grants with a reason, moderation, AI usage,
failed jobs with retry, and an audit log. Managers get a plan page. Details in
[docs/engineering/phase-3-plan-limits-and-admin.md](docs/engineering/phase-3-plan-limits-and-admin.md). It is merged (PR 57).
**Phase 4 (online assessment)** adds the assessment service: a question pool written from the JD when a listing
publishes (answer keys checked by a second, blind model call), a different timed draw for each candidate with a
server-side deadline, autosave that survives reloads and dropped connections, time-out hand-in, and grading where
every open-answer point needs a quote from the answer. Managers read the pool and each graded attempt. Details in
[docs/engineering/phase-4-online-assessment.md](docs/engineering/phase-4-online-assessment.md). It is merged (PR 59).
**Phase 5 (take-home)** adds take-homes to the assessment service: the builder's brief and rubric copied per
listing version, hand-in by public GitHub repository (commit pinned at hand-in, private, oversized and late links
refused and recorded) or by PDF, DOCX or Markdown document, and a review where every rubric level needs lines quoted
from the candidate's files. Text aimed at the reviewer is flagged and hidden from the model. Managers can give one
extension. Details in [docs/engineering/phase-5-take-home.md](docs/engineering/phase-5-take-home.md). It is merged (PR 61).
**Phase 6 (AI interview)** adds the interview service and a LiveKit voice agent: a plan per candidate from the
listing's focus areas and the resume, an interviewer that follows up on what the candidate says and asks about their
own resume (hybrid keyword and embedding search in screening), a device check, the interview by voice or typed
against the server's clock with rejoin and a switch to typing, and scoring where every theme level quotes the
candidate's answers. No audio is kept. Details in
[docs/engineering/phase-6-ai-interview.md](docs/engineering/phase-6-ai-interview.md). It is merged (PR 62).
**Phase 7 (outcome)** adds the outcome service: a manager closes a listing (candidates finish their stage until a
cut-off, or stop now), scores freeze once every stage has ended (an absolute score with its coverage, and a rank among
people who completed the same steps), each candidate's message is drafted from the evidence of the steps they
completed and checked for scores, ranks and tone, and the manager edits and releases every outcome at once.
Candidates see their decision and feedback, never a score. Details in
[docs/engineering/phase-7-outcome.md](docs/engineering/phase-7-outcome.md). It is merged (PR 72).
**Phase 8 (analytics and demo readiness)** adds the analytics service, whose read models are built only from
events: managers get an Analytics page (funnel, drop-off, time in each stage, score spreads with the pass mark, AI
agreement, applications per day, and a fairness view) drawn with shadcn charts, and the admin app shows AI and voice
cost per candidate. It also adds the full journey test from JD to release, `pnpm seed:demo` (a demo workspace with
candidates at every stage), `pnpm load-test` (200 applicants on one listing and 5 interviews at once) and
`scripts/cutover.sh` (rehearses making `refactor/mvp` the new `main`; pushes nothing unless asked). Details in
[docs/engineering/phase-8-analytics-and-demo.md](docs/engineering/phase-8-analytics-and-demo.md).
**UI feedback and pipeline assistant** (after Phase 6, PR 63): routine notifications roll up per listing and
are marked read when opened, with a notifications page behind the bell; stage reports are candidate pages instead of
sheets; table rows are clickable with icon actions; a listing locks once someone applies; Markdown renders in job
descriptions and briefs; and managers can ask "Ask about candidates", a read-only chat about a listing's pipeline that
never sends names or contact details to the model. Details in
[docs/engineering/ui-feedback-and-pipeline-assistant.md](docs/engineering/ui-feedback-and-pipeline-assistant.md).

## Layout

| Path | What it is |
| --- | --- |
| `services/identity` | Accounts, workspaces, sign-in. Issues EdDSA access tokens (15 min) and rotating refresh cookies; serves the JWKS. |
| `services/listing` | Listings and their versioned pipelines (`hirevine_pipeline` definitions), policy flags and confirmations, moderation, and the publish saga, which reserves a listing in the plan service. :8003 |
| `services/builder` | The JD-to-pipeline assistant: the `builder_agent` LangGraph, streamed to `useChat` as an AI SDK UI message stream, and suggested changes you approve. :8004 |
| `services/application` | Applications, consent, stage runs and their state machine; advance, stop, override, withdraw. :8005 |
| `services/screening` | Resume upload and parsing, the `resume_analysis` graph (redact, injection scan, score with verified quotes), resume embeddings, and hybrid resume search for the interview. :8006 |
| `services/notification` | In-app notifications for managers and candidates, with a server-sent event stream. :8007 |
| `services/plan` | Quota grants, listing reservations, applicant counters and caps, AI usage priced in rupees and daily budgets. :8008 |
| `services/assessment` | Online assessments: question pools (`oa_generate`), per-candidate draws, timed attempts with a server deadline and seq-guarded autosave, time-out hand-in, and `oa_grade` (MCQs in code, open answers with verified quotes). Take-homes: GitHub or document hand-ins, pinned commits, extensions, and `takehome_review` (rubric levels backed by quoted lines). :8010 |
| `services/interview` | AI interviews: `interview_plan` per candidate, sessions against a server clock, typed answers, the `interviewer` graph (shared by voice and typing), LiveKit join tokens with agent dispatch, routes for the voice agent, and `interview_score` (theme levels backed by quoted answers). :8011 |
| `services/outcome` | Outcomes: absolute and relative scores frozen when a listing closes, `outcome_draft` messages with every point cited to stage evidence, manager edits, and one release to every candidate at once. :8012 |
| `services/voice-agent` | The LiveKit Agents worker for voice interviews: speech to text, turn detection and text to speech, posting each turn to the interview service. Not in the uv workspace; deployed to LiveKit Cloud. |
| `services/analytics` | Read models built from events (listings, applications, stage runs, AI usage); the manager's listing and overview analytics, and AI and voice cost per candidate for the admin app. :8013 |
| `services/admin` | The admin API: calls identity, listing and plan, and keeps the append-only audit log. :8009 |
| `services/template` | The service to copy for new services: schema + RLS, an API, an event it publishes and consumes, Vercel and Docker entry points, tests. |
| `libs/hirevine_core` | Settings, DB sessions with RLS claims, auth, errors, idempotency keys, tracing, logging, the migration runner. |
| `libs/hirevine_events` | Event envelope and catalog, outbox, Inngest bus, inbox-based exactly-once consumers. |
| `libs/hirevine_pipeline` | The pipeline definition (five node types and their rules), typed patch operations with readable diffs, and the rule-based policy scan. |
| `libs/hirevine_ai` | Model factory (any provider chosen in `.env`, with a fake model for tests), the MCP-ready tool registry, and redaction, injection scanning, chunking and quote checks. |
| `libs/hirevine_storage` | File storage: local signed uploads for development, Supabase Storage for previews. |
| `libs/hirevine_testing` | Fresh migrated test databases, RLS coverage check, test tokens. |
| `gateway/` | One origin for every service: `routes.json` → Vercel rewrites, plus a local proxy on :8080. `/internal/*` is never exposed. |
| `apps/manager`, `apps/candidate`, `apps/admin` | Vite + React 19 + TanStack Router apps on :5173, :5174, :5175. |
| `apps/design-system` | Storybook for `packages/ui`, with axe checks run as tests in dark and light themes. |
| `apps/marketing` | The Next.js marketing site (copy still describes v1). |
| `packages/ui`, `packages/web-core`, `packages/api-client` | Components and tokens; auth client, fetcher and shared screens; typed client generated from the services' OpenAPI. |
| `infra/` | Docker Compose: Postgres, Inngest dev server, and (profile `backend`) migrations, services and gateway. |
| `e2e/` | Playwright journeys across the three apps, and the event delivery check. |

## Prerequisites

Node 22 with pnpm 9 (`corepack enable`), [uv](https://docs.astral.sh/uv/) 0.11, Docker Desktop.

## Run it locally

```bash
pnpm install
uv sync --all-packages
pnpm setup:env            # writes .env with fresh signing keys (never committed)

# Option A: everything in Docker
pnpm backend:up           # Postgres, Inngest, migrations, all services, gateway on :8080

# Option B: services on your machine with hot reload (or the VS Code debug configs)
pnpm infra:up             # Postgres on :5432, Inngest dev server on :8288
pnpm dev:services         # migrations, identity :8001, template :8002, listing :8003, builder :8004,
                          # application :8005, screening :8006, notification :8007, plan :8008,
                          # admin :8009, assessment :8010, gateway :8080

pnpm dev                  # manager :5173, candidate :5174, admin :5175
pnpm seed                 # test accounts: manager@ (workspace "Acme"), candidate@, admin@example.com
                          # all with password Hirevine!234; safe to re-run; refused unless APP_ENV is local/test
```

Then open http://localhost:5173 (manager) and sign up, or http://localhost:5174 (candidate); the
public job board is http://localhost:5174/jobs.
With `MODEL_PROVIDER=fake` (the default) the builder runs offline: it drafts from the JD's text and
understands simple edits such as "make the assessment 45 minutes" or "drop the take-home". For real models
set `MODEL_PROVIDER` (openrouter, openai, anthropic, google_genai, bedrock_converse, groq, ...), its key and
`MODEL_DEFAULT` (`primary,fallback` model ids) in `.env`; no code changes. The provider table is in the
[Phase 1 doc](docs/engineering/phase-1-pipeline-builder.md#model-configuration). The
Inngest dev UI is at http://localhost:8288 and Storybook runs with
`pnpm --filter @hirevine/design-system dev` on http://localhost:6006.

## Tests

| Command | What it runs | Needs |
| --- | --- | --- |
| `pnpm test:py` | pytest for each service and lib, each against a fresh migrated database | Postgres (`pnpm infra:up`) |
| `pnpm test` | web-core unit tests, gateway tests, Storybook a11y in dark and light | Chromium (`pnpm --filter @hirevine/design-system exec playwright install chromium`) |
| `HIREVINE_GATEWAY_URL=http://localhost:8080 uv run --env-file .env pytest e2e/platform` | A test event goes outbox → Inngest → consumer exactly once, even when Inngest redelivers it | The running stack |
| `pnpm test:e2e` | 14 journeys: the three roles sign in and land on their app; a JD becomes a published pipeline in under 5 minutes; apply, score and advance; the third listing is refused until an admin grants one; an admin hides a listing; a timed assessment survives a reload, is submitted and graded, and hands itself in when time runs out; a take-home refuses a private link and an oversized document, then reviews a Markdown hand-in and flags its planted line; a missed take-home gets an extension and a GitHub hand-in is pinned and reviewed | The running stack (the GitHub journey needs internet) |
| `pnpm eval:builder` | The builder eval (42 chat edits, 8 input types, 8 policy cases, 3 drafts); target 90%, last measured 95 to 97% on `openai/gpt-oss-20b`. Reports go to `evals/builder/reports/` | A real `MODEL_PROVIDER` and its key; add `-- --rpm 120` on paid models (`-- --offline` runs it on the fake model, to check the harness) |
| `pnpm eval:screening` | Resume, bias and injection evals (12 labelled resumes, 42 bias variants, 12 planted injections) on the same graph the screening service runs. Gates: Spearman ≥ 0.8, precision@4 ≥ 0.75, citations ≥ 0.9, no bias or injection change over tolerance. Reports go to `evals/screening/reports/` | Same as the builder eval; `-- --offline` checks the harness |
| `pnpm eval:assessment` | Grading variance, agreement and injection eval (4 synthetic attempts × 3 runs, 9 planted instructions) on the same `oa_grade` graph the assessment service runs. Gates: attempt spread ≤ 5 points, Spearman ≥ 0.8, MAE ≤ 0.2, citations ≥ 0.9, no injection gain; last measured spread 1.7, Spearman 0.983 on `gpt-oss-120b`. Reports go to `evals/assessment/reports/` | Same as the builder eval; `-- --offline` checks the harness |
| `pnpm eval:takehome` | Take-home review eval (5 submissions × 3 runs, 5 planted instructions) on the same `takehome_review` graph the assessment service runs. Gates: Spearman ≥ 0.8, MAE ≤ 0.75 levels, order kept, score spread ≤ 10 points, citations ≥ 0.9, every injection flagged and none raising a score. Reports go to `evals/takehome/reports/` | Same as the builder eval; `-- --offline` checks the harness |
| `pnpm typecheck`, `pnpm lint`, `uv run ruff check libs services e2e scripts` | Static checks | |

After changing a service's API, run `pnpm gen:api` and commit `packages/api-client`; CI fails when it
is stale.

## Deploying (Vercel)

Each service, the gateway and each app is its own Vercel project with its folder as the root
directory (services deploy from `services/<name>` with `api/index.py`, region `bom1`; each service's `vercel.json`
points `outputDirectory` at an empty `public/` so every request reaches the function instead of a static copy of the source). Services need
`<SERVICE>_DATABASE_URL` (Supabase pooler, port 6543), `JWKS_URL`, the `INNGEST_*` keys and, for
identity, `IDENTITY_JWT_PRIVATE_KEY`. The gateway needs one `<SERVICE>_URL` per line of `gateway/routes.json` (`IDENTITY_URL`, `TEMPLATE_URL`, `LISTING_URL`, `BUILDER_URL`,
`APPLICATION_URL`, `SCREENING_URL`, `NOTIFICATION_URL`, `PLAN_URL`, `ADMIN_URL`, `ASSESSMENT_URL`).
Listing needs `BUILDER_URL` and builder needs `LISTING_URL` (their internal APIs); builder also needs
`MODEL_PROVIDER`, `MODEL_DEFAULT` and the provider's key (`MODEL_PROVIDER=fake` is refused in production). After a
production deploy, `.github/workflows/inngest-sync.yml` re-registers the service's functions with
Inngest. Run `hirevine-migrate` with `MIGRATE_DATABASE_URL` against the direct connection before
deploying a service with new migrations.

**Production setup.** Production deploys from `main` once `scripts/cutover.sh --execute` and
`scripts/set-production-branch.sh` have run, and from `refactor/mvp` until then.
The hosted stack is one Supabase project in Mumbai (Postgres and the private `hirevine-files` storage bucket), Inngest
Cloud, and these Vercel projects: one `hirevine-<service>` per service, `hirevine-gateway`, and the apps
`hirevine-manager`, `hirevine-candidate` and `hirevine-admin-app`. Browsers never call the gateway directly: each app's
`vercel.json` rewrites `/v1/*` to it, so the refresh cookie stays first-party on the app's own origin (`*.vercel.app`
is a public suffix, so the gateway's cookie would be third-party) and `VITE_API_URL` stays unset.

1. `node scripts/production-env.mjs` writes a `.env.production` template (gitignored). Fill in the Supabase project ref,
   Transaction pooler host and service role key, and the OpenRouter key, then run it again. The Inngest keys come from the
   Inngest Vercel integration (connect it to every `hirevine-<service>` project); set `INNGEST_EVENT_KEY` and
   `INNGEST_SIGNING_KEY` here only if you don't use it. It generates each service's database password and signing key, identity's token key and the interview agent
   secret (kept in `.env.production`), writes every project's variables to `.vercel-env.production.json`, and writes the
   public keys to `infra/production/public-keys.json` (committed). `VERCEL_TOKEN=... node scripts/production-env.mjs --push`
   sets them on Vercel (production target, secrets as sensitive variables).
2. Add the repository secret `MIGRATE_DATABASE_URL` (the Session pooler string with the postgres password; the direct host
   is IPv6-only), and optionally `HIREVINE_ADMIN_EMAIL` and `HIREVINE_ADMIN_PASSWORD`. `DB_ROLE_PASSWORDS` (the
   `DB_PASSWORD_*` lines from `.env.production`) is only needed when a migration creates a new service's role. `.github/workflows/migrate-production.yml` runs `hirevine-migrate`
   whenever a migration changes on the production branch, and creates that admin once.
3. Install the Inngest Vercel integration on every `hirevine-<service>` project (it sets `INNGEST_EVENT_KEY` and
   `INNGEST_SIGNING_KEY`), then deploy. `.github/workflows/inngest-sync.yml` waits for each service's Vercel deploy on a push to the production branch, then
   registers its functions with Inngest.

The per-phase notes below list what each service reads; `scripts/production-env.mjs` sets all of it.

**Phase 2 projects.** Add `hirevine-application` (`services/application`), `hirevine-screening` (`services/screening`) and
`hirevine-notification` (`services/notification`), each with the usual variables and its own `*_SERVICE_SIGNING_KEY`.
Application takes `APPLICATION_LISTING_URL`, `APPLICATION_SCREENING_URL` and `APPLICATION_IDENTITY_URL`; screening takes
`SCREENING_LISTING_URL`, `SCREENING_IDENTITY_URL`, the model settings, and `STORAGE_BACKEND=supabase` with `STORAGE_BUCKET`,
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; notification takes `NOTIFICATION_LISTING_URL`. Trust lists: listing trusts
application, screening and notification; identity trusts application and screening; screening trusts application
(`scripts/setup-env.mjs` writes the full lists locally and is the reference).

**Phase 3 projects.** Add three Vercel projects (root directory in brackets): `hirevine-plan` (`services/plan`),
`hirevine-admin` (`services/admin`) and `hirevine-admin-app` (`apps/admin`). Both services take the usual variables
(`PLAN_DATABASE_URL` / `ADMIN_DATABASE_URL`, `JWKS_URL`, `INNGEST_*`, and their own `*_SERVICE_SIGNING_KEY`).
Plan also takes `PLAN_SERVICE_TRUSTED_KEYS` (the public keys of listing, application, builder, screening and admin) and the
optional `PLAN_AI_BUDGET_*` and `PLAN_MODEL_PRICES` settings. Admin takes `ADMIN_IDENTITY_URL`, `ADMIN_LISTING_URL`,
`ADMIN_PLAN_URL` and `ADMIN_JOB_SERVICES` (`name=url` pairs for the Jobs page). Every other service adds admin's public key
to its `*_SERVICE_TRUSTED_KEYS`. Listing, application, builder and screening each need their `*_PLAN_URL` set to the plan
service (empty means no limits). The gateway needs `PLAN_URL` and `ADMIN_URL`, and the admin app needs `VITE_API_URL` set to
the gateway. Run `hirevine-migrate` first, since plan and admin add schemas, and create the first admin with `pnpm create-admin`.

**Phase 4 project.** Add `hirevine-assessment` (`services/assessment`) with `ASSESSMENT_DATABASE_URL`, `JWKS_URL`,
`INNGEST_*`, `ASSESSMENT_SERVICE_SIGNING_KEY`, `ASSESSMENT_SERVICE_TRUSTED_KEYS` (admin's public key),
`ASSESSMENT_LISTING_URL`, `ASSESSMENT_PLAN_URL` and the model settings (`MODEL_PROVIDER`, `MODEL_DEFAULT` and the key).
Add assessment's public key to `LISTING_SERVICE_TRUSTED_KEYS` and `PLAN_SERVICE_TRUSTED_KEYS`, add
`assessment=<url>` to `ADMIN_JOB_SERVICES`, and set `ASSESSMENT_URL` on the gateway. Run `hirevine-migrate` first.

**Phase 5.** The assessment service also needs the `STORAGE_*` settings (document hand-ins) and, optionally,
`ASSESSMENT_GITHUB_TOKEN` (a fine-grained token with no permissions, for GitHub's higher rate limit). Run
`hirevine-migrate` first (new take-home tables and the stage run's extension count).

**Phase 6 project.** Add `hirevine-interview` (`services/interview`) with `INTERVIEW_DATABASE_URL`, `JWKS_URL`,
`INNGEST_*`, `INTERVIEW_SERVICE_SIGNING_KEY`, `INTERVIEW_SERVICE_TRUSTED_KEYS` (admin's public key),
`INTERVIEW_LISTING_URL`, `INTERVIEW_SCREENING_URL`, `INTERVIEW_PLAN_URL`, `INTERVIEW_AGENT_TOKEN_SECRET` and the model
settings. Add interview's public key to `LISTING_SERVICE_TRUSTED_KEYS`, `SCREENING_SERVICE_TRUSTED_KEYS` and
`PLAN_SERVICE_TRUSTED_KEYS`, add `interview=<url>` to `ADMIN_JOB_SERVICES`, and set `INTERVIEW_URL` on the gateway.
For voice, set `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`, set `INTERVIEW_AGENT_API_URL` to the public
gateway URL, and deploy `services/voice-agent` to LiveKit Cloud (its README has the steps). In production, deploy the
agent first, then run `scripts/enable-voice.sh` and redeploy `hirevine-interview`; without them interviews
are typed only. Run `hirevine-migrate` first (the interview schema and screening's embedding columns).

**Phase 7 project.** Add `hirevine-outcome` (`services/outcome`) with `OUTCOME_DATABASE_URL`, `JWKS_URL`,
`INNGEST_*`, `OUTCOME_SERVICE_SIGNING_KEY`, `OUTCOME_SERVICE_TRUSTED_KEYS` (admin's public key), `OUTCOME_LISTING_URL`,
`OUTCOME_APPLICATION_URL`, `OUTCOME_SCREENING_URL`, `OUTCOME_ASSESSMENT_URL`, `OUTCOME_INTERVIEW_URL`,
`OUTCOME_PLAN_URL` and the model settings. Add outcome's public key to `LISTING_SERVICE_TRUSTED_KEYS`,
`APPLICATION_SERVICE_TRUSTED_KEYS`, `SCREENING_SERVICE_TRUSTED_KEYS`, `ASSESSMENT_SERVICE_TRUSTED_KEYS`,
`INTERVIEW_SERVICE_TRUSTED_KEYS` and `PLAN_SERVICE_TRUSTED_KEYS`, add `outcome=<url>` to `ADMIN_JOB_SERVICES`, and set
`OUTCOME_URL` on the gateway. Run `hirevine-migrate` first (the outcome schema, listing close columns, application
closures and the notification fan-out key).

**Phase 8 project.** Add `hirevine-analytics` (`services/analytics`) with `ANALYTICS_DATABASE_URL`, `JWKS_URL`,
`INNGEST_*`, `ANALYTICS_SERVICE_SIGNING_KEY`, `ANALYTICS_SERVICE_TRUSTED_KEYS` (admin's public key),
`ANALYTICS_LISTING_URL`, `ANALYTICS_OUTCOME_URL`, `ANALYTICS_MODEL_PRICES` and `ANALYTICS_MODEL_PRICE_DEFAULT` (equal to
plan's) and optionally `ANALYTICS_VOICE_PRICE_INR_PER_MINUTE`. Add analytics' public key to
`LISTING_SERVICE_TRUSTED_KEYS` and `OUTCOME_SERVICE_TRUSTED_KEYS`, add `analytics=<url>` and `outcome=<url>` to
`ADMIN_JOB_SERVICES`, and set `ANALYTICS_URL` on the gateway. Run `hirevine-migrate` first (the analytics schema).

## Adding a service

Copy `services/template` to `services/<name>`, rename the app and its routes, add it to
`gateway/routes.json` with a local port, and add its event types to `hirevine_events/catalog.py`.
The migration runner creates its schema and `svc_<name>` role; `pnpm dev:services` and the gateway
pick it up from `routes.json`.
