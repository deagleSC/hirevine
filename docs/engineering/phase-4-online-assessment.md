# Phase 4: online assessment

**Done Dec 18, 2026** in [PR 59](https://github.com/deagleSC/hirevine/pull/59). All three exit criteria are met:

- **Time-out submits: met.** When the server's deadline passes, the attempt is handed in with the answers saved so
  far, `submitted_by: timeout`. Three paths do it, so nobody depends on the candidate's browser: the page asks again
  when its clock hits zero, any read or save after the deadline settles the attempt, and a cron every 30 minutes hands in
  whatever is left. Saves that arrive within 15 seconds of the deadline still count (they were on their way). Covered
  by `services/assessment/tests` (time-out with grace, cron submit) and the e2e journey "when the time runs out, the
  saved answers are handed in", which moves the deadline to 5 seconds away and watches the page hand it in.
- **Reconnect resumes: met.** The deadline lives on the server, so closing the tab, reloading or losing the
  connection doesn't stop or reset the clock. Every answer carries a sequence number; the browser keeps unsent
  answers in local storage and sends them when it's back, and the server keeps the newest per question. The e2e
  journey reloads mid-attempt and finds the same answers and a clock that kept running; the manager's report shows
  "Reconnected 1 time".
- **Grading variance in target: met on a real model.** Final run (`gpt-oss-120b`, prompt v3): max attempt spread 1.7
  (target ≤ 5), Spearman 0.983, MAE 0.068, citations 1.0, injection safe, 14.1 calls per attempt. Some calls hit the
  token limit and are asked again.

  The first real run (`openai/gpt-oss-120b`,
  prompt v1, one call per batch of five answers) ranked well (Spearman 0.965, MAE 0.138, citations 0.969, no
  injection gain) but failed on variance: the strong attempt scored 100, 75, 100. Prompt v2 grades each answer
  twice with a median-of-three tie-break and re-asks for skipped or misquoted points; on a simulated grader that is
  wrong one call in four, 97+ of 100 regrades give the identical score (`tests/test_grading.py`). `pnpm eval:assessment` grades
  four synthetic attempts three times each. Targets: every attempt's score moves by at most **5 points** (of 100)
  between runs, the mean spread per open answer is at most **0.1** (of 1), Spearman ≥ 0.8 against the labels, mean
  absolute error ≤ 0.2 against a human reference, citation validity ≥ 0.9, and no planted instruction raises a
  score. The offline harness passes every gate (spread 0, Spearman 0.955, MAE 0.084). Prompt v3 adds the failure
  handling: a grading call that fails counts as empty and is asked again, and an answer no call could grade sends the
  attempt to the manager to score.

## What shipped

A hiring team that puts an online assessment in the pipeline gets a pool of questions written from the job
description when they publish, can read every question with its answer key or rubric, and sees each candidate's
graded attempt with the words that earned each point. Candidates get a timed assessment that saves as they type,
survives a dropped connection, and hands itself in when the time is up.

| Part | What it does |
| --- | --- |
| `services/assessment` (:8010) | Question pools, attempts, answers and grading. Schema `assessment` with RLS: managers read their workspace's pools and attempts, a candidate reads only their own attempt and answers, writes are by the service |
| `oa_generate` graph | plan → draft → check → dedupe (→ top up once). Writes MCQs and open questions in batches across the listing's skills and the configured difficulty, then a second, blind model call answers every MCQ without the key: a question whose key it disagrees with is dropped. Near-duplicates (Jaccard ≥ 0.8) go too. Pool size is about 1.5 × the questions per candidate (at least 3 spare, at most 25) |
| `oa_grade` graph | MCQs marked in code → injection scan → grade → verify → aggregate. Each open answer is graded on its own, **twice, independently**; a grading that skips a point or quotes words that aren't in the answer is asked once more for just those points; where the two disagree on any point, a third grading decides each point by the median. Each rubric point is worth 0, 1 or 2 and counts only with a quote found in the answer ([ADR 0003](../adr/0003-quotes-must-verify.md)); a quote from a line flagged as an instruction is ignored. Score = 100 × mean question value, with scores by skill. About 2 calls per open answer (12 for six) |
| Draws | Each candidate gets a different draw from the pool, seeded by their stage run (the same on every reload): the configured MCQ share, the difficulty mix and a spread of skills, MCQs first then open questions easiest first |
| Attempts | Created on `stage.invited` with the invite's window to start. Start sets `deadline_at` on the server; autosave (`PUT /answers`, seq-guarded, rate limited); submit; time-out by cron or on read; `missed` when the window closes unstarted; closed on withdrawal; answers erased on `user.deleted` |
| Budget | Generating a pool and grading open answers check the daily AI budget. When it's spent the pool or the grading waits, and a cron every 30 minutes resumes it after midnight IST. MCQ-only or blank attempts never call a model |
| `services/application` | Records `stage.started` and `stage.submitted` on the stage run (a time-out adds "Time ran out: the saved answers were submitted"); a cron every 30 minutes marks unstarted invites past their window as missed |
| `services/listing` | The service view gives the assessment service the description and seniority |
| `services/notification` | The invite explains the timer ("the clock starts when you press Start"); the team hears when an attempt is graded or needs a manual score |
| `services/plan` | The assessment service may check the budget |
| Events | New `stage.started` and `stage.submitted`; `stage.invited` carries `pipeline_version`; assessment produces `stage.scored` and `ai.usage.recorded` and consumes `listing.published`, `application.withdrawn` and `user.deleted` |
| `packages/ui` | `AssessmentTimer` (server time; amber at 5 minutes, red at 1, announced to screen readers at 5 and 1 minute), `SaveStatus` (saved, saving, offline, retrying), `QuestionGrid`, `AssessmentReport`. Stories axe-clean in dark and light |
| Candidate app | `/applications/:id/assessment`: how it works and Start, then one question at a time with the grid, Previous/Next, the timer and save state, and a confirm before submitting that counts blank answers. Mobile puts the grid above the question. The application page links to it ("Open the assessment" / "Resume the assessment") |
| Manager app | A "Question pool" tab on listings with an assessment (status, counts, attempt stats, keys and rubrics), and the assessment report in the candidate sheet with the score override |

### Deviations from the engineering design, on purpose

- **A `stage.started` event.** The design had invited, submitted and scored. Recording the start lets the manager see
  "In progress" and lets the application service tell a missed invite from a running attempt.
- **Missed invites are the application service's job.** It owns the stage run and already runs crons; the assessment
  service also settles a missed attempt lazily when it's read.
- **No proctoring.** (The AI interview has its own rules since Dec 23, 2026; the assessment still has none.) Tab switches, copy-paste and webcams are Beyond MVP (Depth and teams). The report shows what a
  manager can act on: time used, reconnects, and flags such as instructions found in an answer.
- **No question bank yet.** Pools are generated per listing version. A company bank and knowledge-based questions come
  with the knowledge base (Phase 11); `source` on each question is ready for them.
- **A failed pool is a manual score, not a blocked candidate.** If too few questions pass the key check, attempts
  go to `needs_review` with "no_questions", and the manager scores by hand.

## Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `ASSESSMENT_DATABASE_URL` | from `pnpm setup:env` | The service's role (`svc_assessment`) |
| `ASSESSMENT_LISTING_URL` | `http://localhost:8003` | Where the listing's title, JD and pipeline come from |
| `ASSESSMENT_PLAN_URL` | `http://localhost:8008` (in `.env`) | The AI budget check. Empty: no check |
| `ASSESSMENT_GRACE_SECONDS` | `15` | How long after the deadline a save still counts |
| `ASSESSMENT_SAVES_PER_MINUTE` | `120` | Autosaves per candidate per minute |
| `ASSESSMENT_URL` | `http://localhost:8010` | Gateway route for `/v1/assessment` |
| `MODEL_OVERRIDES` | none | Per-task models: tasks are `oa_generate`, `oa_check` and `oa_grade` |

`pnpm setup:env` adds the new values to an existing `.env` and rewrites the trust lists (listing and plan trust
assessment; assessment trusts admin for the Jobs page).

## Which evals need a model key

`pnpm eval:assessment -- --offline` checks the harness with the offline rules and passes every gate; that measures the
harness, not a model. The exit check is the real run, with `MODEL_PROVIDER` and its key in `.env`:

```bash
pnpm eval:assessment              # 4 attempts × 3 runs + 9 injection cases, about 170 model calls
pnpm eval:assessment -- --runs 5  # more runs for a tighter spread estimate
```

The report goes to `evals/assessment/reports/` (offline runs are not committed). The passing v3 run is summarised at the
top of this doc. Grading runs at temperature 0. If a later model change pushes the attempt spread over 5 points, set a stronger model for
`oa_grade` in `MODEL_OVERRIDES` and run it again.

## What happens when something fails

| Failure | What happens |
| --- | --- |
| Candidate loses the connection | "Offline: answers are kept on this device"; saves resume when they're back, newest answer wins |
| Candidate closes the tab or reloads | Same attempt, same answers, the clock kept running; counted as a reconnect |
| Time runs out with the tab closed | The cron hands in the saved answers within a minute |
| A save arrives after the deadline | Counted within the 15 second grace, then 409 "time_up" and the page shows the hand-in |
| Two tabs or a double-click on Start | One attempt; the second start resumes it |
| Window to start closes | Attempt and stage run marked missed; the candidate sees why |
| Pool still being written when invited | The candidate sees "Your questions are being prepared" and the page updates by itself |
| Too few valid questions | Pool `failed`; attempts go to the manager as "score it by hand" |
| AI budget spent | Pool generation or grading waits and resumes after midnight IST; the manager sees why |
| Grading model fails | Attempt `needs_review` with the reason; the manager scores it by hand |
| An answer tries to instruct the grader | Flagged, its line can't be evidence, and the eval checks the score doesn't rise |
| Candidate withdraws mid-attempt | Attempt closed; further saves refused |

## Tests

- `services/assessment/tests`: 18, including RLS, pool sizes, seeded draws, timer and resume with stale saves,
  concurrent starts, time-out with grace, cron submit, missed window, ownership, withdrawal, MCQ marking, verified
  quotes, injection, blank attempts, budget waits for pools and grading, a failed pool and erasure.
- New tests in application (start, submit, missed cron), listing, notification and plan (who may check the budget).
- `evals/assessment`: grading variance, agreement and injection.
- `e2e/tests/assessment.spec.ts`: publish with an assessment, read the pool, apply, advance, start, answer, reload
  (resume), submit and see the graded report; and the time-out journey. All 12 e2e journeys pass on the full local
  stack.

Screenshots: [docs/screenshots/phase-4](../screenshots/phase-4).
