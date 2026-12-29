# Phase 1: pipeline builder

**Done Dec 17, 2026** in [PR 52](https://github.com/deagleSC/hirevine/pull/52). Both exit criteria are met: a JD becomes a published five-node pipeline in about 5 seconds in the e2e test (the bound is 5
minutes), and the builder eval scores 100% on the live model against a 90% target.

## What shipped

A manager pastes a JD. The builder drafts the listing and a five-step pipeline (resume analysis, take-home, online
assessment, AI interview, outcome), flags biased lines, takes edits in chat or in the form view, and publishes
within the free plan's 2 listings.

| Part | What it does |
| --- | --- |
| `libs/hirevine_pipeline` | The pipeline definition and its rules, typed patch operations with readable diffs ("Online assessment: time limit (minutes) 30 → 45"), and the rule-based policy scan (age, gender, nationality, language, religion, caste, marital status, disability, appearance) |
| `services/listing` (:8003) | Listings, versioned pipelines (every chat or form edit is a new version), policy flags with confirm-with-reason, and the publish saga (blockers, plan reservation, `listing.published`). Plan limits were a stub in this phase; the plan service replaced it in Phase 3 |
| `services/builder` (:8004) | `builder_agent` in LangGraph, streamed as the AI SDK UI message stream. Suggested changes are stored and applied only when the manager presses Apply |
| Events | `pipeline.patch.approved`, `pipeline.versioned`, `listing.published` |
| `packages/ui` | AI Elements (`conversation`, `message`, `prompt-input`) and the `PipelineCanvas` block; `AppShell` gets `fill`. Stories for both, axe-clean in dark and light |
| Manager app | Listings (`/`), New listing chat (`/listings/new`), listing editor (`/listings/$id`) with chat on the left and Pipeline, Details and History tabs on the right. The Phase 0 platform check moved to `/platform` |

### The builder graph

- **New listing:** classify input → draft listing → draft pipeline → `jd_policy_check` → create the listing through
  the listing service.
- **Edit:** load the pipeline → propose a patch → validate it against the pipeline (one retry with the error) →
  store it as a proposal. The pipeline changes only when the manager presses Apply on the "Suggested change" card.
