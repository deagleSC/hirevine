# UI feedback round and the pipeline assistant

**Done Dec 20, 2026** in [PR 63](https://github.com/deagleSC/hirevine/pull/63): thirteen changes from testing Phases 0 to 6 locally. Two were design questions, decided before building: manager notifications **roll up per
listing**, and the pipeline chat is **for hiring managers**.

## Candidate app

| Change | What it is now |
| --- | --- |
| Job board | One column of job cards instead of two |
| Markdown | Job descriptions, take-home briefs and the manager's locked listing details render as Markdown (`packages/ui` `blocks/markdown`, Streamdown in static mode with raw HTML dropped) |
| Job page | The title, company, location and the **Apply** button sit in a header that stays at the top while the page scrolls |
| Full width | Apply, application, take-home, assessment and interview pages use the full content width, like the rest of the app |
| How it's reviewed | Its own card under the brief: one tile per rubric line with its share of the score (from the rubric weights) and a bar, then the AI review notice |

## Notifications (both apps)

| Change | What it is now |
| --- | --- |
| Open to read | Opening a notification, from the bell or the notifications page, marks it read (`POST /v1/notification/notifications/read` with its id). **Mark all as read** stays |
| Bell | Shows the latest two, then **View all notifications** |
| Notifications page | `/notifications` in the manager and candidate apps: everything, newest activity first, 20 at a time with **Load more** (`NotificationsScreen` in `packages/web-core`) |
| Roll-up | Routine manager news counts into one unread notification per listing and kind: "14 new applications for Backend engineer", "3 resumes analysed for …", "2 candidates handed in the take-home for …". Each event moves it to the top and bumps a count badge. Once read, the next event starts a new one. Notes that need the manager (needs review, applicant limit, plan and moderation changes) stay one per event and open the candidate. Candidates' own notifications never roll up |

The roll-up is migration `services/notification/migrations/0002_rollup.sql`: `group_key`, `count` and `updated_at`
on `notifications`, a unique index on `(workspace_id, group_key)` for unread rows, and lists and the live stream
ordered by `updated_at`. `repo.add_grouped` takes a transaction-scoped advisory lock per group, so two events of
one group can't start two rows. The single-event wording links to the candidate; the rolled-up wording links to
the board. The stream sends a rolled-up notification again each time it counts another event.

## Manager app

| Change | What it is now |
| --- | --- |
| Tables | No hover underline. A row opens what it's about (listings open the editor, the board opens the candidate, the plan's table opens the board, admin rows open the workspace), and the first cell keeps a real link for keyboard and screen-reader users. Several actions go in an **Actions** column of icon buttons with tooltips (`blocks/row-actions`) |
| Candidate reports | A page, `/listings/{id}/candidates/{application}`, instead of a sheet: a tab per stage the candidate reached (resume, take-home, assessment, interview) plus **Answers and history**, opening on the stage they're at (`?tab=` keeps the choice). The resume tab puts the score card beside the redacted resume. **Advance** and **Stop** for this candidate are in the header. Old `?application=` links redirect to the page |
| Locked listings | Once a candidate applies, the listing and its pipeline can't change. The listing service sets `jobs.first_applied_at` from `application.submitted` (new consumer, migration `0004`), refuses form saves, detail edits and chat patches with `409 listing_locked`, and returns `locked: true`. The editor hides the assistant, shows why, opens stages read-only and shows the details as candidates see them |
| Read-only after publish (Dec 20) | Publishing freezes the listing too: changes to a published listing return `409 listing_published`. The page drops the chat, Add stage, Remove and Apply, shows the details as text, and opens a stage's settings beside the canvas (`PipelineCanvas` `layout="horizontal"`) |
| Candidate polish (Dec 20) | My applications lists one card per row at full width. On Apply, the saved-resume option is a secondary button with a file icon instead of a ghost button that read as text |
| Clickable cards (Dec 20) | Job board cards are one link, like application cards and listing rows; the "View job" button and linked title are gone |

## Pipeline assistant

**Ask about candidates** is a chat docked on the left of a published listing, its candidates and each candidate's
page, with a border you drag to resize it. A button on the left edge opens it (whether it's open and its width are
remembered per browser; it starts open from 1400px), and it is one conversation as you move between those pages. On screens under 1280px it opens over the page. It answers questions about that listing's
pipeline: who is waiting on you, where someone is, why they scored what they did, who scored highest, who
withdrew. It reads; it never advances, stops, scores or messages anyone, and says where to do that instead.

| Part | What it does |
| --- | --- |
| `POST /v1/builder/listings/{id}/ask` | One question, streamed as an AI SDK UI message stream (the same format as the builder chat). The conversation lives in the browser: earlier turns come with each question and nothing is stored. Rate limited per manager and per workspace; checks the daily AI budget; usage goes to `ai.usage.recorded` |
| `GET /internal/listings/{id}/snapshot` (application) | Every candidate for the listing with every stage run, for the builder only, under RLS as a manager of the given workspace. The builder is now trusted by the application service (`APPLICATION_SERVICE_TRUSTED_KEYS`, `BUILDER_APPLICATION_URL`) |
| `pipeline_answer` (prompt v1) | The model sees the listing's steps, totals worked out in code, and one compact row per candidate: status, current step and who it's waiting on, each stage's score, threshold and AI suggestion, and what they told us (CTC, notice, city, relocation). It answers in Markdown and cites candidates as `[[C3]]` |
| Names stay out | Candidates are `C1`, `C2`, … in everything the model sees. Names, first or last names that belong to one candidate, emails and candidate links in the manager's question and earlier turns become ids before the call; the reply's ids become links to each candidate's page, and an id that isn't in the listing reads as "a candidate" |
| In the app | An answer's list of people becomes rows joined with the board (stage, status, score), with the evidence behind a score and a way to select them in the candidates table. The model only names people: everything else in a row is live data (`apps/manager/src/lib/answers.ts`, `components/candidate-rows.tsx`) |
| Offline mode | With `MODEL_PROVIDER=fake`, rules answer the common questions from the same data (`app/assistant/offline.py`), so it can be clicked through and tested without a key |

Tests: `services/builder/tests/test_assistant.py` (links, names never in any prompt, unknown ids, workspace
isolation), the snapshot test in `services/application`, the roll-up tests in `services/notification`, and the
lock test in `services/listing`.
