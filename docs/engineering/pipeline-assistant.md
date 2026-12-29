# Pipeline assistant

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

Tests: `services/builder/tests/test_assistant.py` (links, names never in any prompt, unknown ids, workspace isolation) and
the snapshot test in `services/application`.