- A `remove_node` operation only goes through when the request asks for a removal (drop, remove, skip, "don't
  need", without and similar). Otherwise it is treated as an invalid change and retried, so a settings request can
  never delete a step.

- **"Only keep the interview"** suggests removing the other optional steps, and still refuses to remove the step it names.
- **"Looks good to me"** opens the same publish dialog as the **Publish** button. The chat never publishes by itself, and
  asks to apply or discard a waiting change first.

### After publishing

A published listing and its pipeline can't change: edits return `409 listing_published`, or `listing_locked` once a
candidate has applied (`jobs.first_applied_at`, set from `application.submitted`). The page drops the chat and shows the
details as text.

### Deviations from the engineering design, on purpose

- Typed patch operations instead of RFC 6902 JSON Patch: they validate per step, describe themselves for the diff,
  and are what the v1 override agent's eval measured.
- No LangGraph checkpointer: the thread, messages and proposals tables hold the state, and the approve endpoint is
  the interrupt.
- "Contact us" on the plan-limit message opens the support page with the topic chosen.
- `ai.usage.recorded` is not emitted yet; it lands with plan budgets in Phase 3.

## Model configuration

The model factory in `libs/hirevine_ai` is provider-neutral: `.env` picks the provider and models, and no other
code is provider-specific. Restart the backend after a change.

| Variable | What it sets | Default |
| --- | --- | --- |
| `MODEL_PROVIDER` | `openrouter`, `openai` (any OpenAI-compatible endpoint: OpenAI, Groq, Together, vLLM, Ollama, LiteLLM), any provider LangChain's `init_chat_model` knows (`anthropic`, `google_genai`, `bedrock_converse`, `groq`, `mistralai`, `ollama`, ...), or `fake` | `fake` |
| `MODEL_DEFAULT` | `primary,fallback` model ids for that provider | `openai/gpt-oss-20b,openai/gpt-oss-120b` |
| `MODEL_OVERRIDES` | A JSON object of task → `primary,fallback`, for tasks that need another pair. Tasks today: `classify_input`, `draft_listing`, `propose_patch`, `jd_policy_check` | `{}` |
| `OPENROUTER_API_KEY` | Key for `openrouter` | |
| `MODEL_BASE_URL`, `MODEL_API_KEY` | Endpoint and key for `openai` | |
| `STRUCTURED_METHOD` | How typed output is asked for. Empty: JSON schema for OpenAI-compatible endpoints, the provider's own default elsewhere | empty |
| `STRUCTURED_STRICT` | Set `false` for providers that reject strict JSON schemas | `true` |
| `MAX_OUTPUT_TOKENS`, `REQUEST_TIMEOUT_S` | Output cap, and the longest silence while an answer arrives | 4096, 45 |
| `ATTEMPT_DEADLINE_S` | The longest one attempt may take from start to finish; then it is tried again | 75 |

| Provider | `.env` | Install once |
| --- | --- | --- |
| OpenRouter | `MODEL_PROVIDER=openrouter`, `OPENROUTER_API_KEY` | nothing |
| Any OpenAI-compatible endpoint | `MODEL_PROVIDER=openai`, `MODEL_BASE_URL`, `MODEL_API_KEY` | nothing |
| Anthropic | `MODEL_PROVIDER=anthropic`, `ANTHROPIC_API_KEY` | `uv sync --extra anthropic` |
| Gemini | `MODEL_PROVIDER=google_genai`, `GOOGLE_API_KEY` | `uv sync --extra gemini` |
| AWS Bedrock | `MODEL_PROVIDER=bedrock_converse`, AWS credentials and `AWS_REGION` | `uv sync --extra bedrock` |
| Groq | `MODEL_PROVIDER=groq`, `GROQ_API_KEY` | `uv sync --extra groq` |

Docker images and CI install only the base dependencies, so add the extra wherever a non-OpenAI-compatible provider
runs. `MODEL_PROVIDER=fake` is refused outside `APP_ENV` local, test and preview. Only OpenRouter has run against a
live model so far; the other providers are covered by unit tests only, so re-run the eval after switching.

**Moving to Bedrock** (the AWS move) needs no code change: set `MODEL_PROVIDER=bedrock_converse` and Bedrock model
ids in `MODEL_DEFAULT`, request model access for the account, give the services an IAM role, install the `bedrock`
extra in the images, and run the eval. Bedrock's structured output differs a little from OpenRouter's, so
`STRUCTURED_METHOD` or `STRUCTURED_STRICT=false` may be needed.

## Builder eval

`pnpm eval:builder` runs 63 cases: 44 chat edits, 8 input types, 8 policy cases and 3 drafts. On paid
models pass `--rpm 0 --parallel 10` (the default 15 a minute suits free tiers) and `--repeat 3`, which runs every case
three times in about a minute. `--limit N` takes a sample, and `--offline` checks the harness on the fake model. Reports go to `evals/builder/reports/`.

The live site's setup, `openai/gpt-oss-120b` with `openai/gpt-oss-20b` as fallback, on Dec 27, 2026, three runs of
every case:

| Run (Dec 27, 2026) | Score | Edits | Inputs | Policy | Drafts |
| --- | --- | --- | --- | --- | --- |
| With the schema shown to the model | 100% (189/189) | 132/132 | 24/24 | 24/24 | 9/9 |
| After the prompt fixes and shorter deadlines | 100% (189/189) | 132/132 | 24/24 | 24/24 | 9/9 |
| Before any change | 98% (186/189) | 132/132 | 22/24 | 24/24 | 8/9 |

What the first run showed, and what was done:

- **A short job description was taken for a chat message** (twice). The prompt now says that a role with duties and
  requirements is always a job description.
- **A title came back with the company or place in it.** The prompt asks for the role name only.
- **Look-alike characters** (narrow spaces, non-breaking hyphens) are turned into plain ones, so "mid-level" can be
  searched for.
- **One answer took 70 seconds** because a host was stuck. Chat edits give up after 15 seconds and drafts after 30,
  then try again with twice as long.

### The schema goes in the prompt

`structured()` adds the output's JSON schema to the system message. All of OpenRouter's hosts hold the answer to the
schema's shape, but many never show it to the model, so it picks between labels without seeing what they mean. The
same interviewer prompt got 18 of 18 turns right on five hosts and between 0 and 11 of 18 on the other ten. With the
schema in the prompt no host picked a wrong label.

### Earlier runs

| Run (Dec 17, 2026) | Score | Edits | Inputs | Policy | Drafts |
| --- | --- | --- | --- | --- | --- |
| After the operation guard and examples | 97% (59/61) | 40/42 | 8/8 | 8/8 | 3/3 |
| After the first prompt fixes | 95% (58/61) | 39/42 | 8/8 | 8/8 | 3/3 |
| First run on a paid model | 89% | 35/42 | 8/8 | 8/8 | 3/3 |

These runs used OpenRouter with `openai/gpt-oss-20b` as primary and `openai/gpt-oss-120b` as fallback. `:free`
models returned 429s too often to finish a run. A single run varied by a case or two.

The two misses in the 97% run, and what was done:

- **e35, "Resume threshold 65 and OA threshold 70":** the model returned only the first change. The prompt now says
  two changes need two operations, with an example. Right in every run on Dec 27.
- **e22, "Weight the interview at 40%":** not a wrong answer. The reply ran to the provider's 8,192-token limit and
  couldn't be parsed. The 4,096-token cap and a one-line weight example should stop it; if it recurs, the provider
  is ignoring the cap and the fix is another primary model.

Earlier misses (a `remove_node` for "30 questions" or "add a criterion", a stray `node` field on
`update_assessment`) are fixed by worked examples per operation shape and the removal guard above.

## What happens when something fails

Nothing in the pipeline changes unless the manager presses Apply, so a failure never leaves it half-edited.

| Where | What goes wrong | What the manager sees |
| --- | --- | --- |
| Model call | Bad shape, cut off, timeout, 400/404/429 | Nothing yet: one more try on the same model, then the fallback model. A stuck host is given up on after 15 seconds for a chat edit and 30 for a draft, and each later try gets twice as long |
| Edit turn, change invalid | Operations don't apply to the current pipeline | The agent retries once with the error. If it still fails: "I couldn't turn that into a change the pipeline allows. Try naming the step and the value." No proposal card |
| Edit turn, removal not asked for | The model answers a settings request with `remove_node` | Treated as an invalid change: one retry, then the message above |
| Edit turn, nothing to change | A question, an unclear request, or a value already set | The reply text only, no proposal card |
| Whole turn fails | Both models down, bad key, quota | "Something went wrong while working on that. Try again." |
| Listing service unreachable during a turn | Network error | "We couldn't reach the listing service. Try again in a moment." |
| Apply | The pipeline changed since the suggestion | 409 "The pipeline changed since this was suggested"; the card shows "Couldn't apply"; ask again |
| Apply, listing service down | Network error on approve | 202: the approval is saved and applies from `pipeline.patch.approved` when the service is back |
| Browser | Request fails, or a turn is already running | A "That message didn't go through" note with Dismiss |
| Publish | Open policy flags, or the plan's 2 listings used | The publish dialog says what blocks it; at the limit, "The free plan allows 2 listings" with a Contact us link. The draft stays saved |

## Tests

- `uv run pytest` in `libs/hirevine_pipeline` (28), `services/listing` (13: RLS, versions and conflicts, policy
  confirm, publish saga including 5 concurrent publishes → exactly 2), `services/builder` (15).
- `pnpm test`: Storybook a11y in dark and light, including *Blocks/Pipeline canvas* and *AI/Builder chat*.
- `pnpm test:e2e`: JD to published pipeline with a chat edit, a form edit and two policy confirmations (asserts under
  5 minutes), and the third-listing refusal.
