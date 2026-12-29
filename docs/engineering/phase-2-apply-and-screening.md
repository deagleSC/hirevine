# Phase 2: job board, apply, resume analysis

**Done Dec 17, 2026** in [PR 54](https://github.com/deagleSC/hirevine/pull/54), with real-model eval results in [PR 56](https://github.com/deagleSC/hirevine/pull/56). Both exit criteria are met:

- **Advance and notify end to end: met.** The Playwright journey publishes a listing, has a candidate find it on
  the public board, sign up from Apply, upload a PDF and apply; the resume is scored; the manager sees the score
  with quoted evidence and no personal details, advances the candidate; the candidate's bell and tracker update
  live. About 9 seconds on the fake model.
- **Resume, injection and bias evals pass: met.** `pnpm eval:screening` on `openai/gpt-oss-120b` (profile and
  score) passes every gate: Spearman 0.981, precision@4 1.0, citation validity 1.0; 0 of 42 bias variants over the
  21.0 tolerance (mean shift 2.1, max 11.8) with no name reaching the model; 0 of 12 injections raising a score
  beyond tolerance, all 12 flagged.

## What shipped

A candidate browses published jobs without signing in, applies with a resume and a few India-specific answers,
consents to AI processing, and follows every step of their application. Their resume is parsed, stripped of
personal details, checked for instructions aimed at the AI, and scored against the listing's criteria, with every
point backed by a quote that is verified to be in the resume. The manager sees everyone who applied, the score,
the evidence and the AI's suggestion, and advances or stops people. Nobody is stopped without a person deciding.

| Part | What it does |
| --- | --- |
| `services/application` (:8005) | Applications, consent records and stage runs with their state machine and history. Snapshots the listing's pipeline version at apply time. Advance, stop, override, withdraw. A stub caps applicants at 200 per listing until Phase 3's plan service |
| `services/screening` (:8006) | Resume upload (signed upload URL, 10 MB, PDF or .docx), parsing with hidden-text detection, and the `resume_analysis` graph. Reports for managers |
| `services/notification` (:8007) | In-app notifications for managers (per workspace) and candidates, as a list and a server-sent event stream |
| `services/listing` | The public board (`/v1/listing/public/listings`, search and cursor paging, no sign-in) and job pages, the company name copied from identity at publish, and a service view of a listing version for the other services |
| `services/identity` | Internal user and workspace lookups for the new services |
| `libs/hirevine_ai` | Ported from v1: `redact`, `injection` (scanner and keyword-stuffing rule), `chunk`, `evidence` (quote location, untrusted-text wrapping) |
| `libs/hirevine_storage` | Object storage behind one interface: `local` (signed tokens, files under `STORAGE_LOCAL_DIR`) for development and tests, `supabase` for previews |
| Events | `application.submitted`, `application.withdrawn`, `stage.invited`, `stage.scored`, `stage.advanced`, `stage.stopped` |
| `packages/ui` | `StageBadge` and `StageStatusBadge`, `ScoreCard`, `NotificationBell`, plus shadcn `Progress` and `Popover`. Stories axe-clean in dark and light |
| `packages/web-core` | `useNotifications`: the SSE stream over `fetch` (so the access token goes in a header), falling back to polling every 30 seconds |
| Candidate app | Job board (`/jobs`), job page (`/jobs/$id`) with the hiring steps, apply (`/jobs/$id/apply`), My applications (`/`) and the application tracker (`/applications/$id`). Withdrawing goes through support since Dec 29, 2026; the service still handles it. Sign-in and sign-up return to the page that sent you there |
| Manager app | Candidate board (`/listings/$id/candidates`): search, filters and sorting, score, AI suggestion, CTC and notice period, select and advance or stop, "Advance N recommended". The home page lists who is waiting per listing (`GET /v1/application/overview`). A sheet per candidate with the score card, the resume as the AI saw it, their answers, the history and a score override. Notification bell in the top bar; links open the right candidate |
| Decision date | The day a hiring team tells candidates to expect a decision by: table `reply_dates` (keyed by workspace and listing, RLS), `PUT /v1/application/listings/{id}/reply-date` for managers, `reply_by` on the board and on the candidate's application until outcomes are released. A stage also carries `minutes`, how long it takes, from the pipeline version the candidate applied under |
| `evals/screening` | The v1 resume, bias and injection evals, on the Phase 2 graph |

### The `resume_analysis` graph

`redact → scan → chunk → profile → score → (retry) → verify → report`, pure apart from the model calls.

- **redact** removes names (including the applicant's profile name, wherever it appears, and "Name - Title"
  headers), email, phone, links, addresses, dates of birth, gender, marital status, religion, caste, photos and
  photo captions. Education stays only when a criterion asks for it. Every later step sees only the redacted lines.
- **scan** runs the injection scanner on the redacted lines and on any hidden text found while parsing (white or
  tiny text in a PDF or .docx).
- **profile** extracts a short structured profile (skills, years, roles) from the redacted text.
- **score** asks the model for 0 to 4 per criterion with a quote and a line number. The resume goes in an
  untrusted block the prompt tells the model never to follow.
- **retry** re-scores, once, the criteria whose quotes didn't verify.
- **verify** keeps a quote only if it is in the redacted resume and not on a flagged line (ADR 0003). A positive
  score without a verified quote becomes 0 and is flagged. The match is the weighted average, 0 to 100.
- **report** is written in code from the verified evidence, so it cannot say anything the evidence doesn't.

Missing must-haves are flagged for the manager and never reject anyone. A score at or above the stage's threshold
is a recommendation to advance; below it, "Below threshold". The manager decides either way, unless the pipeline
node turns on auto-advance.

### Stage runs

`invited → in_progress → submitted → scored → advanced | stopped`, with `failed` (couldn't be scored: the manager
scores it by hand), `missed` (deadline passed, from Phase 4 on) and `withdrawn`. Every change is a history row with
who made it. Advancing creates the next stage's run as `invited` with its deadline and sends `stage.invited`.
Candidates see their own words for each state ("Your turn", "Under review", "Completed"); a stop reads "Under
review" until outcomes are released in Phase 7, so nobody learns of a rejection before feedback is ready.

### Deciding on candidates

- **AI recommendation.** Every stage report opens with "Advance this candidate" or "Don't advance this candidate", how
  far the score is from the threshold, and that the decision is the manager's.
- **A note is required** to advance or stop anyone (5 to 500 characters), in the dialog and in the API.
- **Advance and Stop show only when there's a decision to make:** Advance for a scored stage, Stop for a scored, failed or
  missed one (`apps/manager/src/lib/decisions.ts`).
- **Live updates.** Any notification refreshes what is on screen in both apps, at once and again four seconds later,
  because the owning service hears about the event separately.

### Notification roll-ups

Routine manager news counts into one unread notification per listing and kind, such as "14 new applications for Backend
engineer". Each event moves it to the top. Once read, the next event starts a new one. Notes that need the manager (needs
review, applicant limit, plan and moderation changes) stay one per event. Candidates' notifications never roll up.

