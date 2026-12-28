# Phase 3: plan limits and admin

**Done Dec 18, 2026** in [PR 57](https://github.com/deagleSC/hirevine/pull/57). Both exit criteria are met:

- **Third listing and 201st applicant refused under concurrency: met.** `services/plan/tests` reserve six
  listings at once on the free plan (2 listings): exactly two are reserved and the other four are refused. 204 applies
  to one listing run at once: exactly 200 are admitted and every one of the last 4 is refused, with one
  `listing.cap_reached` event. The Playwright journey refuses the third listing in the manager app with the
  draft kept.
- **Admin override shows on the plan page: met.** In the same journey an admin finds the workspace, grants one
  listing with a reason, the manager publishes the third listing, and the plan page shows "3 of 3" and the grant
  as "Added by Hirevine" with the admin's reason. The grant is in the audit log.

No new AI graph ships in this phase, so there is no new eval. The builder and screening evals are unchanged;
see [Which evals need a model key](#which-evals-need-a-model-key).

## What shipped

Hiring teams get a plan page that shows what they can publish and how full each listing is. Hirevine staff get
an admin app: find a user or workspace, grant listings, change the applicant cap or the daily AI budget, hide a
listing that breaks the rules, see AI spend by task, retry failed jobs, and read an audit log of everything an
admin did and why.

| Part | What it does |
| --- | --- |
| `services/plan` (:8008) | Plans, quota grants (free plan, admin; invite links and purchases later), listing reservations under a per-workspace advisory lock, applicant counters with a row lock, applicant cap changes, AI usage priced in rupees and daily budgets per workspace and for the platform (IST days). Grants the free plan on `workspace.created` |
| `services/admin` (:8009) | The admin API (`/v1/admin/*`, admins only). It calls identity, listing and plan, writes every action to an append-only `audit_log` with the admin's reason, and records `listing.cap_reached` and `budget.exceeded` as system entries |
| `services/listing` | Publish reserves a listing in the plan service first and releases it if publishing fails. Moderation: hide and restore (`listing.moderated`), hidden listings leave the board and their pages stop taking applications. Admin search |
| `services/application` | Apply admits the candidate in the plan service before creating the application, and releases the place if that fails. A hidden listing refuses applications. 20 applies an hour per candidate |
| `services/identity` | Admin lookups for users and workspaces, and suspend or reinstate: a suspended account is signed out everywhere and can't sign in. Admin accounts can't be suspended here |
| `services/builder` | Checks the AI budget before each turn and meters every model call; 10 turns a minute per manager and 300 a day per workspace |
| `services/screening` | Checks the budget before analysing a resume. When it is spent the analysis waits and a cron (every 30 minutes) picks it up after midnight IST. Model answers are cached by prompt. 20 uploads an hour per candidate |
| `services/notification` | Tells the hiring team when a listing reaches its cap, is hidden or restored, gets more listings, or spends its AI budget for the day |
| `libs/hirevine_core` | `ratelimit`: fixed-window counters in Postgres, one conditional upsert, 429 with `Retry-After` |
| `libs/hirevine_events` | Failed consumer runs are recorded; every service serves `/internal/jobs` (failures and outbox backlog) and retries one by re-running its handler through the inbox, so a handler that already succeeded is skipped. `Cron` functions on the bus |
| `libs/hirevine_ai` | `usage`: a LangChain callback that counts tokens per task and model; `budget`: the gate the builder and screening check, which fails open if the plan service is down; `cache`: an LLM answer cache keyed by task, schema, model and messages |
| Events | `quota.granted`, `listing.moderated`, `listing.cap_reached`, `ai.usage.recorded`, `budget.exceeded` |
| `packages/ui` | `StatCard` and `UsageMeter` (figures in words beside the bar; amber from 80%, red when full) and `ReasonDialog` (every admin action asks why). Stories axe-clean in dark and light |
| Admin app | Overview, Users, Workspaces and a workspace page (grant listings, applicant cap, AI budget, quota history, listings with moderation), Listings, AI usage (by task and model, platform budget), Jobs (failures with retry, outbox backlog) and the Audit log |
| Manager app | Plan page (`/plan`, in the sidebar): listings used of the quota, applicants by listing against the cap, and the history of grants including Hirevine's. The publish refusal links to it; a hidden listing shows why; the builder chat explains a spent AI budget or too many messages |

### How the limits hold under concurrency

- **Listings.** `reserve_listing` takes `pg_advisory_xact_lock` on the workspace, counts reserved listings and
  compares them with the sum of grants, then inserts the reservation. Reserving the same listing twice returns the
  same answer, so a retried publish is safe. Publish calls it before its own transaction and releases on failure.
- **Applicants.** `admit_applicant` locks the listing's counter row (`SELECT … FOR UPDATE`), records the admission
  per candidate (a repeat apply is admitted again without counting twice) and increments the counter. The 201st
  is refused, and `cap_reached_at` makes `listing.cap_reached` fire once. Raising the cap clears it.
- **AI budgets.** Usage arrives as `ai.usage.recorded` after a turn or an analysis, priced with
  `PLAN_MODEL_PRICES`. The check is per run, not per token, so a run that starts just under the budget can finish
  over it by one run's cost. `budget.exceeded` fires once per scope per day.
- **Rate limits.** One `INSERT … ON CONFLICT … DO UPDATE … WHERE count < limit RETURNING`: the counter can't pass
  the limit however many requests race.

### Deviations from the engineering design, on purpose

- **Budgets are checked per run, and fail open.** A model call in the middle of a graph isn't stopped; the next
  turn or analysis is. If the plan service is down, AI work carries on, because a missed budget check costs less
  than a stopped hiring flow.
- **The LLM cache is in the screening graph only.** The builder's answers depend on the conversation and are
  rarely repeated, so caching them would only cost storage. `LLM_CACHE=false` turns it off; the fake model is
  never cached.
- **Admin is its own service.** It holds no plan or listing data, only the audit log and a moderation record, and
  calls the owning services, so each service keeps its RLS and its own rules.
- **Admin dialogs stay dialogs on mobile.** The UX audit later moved every dialog to a bottom drawer on phones.

## Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `LISTING_PLAN_URL`, `APPLICATION_PLAN_URL`, `BUILDER_PLAN_URL`, `SCREENING_PLAN_URL` | `http://localhost:8008` | Where each service finds the plan service. Empty: a local stub (2 listings, 200 applicants, no budget) |
| `ADMIN_IDENTITY_URL`, `ADMIN_LISTING_URL`, `ADMIN_PLAN_URL` | localhost ports | What the admin service calls |
| `ADMIN_JOB_SERVICES` | every service | `name=url` list for service health and failed jobs |
| `PLAN_AI_BUDGET_WORKSPACE_INR` | `100` | Daily AI budget per workspace, in rupees, until an admin changes it |
| `PLAN_AI_BUDGET_PLATFORM_INR` | `2000` | Daily AI budget for all of Hirevine |
| `PLAN_MODEL_PRICES` | `{}` | Rupees per million tokens, `{"model id": [input, output]}`. Set it for the models in `MODEL_DEFAULT` and `MODEL_OVERRIDES` |
| `PLAN_MODEL_PRICE_DEFAULT` | `10,40` | Price for models not listed |
| `APPLICATION_APPLIES_PER_HOUR` | `20` | Applies per candidate per hour |
| `BUILDER_TURNS_PER_MINUTE`, `BUILDER_TURNS_PER_DAY` | `10`, `300` | Builder turns per manager per minute and per workspace per day |
| `SCREENING_UPLOADS_PER_HOUR` | `20` | Resume uploads per candidate per hour |
| `LLM_CACHE` | `true` | The screening answer cache |

`pnpm setup:env` adds the new values to an existing `.env` and rewrites the trust lists.

## Which evals need a model key

None of this phase's checks need one: the plan, admin and e2e tests run on `MODEL_PROVIDER=fake`. The builder and
screening evals are unchanged; run them with your key only to see real token counts and rupee costs on the AI
usage page (`pnpm eval:builder`, `pnpm eval:screening`).

## What happens when something fails

| Failure | What happens |
| --- | --- |
| Plan service down at publish | 503 "plan_unavailable"; the draft is kept; nothing is reserved |
| Plan service down at apply | 503 "We couldn't finish that just now. Try again in a minute."; nothing is created and the uploaded resume is kept |
| Plan service down at a budget check | AI work carries on (fail open) and is still metered |
| Publish fails after reserving | The reservation is released |
| Apply fails after admitting | The place is released (but not for a repeat apply, which keeps the existing one) |
| AI budget spent | Builder: 429 "Hirevine's AI has reached today's limit", the conversation is kept. Screening: the analysis waits and runs after midnight IST |
| A consumer fails after its retries | Recorded; shows on the admin Jobs page with a Retry button; the retry is idempotent |
| An admin service is unreachable | The overview lists it; the rest of the page still loads |

## Tests

- `services/plan/tests`: 12, including six concurrent reservations on the free plan and 204 concurrent applies.
- `services/admin/tests`: 10, including the audit log, own-account protection, moderation and retries.
- New tests in identity (suspend), listing (moderation, quota in the refusal), application (admit, release, hidden
  listing, rate limit), builder (budget, rate limits, metering), screening (deferred analysis, cache), notification
  and the template service (failed jobs and retry, rate limit under concurrency).
- `e2e/tests/plan.spec.ts`: the third-listing and admin-grant journey, and the moderation journey. All 10 e2e
  journeys pass on the full local stack.

Screenshots: [docs/screenshots/phase-3](../screenshots/phase-3).
