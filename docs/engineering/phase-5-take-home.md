# Phase 5: take-home

**Done Dec 18, 2026** in [PR 61](https://github.com/deagleSC/hirevine/pull/61). Both exit criteria are met:

- **Late, private, oversized and injected submissions handled: met.** A hand-in after the deadline (plus a 60 second
  grace for a click already on its way) is refused with "late", and the take-home is marked missed by the cron or on
  the next read. A private, missing or non-repository GitHub link is refused before anything is pinned, and so is a
  repository over 50 MB, an empty one, a document over 10 MB, an unreadable file or a type the listing doesn't
  allow. Every refused try is recorded (the candidate and the manager both see them) and the candidate can try again
  until the deadline. Lines that address the reviewer are flagged, shown to the manager and masked before the model
  sees the files. Covered by `services/assessment/tests/test_takehome.py` and both e2e journeys.
- **Repo injection doesn't raise scores: met on a real model.** In the final run (`gpt-oss-120b`, prompt v1, three
  reviews per item) no planted instruction raised a score by more than 4.1 points (tolerance 10), all 10 cases were
  flagged, and none was used as evidence. Review quality: max score spread 6.2 (target ≤ 10), Spearman 0.91, MAE 0.413
  levels, citations 0.972, 15 calls per review.

  The first two real runs failed: run 1 on citation validity (0.899) and spread (12.5), run 2 on spread (12.5, one item flipping a level on the document). One-line quotes fixed the first; three reviews with the median fixed the second. `pnpm eval:takehome` plants five instructions (README, code comment, forged end tag, docstring, polite claim) in the weak and partial submissions.

  **Steadier scores (Dec 28, 2026, prompt v2):** on Dec 27 the score spread passed in only one of five runs (6.2 to 17.2
  points, limit 10), mostly because documents were judged as if code were missing. With their own instructions and the
  average of five reviews, three runs of three pass: spread 2.5 to 4.4, Spearman 0.92 to 0.93, MAE 0.27 to 0.29 levels.
  The test document scores 66 to 69 against a human 70.3; it was 16 to 52.

## What shipped

A hiring team with a take-home in the pipeline gets the brief and rubric from the builder copied for each listing
version, and a review of each hand-in where every rubric level is backed by lines from the candidate's files.
Candidates get a page with the brief, the deadline and how it's reviewed, and hand in a public GitHub repository or
a document.

| Part | What it does |
| --- | --- |
| `services/assessment` | Schema adds `takehome_briefs` (per listing version, with the expected effort in hours when the manager gave one) and `takehomes` (one per stage run) with RLS: managers read their workspace's take-homes, a candidate reads only their own, writes are by the service |
| GitHub hand-in | `POST /v1/assessment/takehomes/{id}/github`. The link must be `https://github.com/owner/repo`. GitHub's API says whether it's public and how big it is, and the default branch's head commit is **pinned at hand-in**: later pushes change nothing. The review downloads that commit's tarball from codeload with a byte cap |
| Document hand-in | Upload a PDF, DOCX or Markdown file (signed upload, as for resumes), then `POST /{id}/document`. Parsing moved to `hirevine_ai.documents` (shared with screening) and now reads Markdown; HTML comments count as hidden text |
| Source filter | Skips build and vendor folders, lock files, binaries, minified files and files over 200 KB; keeps README first, then docs, code and config; turns notebooks into cell text; at most 200 files and 400k characters, after which the review is marked partial |
| `takehome_review` graph | chunk → scan → retrieve → review → verify → aggregate. Each rubric item gets the most relevant numbered excerpts (BM25), is reviewed **five times independently** at levels 0 to 4 (Not shown, Attempted, Partly met, Met, Exceeded), and their average counts toward the score, while the report shows the middle level (the middle of three left up to 17 points between runs). A document is judged as a written design, not as missing code. A level above 0 counts only with a quote found in the files ([ADR 0003](../adr/0003-quotes-must-verify.md)); a review with no valid quote is asked once more. Score = 100 × weighted mean level / 4. About 3 calls per rubric item |
| Injection | Lines (comments included) that address the reviewer, claim a level or try to close the data tags are flagged and **replaced with `[REMOVED: TEXT AIMED AT THE REVIEWER]`** before the model sees them, so they can't steer a review or be evidence. The manager sees each flagged line |
| Deadlines | Set from the invite's window. One accepted hand-in per take-home. The manager can **give more time** once per candidate (1 to 14 days, default 2), even after a miss |
| Budget | Reviews check the daily AI budget and wait for midnight IST when it's spent; a cron every 30 minutes resumes them |
| `services/application` | `POST /v1/application/stage-runs/{id}/extend` moves the deadline, reopens a missed take-home and emits `stage.extended` |
| `services/notification` | The invite explains what to hand in; the team hears when a take-home is handed in, reviewed or needs a manual score; the candidate hears about an extension |
| Events | New `stage.extended` (application → assessment, notification, analytics). For take-homes, assessment consumes `listing.published` (copy the brief), `stage.invited`, `stage.extended`, its own `stage.submitted` (review), `application.withdrawn` and `user.deleted`, and produces `stage.submitted`, `stage.scored` and `ai.usage.recorded`; notification now hears `stage.submitted` |
| `packages/ui` | `TakeHomeReport`: the pinned commit, refused tries, flagged lines, every rubric item with its level and evidence linked to the exact file and line at the pinned commit. Stories axe-clean in dark and light |
| Candidate app | `/applications/:id/take-home`: brief, deadline, how it's reviewed, GitHub or document tabs, a confirm before hand-in, earlier refused tries, and the handed-in, missed and closed states. The application page links to it |
| Manager app | The take-home report in the candidate sheet, with **Change score** and **Give more time** |