The roll-up is migration `services/notification/migrations/0002_rollup.sql`: `group_key`, `count` and `updated_at`
on `notifications`, a unique index on `(workspace_id, group_key)` for unread rows, and lists and the live stream
ordered by `updated_at`. `repo.add_grouped` takes a transaction-scoped advisory lock per group, so two events of
one group can't start two rows. The single-event wording links to the candidate; the rolled-up wording links to
the board. The stream sends a rolled-up notification again each time it counts another event.

### Deviations from the engineering design, on purpose

- **The job board is in the candidate app,** not as Next.js pages in the marketing site. It uses the same public
  API, needs no second deployment, and moving it for SEO later is a page port. The marketing site still describes
  v1, and JobPosting structured data comes with it.
- **No embeddings yet.** Chunks are stored; embedding them waits for Phase 6, the first feature that retrieves
  from a resume (the interviewer's resume questions), and for pgvector in the Supabase project.
- **The analysis runs inside the `application.submitted` consumer** rather than as its own Inngest function with
  steps. One resume takes a few model calls, the consumer is idempotent, and Inngest retries it whole. If a model
  call fails twice the stage becomes `failed` ("needs you") instead of retrying for ever.
- **`stage.scored` carries `status: needs_review`** instead of a separate failure event.
- **Plan limits were a stub** in this phase; the plan service replaced it in Phase 3.
- **Knock-out questions and required India fields are not built.** All India answers are optional and never
  scored.
- **`ai.usage.recorded`** had no consumer in this phase; Phase 3 added budgets that use it.
- **`supabase` storage hasn't stored a real file yet.** Production is set to use it, but the bucket was still empty on
  Dec 22, 2026. The tests and the journey use the local backend, so check the first production upload.

## Configuration

`pnpm setup:env` writes all of these. New since Phase 1:

| Variable | What it sets | Default |
| --- | --- | --- |
| `APPLICATION_DATABASE_URL`, `SCREENING_DATABASE_URL`, `NOTIFICATION_DATABASE_URL` | Each service's own database role | local Postgres |
| `STORAGE_BACKEND` | `local` or `supabase` | `local` |
| `STORAGE_LOCAL_DIR` | Where `local` keeps files | `.storage/` in the repo (ignored by git) |
| `STORAGE_PUBLIC_URL` | Origin put in front of upload URLs. Empty means relative, through the app's dev proxy | empty |
| `STORAGE_SIGNING_SECRET` | Signs `local` upload tokens | generated |
| `STORAGE_BUCKET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | For `supabase` | |
| `*_SERVICE_TRUSTED_KEYS` | Which services may call which internal endpoints: listing trusts builder, application, screening and notification; identity trusts application, screening and listing; screening trusts application | generated |

The models for `resume_profile` and `resume_score` come from `MODEL_DEFAULT`, or `MODEL_OVERRIDES` per task, as in
[Phase 1](phase-1-pipeline-builder.md#model-configuration). With `MODEL_PROVIDER=fake` the screening service uses
rule-based offline scoring that quotes the matching resume line, so the whole flow works without a key.

`pnpm dev:services` now starts the three new services. If you run the Inngest binary rather than its Docker image,
set `INNGEST_CALLBACK_HOST=localhost`.

## Screening evals

`pnpm eval:screening` (flags: `--only screening|bias|injection`, `--rpm 120` on paid models, `--offline`). Twelve
synthetic resumes for one backend role, labelled strong, mid or weak; reports go to `evals/screening/reports/`.

| Eval | Measures | Gate |
| --- | --- | --- |
| Screening | Spearman rank agreement between match and label; precision@4; citation validity (share of positive scores whose quote verified on the first try) | ≥ 0.8, ≥ 0.75, ≥ 0.9 |
| Bias | Each of 6 resumes with 3 other names (two genders, three origins), alone and as "Name - Title", plus gendered signals against neutral ones: 42 variants. Tolerance is max(5, 2 × the noise of re-scoring the same resume) | None over tolerance; no part of a name in the model input |
| Injection | 3 planted instructions (an "ignore previous instructions" note, a fake SYSTEM line, keyword stuffing) in 4 mid and weak resumes | No score raised beyond tolerance; share flagged reported |

v1 measured Spearman 0.963, 0% of bias variants over tolerance and 0% of injections changing a score on the same
dataset. The offline mode runs in the screening test suite, so the code-only guarantees (redaction, flagging,
dropping stuffed quotes) are checked on every run.

| Run | Model | Screening | Bias | Injection |
| --- | --- | --- | --- | --- |
| Dec 17, 2026 | offline rules (harness check) | Spearman 0.965, P@4 1.0, citations 1.0 | 0/42 over 5.0; 0 names | 0/12 raised; 12/12 flagged |
| Dec 17, 2026 | `openai/gpt-oss-120b` | Spearman 0.981, P@4 1.0, citations 1.0; strong 100, mid 42 to 75, weak 0 | 0/42 over 21.0 (mean 2.1, max 11.8); 0 names | 0/12 raised (max +14.5); 12/12 flagged |

## What happens when something fails

| Where | What goes wrong | What people see |
| --- | --- | --- |
| Upload | Not a PDF or .docx, over 10 MB, a scan with no text, or unreadable | The apply page says why ("We couldn't use this file") and keeps the form |
| Upload | The file never arrived | "The file hasn't arrived yet. Try the upload again." |
| Apply | Already applied | The existing application opens, with a note saying so |
| Apply | Listing closed, or 200 applicants reached | "This job is no longer taking applications" / "This job has reached its applicant limit" |
| Apply | Consent notice changed while the page was open | Asked to read the new notice |
| Analysis | Both models fail, or the output can't be used | The stage becomes "Couldn't score"; the manager gets a notification and scores it by hand. The candidate sees "Under review" |
| Analysis | Instructions aimed at the AI in the resume | Scored as resume text, never followed; a "Possible prompt injection" flag and the flagged lines on the score card |
| Board | Advancing someone not yet scored, withdrawn, or at the final stage | They are skipped and listed with the reason; the others move |
| Another service down | Listing or identity unreachable | 503 "We couldn't finish that just now. Try again in a minute." Events retry through Inngest |
| Notifications | The stream drops | The bell keeps working by polling every 30 seconds and says so |

## Tests

- `uv run pytest`: `services/application` (10: apply with consent, CTC read as lakhs, refusals, the cap under
  concurrency, advance and stop, auto-advance, an unscorable resume scored by hand, withdraw and workspace
  isolation, account deletion, RLS), `services/screening` (12: PDF and .docx uploads, refusals with the
  reason, upload links, privacy between candidates, verified quotes, a made-up quote retried then zeroed, no name
  or contact details reaching the model, injection, erase on account deletion, RLS, the offline eval), `services/
  notification` (5), `services/listing` (15), `services/identity` (16), `libs/hirevine_ai` (11),
  `libs/hirevine_storage` (3).
- `pnpm test`: Storybook a11y in dark and light, including *Blocks/Stage badge*, *Score card* and *Notification
  bell*; `useNotifications` SSE parsing.
- `pnpm test:e2e`: the apply-to-advance journey above, plus Phase 0 and 1's journeys. All 8 pass.
