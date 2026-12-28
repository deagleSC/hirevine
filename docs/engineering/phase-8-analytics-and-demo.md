# Phase 8: Analytics and demo readiness

**Done Dec 21, 2026** in [PR 75](https://github.com/deagleSC/hirevine/pull/75). The exit criterion is the demo checklist:

| Demo checklist item | Status |
| --- | --- |
| All eval suites at or above thresholds on the release prompts and models | **Met.** The builder, screening, assessment, take-home and interview real-model runs passed in their phases, and outcome passed on `gpt-oss-120b` on Dec 21, 2026 |
| End-to-end journey green: JD to release, across all node types | **Met.** `e2e/tests/journey.spec.ts` (about 36 s) |
| AI and voice cost per candidate measured; free-plan caps and daily budgets confirmed | **Met locally**, with prices checked against current vendor rates (below). The admin app now shows the real figure once real models run |
| Demo workspace seeded with listings and candidates at every stage | **Met.** `pnpm seed:demo` (about 21 s) |
| Cutover steps rehearsed on a copy | **Met.** `scripts/cutover.sh` on a scratch clone, both ways (below) |

Running a demo? See [Demo readiness](demo-readiness.md).

## What shipped

| Part | What it does |
| --- | --- |
| `services/analytics` (:8013) | Schema `analytics` with read models built only from events: `listings`, `applications`, `stage_runs` (one row per application and stage: invited, started and how, handed in, extended, scored, decided and by whom, the AI's recommendation) and `ai_usage` (every `ai.usage.recorded` item, priced). RLS: a manager reads their workspace's rows; `ai_usage` is system only. 17 consumers, each idempotent through the inbox, keep the first time of each fact so a redelivered event changes nothing |
| Listing report | `GET /v1/analytics/listings/{id}`: applicants against the cap, withdrawals, the funnel (applied, then reached and completed each stage, then shortlisted), completion rate and drop-off per stage, median time in each stage and to hand in, score histograms per stage with the pass mark, AI agreement, applications per day (IST, from publishing to close or today, at most 90 days), and after release the outcome split and final score histogram. The pipeline comes from the listing service and frozen decisions from the outcome service, both only after RLS has shown the caller can see the listing |
| Overview | `GET /v1/analytics/overview?days=7…90`: applications per day across the workspace, a workspace funnel, and one row per listing (applicants, where they are now, status) |
| Fairness view | Pass rate per stage (advanced over decided, by the team or by auto-advance); a stage whose pass rate is under half the others', with at least 5 decisions, is marked "Worth a review" |
| AI and voice cost | `GET /internal/ai-cost` (admin service only) and `GET /v1/admin/ai-cost`: AI cost priced with the plan service's table (moved to `hirevine_core.pricing`, so the two always agree), voice minutes from interview sessions started in voice mode, and cost per candidate per listing and overall |
| Events | `stage.started` now says `mode` (voice or typed) and `stage.advanced`/`stage.stopped` carry the AI's `recommendation`; both fields are optional, so older events still parse. Analytics consumes listing, application, stage, outcome, AI usage and user deletion events. Outcome gained `POST /internal/decisions` (decisions, absolute scores and release flags; no names, no ranks) |
| `packages/ui` | shadcn `chart` (Recharts 3) and `blocks/analytics`: `FunnelChart`, `VolumeChart` (daily or weekly), `ScoreHistogram` (pass-mark reference line, bars at or above it in orange), `StageTimeChart`, `AgreementRadial`, `FairnessTable`, `ChartCard` and a `Toggle` (a button group with `aria-pressed`). Each chart has a screen-reader table with the same numbers. Stories axe-clean in dark and light |
| Manager app | **Analytics** in the sidebar: the overview (7, 30 or 90 days) and a listing page (from the candidates board's **Analytics** button) with the cap meter, funnel, AI agreement, applications per day, time in each stage, score spreads per stage and the fairness view |
| Admin app | **AI usage** gains "Cost per candidate": AI cost, voice minutes and cost, and cost per candidate overall and per listing |
| Full journey | `e2e/tests/journey.spec.ts`: a manager drafts the default pipeline from a JD and publishes; one candidate goes through resume, take-home (Markdown), online assessment and a typed AI interview; another is stopped at the resume; the manager closes with "stop now", shortlists and releases; both candidates read their letters; the analytics page shows the funnel and AI agreement and the overview counts the listing. `E2E_SCREENSHOTS=<dir>` saves the analytics pages |
| Demo seed | `pnpm seed:demo` (`-- --fresh` for a new account): workspace "Northwind Pay". "Senior Backend Engineer, Payments" is open with 11 candidates covering every stage (resume waiting, stopped, take-home invited and scored, assessment invited, in progress and scored, interview invited and scored, withdrawn); "Product Designer, Merchant Dashboard" (resume and interview) is closed, shortlisted and released. Listings get the criteria, take-home rubric and interview focus areas the builder would draft, so the AI's scores and recommendations look like a real run even on the fake model |
| Load test | `pnpm load-test` (below) |
| Cutover | `scripts/cutover.sh` (below) |

### Deviations from the engineering design, on purpose

- **Read models, not queries over other services' tables.** Each service owns its schema, so analytics keeps its
  own copy of the facts it needs from events. That is what lets it work across services under RLS, and it means
  a slow analytics page never loads another service's database. [ADR 0013](../adr/0013-analytics-read-models-and-shadcn-charts.md)
  replaces v1's ADR 0008 (queries and hand-drawn SVG charts).
- **Two numbers come from their owners at read time.** The pipeline (stage order and pass marks) is read from the
  listing service and frozen decisions from the outcome service, rather than copied, because both can change after
  the events analytics saw (a pipeline edit before the first applicant; a switched decision before release).
- **AI agreement leaves auto-advances out.** They follow the AI by definition and would inflate the number.
- **No radar or donut yet.** The design system lists radar (rubric averages) and donut (applicant sources); there is
  no source tracking yet, and rubric averages are on each candidate's report, so neither earns a chart now.

## Load test

`pnpm load-test` against the local stack (4 cores, `MODEL_PROVIDER=fake`, every service on one machine):

| Gate | Result |
| --- | --- |
| Every applicant admitted (200 on one listing, 25 at a time) | **Pass**: 200 of 200 in 20.3 s, no errors |
| The 201st applicant refused | **Pass**: 409 `applications_closed` |
| Every resume analysed | **Pass**: 200 of 200; apply to scored p50 9.8 s, p95 17.9 s |
| p95 apply under 3 s | **Pass**: p50 1.82 s, p95 2.35 s (upload URL, upload, apply) |
| 5 typed interviews at once | **Pass**: all 5 scored; turn p50 0.12 s, p95 0.16 s on the fake model |
| No failed calls | **Pass**: 0 |

With a real model the interview turn is bound by the model (the target is under 8 s at p95). Run it against a
preview stack with `pnpm load-test -- --gateway https://<preview>`; never against production. The script writes a
JSON report with `--out`.

## Cost per candidate

Prices checked on Dec 21, 2026, at about ₹92 to the dollar:

- **Model**: `openai/gpt-oss-120b` on OpenRouter averages about $0.15 in and $0.37 out per million tokens across
  providers (₹14 and ₹34). Set `MODEL_PRICES={"openai/gpt-oss-120b": [14, 34]}` on plan and analytics.
- **Voice**, per minute of interview: Deepgram Nova-3 multilingual speech to text through LiveKit Inference $0.0058;
  Cartesia Sonic 3 text to speech $50 per million characters, about $0.018 a minute with the interviewer speaking
  40% of the time at 900 characters a minute; a LiveKit agent session $0.01 a minute past the Ship plan's 5,000
  minutes (free within it). About $0.034, or **₹3.1 a minute**, which is the new `ANALYTICS_VOICE_PRICE_INR_PER_MINUTE`
  default (₹2.2 within included minutes).

Tokens per task were measured from the seeded runs (the fake model counts the real prompts' tokens; the demo's
resumes and answers are shorter than real ones), then scaled to real lengths. The take-home and interview rows were
raised on Dec 27, 2026 by estimate, when both went from three scorings to five:

| Candidate gets to | AI tokens (in / out) | AI cost | Voice | Total |
| --- | --- | --- | --- | --- |
| Resume analysis only | 4k / 0.8k | ₹0.08 | | ₹0.08 |
| Take-home | + 50k / 5k (five reviews per rubric item) | + ₹0.87 | | ₹0.95 |
| Online assessment | + 8k / 1.5k | + ₹0.16 | | ₹1.11 |
| AI interview, typed | + 105k / 6k (25 turns, plan, five scorings) | + ₹1.67 | | ₹2.78 |
| AI interview, voice, 20 minutes | same | same | ₹62 | about ₹65 |
| Outcome message | + 2k / 0.5k | + ₹0.05 | | |

**What this means for the free plan.** The AI side is cheap: a workspace's ₹100 daily budget covers about 1,200
resume screens or about 35 candidates through every typed stage, so the 200-applicant cap is the real limit, and
the platform's ₹2,000 a day covers 20 busy workspaces. Voice is the cost: about ₹62 per 20-minute interview, and
LiveKit's free Build plan includes 1,000 agent minutes a month (about 50 interviews) and 5 at once. Voice minutes
are not counted against the AI budget today; the caps stay as they are for the demo and pilot, and the admin page
now shows the measured figure so paid plans can be priced from real data (beyond MVP). Before interviews
overlap past 5, move LiveKit to Ship.

## Cutover rehearsal

`scripts/cutover.sh` clones the repository into a scratch folder, tags `main` as `v1-final`, makes `main` equal to
`refactor/mvp`, and checks that the new `main` has exactly the rebuild's tree and that every v1 commit is still
reachable. It pushes nothing unless run with `--execute`, which asks you to type "cutover" and then pushes the tag
and a plain (never forced) `main`.

Rehearsed on Dec 21, 2026:

- **`main` is an ancestor of `refactor/mvp`** (the branch was never made an orphan), so `main` fast-forwards: no force
  push, no branch protection change, and v1's history stays on `main` as well as under `v1-final`. Result: OK, 241
  commits.
- **The replace-tree merge**, the design's fallback if `main` moves on, rehearsed with `MODE=replace`: one commit
  swaps the tree, both histories kept. Result: OK.
- `inngest-sync.yml` and `migrate-production.yml` only ran on `refactor/mvp`; they now also run on `main`, so the
  first push after cutover syncs Inngest and migrates as before.

The real move ran on Dec 22, 2026. After it: point every Vercel project's production branch at `main` with
`scripts/set-production-branch.sh`, then run the demo checklist on production.

## Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `ANALYTICS_DATABASE_URL`, `ANALYTICS_SERVICE_SIGNING_KEY`, `ANALYTICS_SERVICE_TRUSTED_KEYS` | from `pnpm setup:env` | The service's database role and keys (admin's public key is trusted) |
| `ANALYTICS_LISTING_URL`, `ANALYTICS_OUTCOME_URL` | local ports | The pipeline and the frozen decisions |
| `ANALYTICS_MODEL_PRICES`, `ANALYTICS_MODEL_PRICE_DEFAULT` | `{}`, `10,40` | Rupees per million tokens. Keep equal to `PLAN_MODEL_PRICES*`; `scripts/production-env.mjs` sets both from one `MODEL_PRICES` |
| `ANALYTICS_VOICE_PRICE_INR_PER_MINUTE` | `3.1` | Voice minute price (above) |

Analytics' public key goes into `LISTING_SERVICE_TRUSTED_KEYS` and `OUTCOME_SERVICE_TRUSTED_KEYS`; admin needs
`analytics=<url>` and `outcome=<url>` in `ADMIN_JOB_SERVICES`; the gateway needs `ANALYTICS_URL`.

## What happens when something fails

| Failure | What happens |
| --- | --- |
| An event arrives twice or out of order | Upserts keep the first time of each fact and fill gaps, so the row ends the same |
| Analytics is down | Events wait in Inngest and the outbox; the pages catch up when it's back. Nothing else depends on it |
| Listing or outcome service down | The listing page shows what the read models have, without pass marks or frozen decisions |
| A manager asks for another workspace's listing | RLS hides every row, so the report is empty, and no other service is called |
| A candidate deletes their account | Their rows are erased from the read models; counts drop by one |
| Prices not set | The default price applies to every model, so cost is an estimate until `MODEL_PRICES` is set |

## Running it

```bash
pnpm infra:up && pnpm dev:services     # the backend, analytics on :8013
pnpm dev                               # the three apps
pnpm seed:demo -- --fresh              # a demo workspace; prints the sign-in
pnpm load-test                         # 200 applicants, 5 interviews, gates
pnpm test:e2e -- tests/journey.spec.ts # the full journey
scripts/cutover.sh                     # the cutover rehearsal, pushes nothing
```

Screenshots are in `docs/screenshots/phase-8/`.