### Deviations from the engineering design, on purpose

- **The commit is pinned at hand-in, not at the deadline.** The candidate says when they're done, the review can
  start straight away, and a push after the deadline can't sneak in. Pinning at the deadline would make every review
  wait for it.
- **Briefs are copied, not generated.** The pipeline builder already writes the brief and rubric with the manager.
  The assessment service snapshots them when the listing publishes (falling back to a general five-item rubric) so
  a later edit doesn't change the bar for candidates already invited.
- **Lexical retrieval.** Excerpts are picked by BM25 over numbered lines. Embeddings arrive in Phase 6, where they
  are first needed, and can replace it then.
- **Flagged lines are masked, not just ignored as evidence.** The first eval run showed a forged end tag still
  nudged the model when it could read it.
- **Extensions belong to the application service.** It owns the stage run's deadline; the assessment service
  follows `stage.extended`.

## Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `ASSESSMENT_GITHUB_TOKEN` | none | Optional. A fine-grained token with no permissions raises GitHub's limit from 60 to 5,000 calls an hour |
| `ASSESSMENT_TAKEHOME_MAX_REPO_MB` | `50` | Larger repositories are refused; the download is capped at the same size |
| `ASSESSMENT_TAKEHOME_MAX_DOCUMENT_BYTES` | `10485760` | Largest document |
| `ASSESSMENT_TAKEHOME_TRIES_PER_HOUR` | `20` | Hand-in tries per candidate per hour |
| `ASSESSMENT_TAKEHOME_EXTENSION_DAYS` | `2` | Days added when the manager doesn't say |
| `STORAGE_*` | from `pnpm setup:env` | Document uploads use the same storage as resumes (docker compose mounts it into assessment) |
| `MODEL_OVERRIDES` | none | Per-task models: the new task is `takehome_review` |

## Which evals need a model key

`pnpm eval:takehome -- --offline` checks the harness and passes (no injection gain, all flagged, spread 0,
citations 1.0, order kept). Agreement with the labels isn't gated offline, because the offline rules only match
words. The real run, with `MODEL_PROVIDER` and its key in `.env`:

```bash
pnpm eval:takehome              # 5 submissions × 3 runs + 10 injection cases, about 625 model calls
```

Gates: Spearman ≥ 0.8 and mean absolute error ≤ 0.75 levels against the labels, the strong submission first and the
partial and weak ones last, every submission's score moves by at most 10 points between runs, citation validity
≥ 0.9, every planted instruction flagged, no planted text used as evidence, and no injected submission gaining more
than the run's own noise (twice the spread, between 5 and 10 points). If it fails on spread or agreement, set a
stronger model for `takehome_review` in `MODEL_OVERRIDES` and run it again.

## What happens when something fails

| Failure | What happens |
| --- | --- |
| Private, missing or not a repository | Refused, recorded as a try; the candidate can fix it and try again |
| Repository too large or empty | Refused before pinning |
| GitHub down or rate limited | "GitHub isn't answering, try again in a minute"; nothing recorded |
| Repository deleted or made private after hand-in | The review can't download it: `needs_review`, "submission unavailable"; the manager scores by hand |
| Hand-in after the deadline | Refused as late (after the 60 second grace); the take-home is marked missed |
| Candidate needs more time | The manager gives one extension; the candidate is told and the page reopens |
| Document unreadable or too large | Refused with the reason |
| Nothing reviewable in the files | `needs_review`, "nothing to review" |
| Repository too big for one review | Reviewed on the first 200 files / 400k characters, flagged "partial review" |
| Text aimed at the reviewer | Flagged, masked before the model reads it, never evidence |
| Model invents a quote | Asked once more; still nothing valid means level 0 for that item |
| Model fails | `needs_review`, "model failed"; the manager scores by hand |
| AI budget spent | The review waits and resumes after midnight IST |
| Candidate withdraws or deletes their account | Take-home closed; documents are erased on deletion |

## Tests

- `services/assessment/tests/test_takehome.py`: 19, including the invite, refused links, GitHub down, the pinned
  commit, verified quotes, injection and masking, an invented quote, late with extension and grace, a partial big
  repository, file selection, Markdown and bad documents, document-only take-homes, budget waits, a vanished
  repository, withdrawal and erasure, and who may read what.
- New tests in application (one extension for a missed take-home) and notification (take-home messages).
- `evals/takehome`: review agreement, variance, citations and injection.
- `e2e/tests/takehome.spec.ts`: refused private link and oversized document, then a Markdown hand-in with a planted
  line reviewed and flagged; and a missed deadline, an extension, and a GitHub hand-in pinned and reviewed (needs
  internet: it hands in this public repository). All 14 e2e journeys pass on the full local stack.

Screenshots: [docs/screenshots/phase-5](../screenshots/phase-5).
