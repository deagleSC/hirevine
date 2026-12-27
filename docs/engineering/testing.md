# Testing and evals

Tests check that the code works. Evals check that the AI's output is good, fair and hard to trick.

## Tests

| Command | What it checks | Needs |
| --- | --- | --- |
| `pnpm test:py` | Each service and library, against a fresh migrated database | Postgres (`pnpm infra:up`) |
| `pnpm test` | Shared web code, the gateway, and Storybook accessibility in dark and light | Chromium (below) |
| `pnpm test:e2e` | The browser journeys (below) | The running stack; internet for the GitHub hand-in |
| `HIREVINE_GATEWAY_URL=http://localhost:8080 uv run --env-file .env pytest e2e/platform` | One event goes from outbox to Inngest to consumer exactly once, even when it is delivered twice | The running stack |
| `pnpm speed` | Page speed on a mid-range phone, download sizes and each service's response time ([Performance](performance.md)) | The running stack, or production |
| `pnpm load-test` | 200 applicants on one listing and 5 interviews at once. Never run it against production | The running stack, after `pnpm seed` |
| `pnpm typecheck`, `pnpm lint`, `uv run ruff check libs services e2e scripts` | Static checks | Nothing |

Install Chromium once with `pnpm --filter @hirevine/design-system exec playwright install chromium`.

### The browser journeys

| File in `e2e/tests` | What it walks through |
| --- | --- |
| `roles` | Each role signs in and lands on its own app; wrong app and wrong password are handled |
| `builder` | A job description becomes a published pipeline in under 5 minutes; the third listing stays a draft |
| `apply` | A candidate applies, the resume is scored, the manager advances them |
| `plan` | An admin grants a third listing; an admin hides a listing |
| `assessment` | A timed attempt survives a reload and is graded; it hands itself in when time runs out |
| `takehome` | Bad hand-ins are refused, planted instructions are flagged, a GitHub hand-in is pinned and reviewed |
| `interview` | A typed interview survives a reload and is scored; it hands itself in when time runs out |
| `outcome` | Closing freezes scores; one release reaches every candidate |
| `journey` | The whole loop, from job description to released outcome and analytics |
| `support` | A manager and a visitor contact support; an admin answers; the manager reads the reply |
| `engineering` | A roadmap card moves by drag and keyboard; every document in the docs index opens; a vendor's figure at 80% warns |
| `invites` | A hiring team writes to us, is invited and starts its organisation; its admin manages the team; a reset link lets someone back in |
| `theme` | Every site is dark until someone chooses light; the choice survives a reload without a flash and goes along to the other sites |
| `metadata` | Every marketing page has its own title, description, address and share picture; each site's icons, manifest and `robots.txt` are there |
| `accessibility` | Key pages of all four sites with real data: no accessibility errors, nothing scrolls sideways at 360 px, both themes; candidate controls are 44 px on a phone |

Run one file with `pnpm test:e2e -- tests/journey.spec.ts`.

### The production journeys

`e2e/production` runs one hiring round on the live apps with real models: a manager publishes a listing, two candidates
apply, one goes through every stage, an admin grants a listing and hides and restores the job, the outcomes are released
and the analytics add up. It also fails if any request returned a server error. Run it after a risky deploy or before a
demo. It takes 5 to 10 minutes and costs a few rupees of AI.

**From GitHub:** run `production-journeys` from the Actions tab. It creates a temporary admin, runs the journeys and
deletes everything it made, even when a step fails.

**From your machine:** create an admin named `e2e-<run>-admin@example.com` in production, then:

```bash
export E2E_RUN_ID=<run>   # 6 to 20 lowercase letters and digits
E2E_ADMIN_EMAIL=e2e-<run>-admin@example.com E2E_ADMIN_PASSWORD=... pnpm test:e2e:production
psql "$DATABASE_URL" -v run="$E2E_RUN_ID" -f e2e/production/erase.sql     # the services delete the uploaded files
psql "$DATABASE_URL" -v run="$E2E_RUN_ID" -f e2e/production/cleanup.sql   # after the next hour starts: everything else
```

- **Test data:** every account is `e2e-<run>-...@example.com`, and cleanup only touches those accounts and their
  organisations. While it runs, the job board shows a listing from "E2E test <run>, please ignore".
- **What stays:** cached model answers, idempotency keys and Inngest's own run history, which can't be traced to a run.
- **Not covered:** the voice call, which needs someone to talk. The test checks that voice is offered, then holds the
  interview typed. Check voice by hand with the
  [real-device checks](phase-6-ai-interview.md#real-device-voice-checks).
- **Rehearse it locally** with `E2E_VOICE=off` and the four `E2E_*_URL` variables from
  `e2e/playwright.production.config.ts` set to your local apps.

## AI evals

Each eval runs the same graph as the service it checks, on labelled examples, and fails if a result misses its target.
A real run needs `MODEL_PROVIDER` and its key in `.env`. Every suite has passed on real models. On Dec 27, 2026 the builder, screening, assessment and outcome suites passed on the
live site's model; interview scoring and take-home review missed their steadiness limits in most runs
([interview](phase-6-ai-interview.md), [take-home](phase-5-take-home.md)).

| Command | What it checks | Details |
| --- | --- | --- |
| `pnpm eval:builder` | Chat edits, input types, policy flags and drafts | [Phase 1](phase-1-pipeline-builder.md#builder-eval) |
| `pnpm eval:screening` | Resume ranking, bias and planted instructions | [Phase 2](phase-2-apply-and-screening.md#screening-evals) |
| `pnpm eval:assessment` | Grading is steady, agrees with people, and can't be talked up | [Phase 4](phase-4-online-assessment.md#which-evals-need-a-model-key) |
| `pnpm eval:takehome` | Reviews are steady, agree with people, and flag planted instructions | [Phase 5](phase-5-take-home.md#which-evals-need-a-model-key) |
| `pnpm eval:interview` | Scoring and the interviewer's questions | [Phase 6](phase-6-ai-interview.md#which-evals-need-a-model-key) |
| `pnpm eval:outcome` | Drafted messages give away no scores or ranks and cite real evidence | [Phase 7](phase-7-outcome.md#which-evals-need-a-model-key) |

- Add `-- --offline` to check the eval itself on the fake model, at no cost.
- Add `-- --rpm 120` on a paid model to run faster; the default pace of 15 requests a minute suits free ones.
- Reports are written to `evals/<name>/reports/`.

Run the matching eval after changing a prompt, a graph or a model.

## What CI runs

Every pull request gets lint, type checks, Python and web tests, a production build of the web apps, a Docker build of
each service, a check that the API client is up to date, and a secret scan. Once the Python tests pass, CI also starts
the whole stack in Docker and runs the event delivery check and the browser journeys. The jobs are in
[`ci.yml`](../../.github/workflows/ci.yml).
