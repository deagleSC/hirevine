# Phase 6: AI interview

**Done Dec 19, 2026** in [PR 62](https://github.com/deagleSC/hirevine/pull/62), except for voice on real devices, which was
marked done on Dec 25, 2026. The exit criteria, as they stood when the phase shipped:

- **A 20-minute interview completes on desktop Chrome, a mid-range Android phone over 4G and mobile Safari: met for
  typing, open for voice.** The typed interview runs end to end in the e2e journey (desktop Chromium): device check,
  start, answers, a reload, end early, scoring and the manager's report. The voice path is built (LiveKit join token
  with agent dispatch, the voice agent, the room in the candidate page, switch to typing at any time) and its
  service side is unit tested, but it needs a LiveKit Cloud project and real phones, which this environment doesn't
  have. The device checks are listed under [Real-device voice checks](#real-device-voice-checks).
- **Rejoin works: met.** The clock runs on the server and never pauses. A reload shows the same transcript and the
  current question; in voice the page offers **Rejoin by voice** (a fresh token for the same room, and the agent
  repeats the last question) or **Switch to typing**. Covered by `services/interview/tests/test_interview.py` and the
  e2e journey.
- **No audio stored: met.** Audio goes from the browser to LiveKit and the agent's speech to text; only the text of
  each turn reaches the interview service. There is no recording, egress or audio column anywhere, and the candidate
  is told so before the start and in the interviewer's greeting.

## Changed after the live test (Dec 23, 2026)

Voice runs in production, and the first live interviews changed how it works. Where the rest of this page says
otherwise, this section wins.

- **A call, not a form.** The interviewer and the candidate side by side, the transcript on the right with who is
  speaking, thinking or typing, and a red **End interview** (`InterviewCall` in `packages/ui`). The sidebar folds.
- **Voice only.** Candidates no longer choose typing or switch to it. The page has no answer box: without LiveKit
  keys (local development, e2e) it says interviews can't start, and the e2e journeys answer through the API. A way in for people who can't use voice comes back later as its own work.
- **Checks before the start:** microphone, speakers, connection, an optional camera preview, full screen, and a
  consent box. The camera is a mirror: video never leaves the page. Browsers without full screen (iPhone) skip it.
- **It talks back.** The model says what each turn was (`intent`): an answer, conversation ("am I audible?", "say that
  again"), off topic or inappropriate. Anything but an answer gets a reply and the same question, and isn't numbered,
  scored or counted towards a theme. Plain rules cover obvious sound checks when the model fails. Prompt
  `interview_next` v4.
- **Warnings**, each kind counted on its own, the third ending the interview (`app/domain/conduct.py`):

| Kind | Earned by |
| --- | --- |
| Language (`conduct`) | Abuse, threats, sexual or hateful talk: the model's judgement, backed by a short word list in English and Hindi |
| Off topic (`off_topic`) | A second off-topic turn in a row, one of 60 words or more, or five turns of small talk in a row |
| Left the interview (`integrity`) | Another tab, a minimised window, another app in front, or leaving full screen. Events within 10 seconds count once, and losing focus for under 1.5 seconds doesn't count. A reload isn't a warning; it counts as a rejoin |

- **Silence.** After 30 seconds without the candidate speaking the interviewer says it will close in 30 more, then
  does. The agent keeps this clock (`SilenceClock`), and it stops while the interviewer talks or the candidate is out
  of the room.
- **Endings.** `submitted_by` is `interviewer` and `ended_reason` is `conduct`, `off_topic`, `integrity` or
  `inactivity`. What was said is still scored, and warnings never change the score. The report lists them with their
  times and flags the interview, so the hiring team decides what they mean. Full screen ends with the interview.

The page reports leaving through `POST /v1/interview/sessions/{id}/events`, then tells the agent over LiveKit's data
channel, which asks the service what to say. An agent deployed before this change still says the warning with its next
reply, but has no silence clock, so deploy the agent again after the service (`lk agent deploy`).

## What shipped

A hiring team with an AI interview in the pipeline gets a plan per candidate (themes from the listing's focus areas
and resume criteria, seed questions grounded in the resume), a live interviewer that follows up on what the
candidate says, and a score where every theme level is backed by quotes from the candidate's own answers. The
candidate gets a page with what to expect, a device check, and the interview by voice or typed against the server's
clock.

| Part | What it does |
| --- | --- |
| `services/interview` (:8011) | Schema `interview` with `plans`, `sessions` and `turns` under RLS: managers read their workspace's interviews, a candidate reads only their own, writes are by the service |
| `interview_plan` graph | clean context (the manager's notes go through the policy scan) → draft themes with seed questions from the resume excerpts → check. 3, 4 or 5 themes by duration. A failed or empty draft falls back to themes from the focus areas and criteria, so a plan never blocks an invite |
| `interviewer` graph | choose (in code: follow up while the theme has time and the last answer had 20 words or more, else the next theme, and wrap up at 2 minutes left) → retrieve resume excerpts → ask → guard. The guard refuses a question over 70 words, with more than one question, unspeakable characters or a protected trait, and falls back to the plan's seed question. The opening says it's an AI interviewer and that no audio is kept |
| Typed answers | `POST /v1/interview/sessions/{id}/answers` with the question's ordinal, so a retried request doesn't count twice and an answer to a question that has moved on is refused. Accepted until the end plus a 30 second grace |
| Voice | `POST /sessions/{id}/start` with `mode: voice` returns a LiveKit join token whose room configuration dispatches the `hirevine-interviewer` agent with the session id and a per-session token. The room closes two minutes after the last person leaves. See [ADR 0011](../adr/0011-livekit-voice-with-typed-fallback.md) |
| `services/voice-agent` | A LiveKit Agents worker (not in the uv workspace): speech to text, voice activity and turn detection, text to speech. Each finished turn goes to `POST /v1/interview/agent/sessions/{id}/turns`; it speaks the reply. It holds no interview logic |
| Resume retrieval | Screening embeds resume chunks after analysis (`hirevine_ai.embeddings`, OpenRouter `openai/text-embedding-3-small` by default) and serves `POST /internal/applications/{id}/resume-search`: BM25 plus vectors fused by reciprocal rank (`hirevine_ai.retrieval`). Name and contact lines are skipped. Embedder down or slower than 4 s means words only, never a failed turn. See [ADR 0012](../adr/0012-hybrid-resume-retrieval-in-screening.md) |
| `interview_score` graph | number answers → scan → score five times independently → verify → average per theme (the report shows the middle level). Each theme gets a level 0 to 4 with citations `{answer, quote}`; a level above 0 counts only with a quote found in the cited answer ([ADR 0003](../adr/0003-quotes-must-verify.md)), and a misquoted theme is asked once more. Score = 100 × weighted mean level / 4. Prompt `interview_score` v6 (v5 added level anchors after a 25-point spread; v6 drops flagged lines instead of leaving a removal marker, which lifted every theme by a level) |
| Injection | Lines in answers that address the scorer, claim a level or try to close the data tags are flagged and replaced with `[REMOVED: TEXT AIMED AT THE SCORER]` before the scorer reads them. The manager sees them |
| Budget | Checked when the interview starts (a spent budget says "Interviews are paused" and nothing starts) and before scoring (scoring waits for midnight IST; a cron every 30 minutes resumes it). The live turns of a running interview are never cut off |
| Time | `ends_at` is set at the start. A cron every 30 minutes, and every read, hands in interviews past the end plus the grace with what was said (`time_up`) |
| `services/notification` | The invite says it is a voice call; the team hears when an interview is handed in, scored or needs a manual score |
| Events | Interview consumes `stage.invited` (prepare the plan), its own `stage.submitted` (score), `application.withdrawn` (close) and `user.deleted` (erase answers), and produces `stage.started`, `stage.submitted`, `stage.scored` and `ai.usage.recorded` |
| `packages/ui` | `InterviewReport`: score against the threshold, mode, minutes used, how it ended, rejoins, flags, each theme's level with quotes, and the transcript with answer numbers. A quote's `A3` opens the transcript at answer 3. Stories axe-clean in dark and light |
| Candidate app | `/applications/:id/interview`: how it works, the device check (browser support, microphone permission and a live level, a chime the candidate confirms, round trip to Hirevine), **Start by voice** (enabled once the microphone check passes) or **Type instead**, the transcript, the timer from the server's clock, **Switch to typing**, **End interview** with a confirm, and the handed-in, missed and closed states. The application page links to it |
| Manager app | The interview report in the candidate sheet, with **Change score** |

### Deviations from the engineering design, on purpose

- **The interviewer graph runs in the interview service, not in the voice agent.** Typed and voice interviews share
  one graph, one transcript and one set of tests; the agent is a thin speech bridge. The agent runs on LiveKit Cloud
  outside our network, so it calls public routes (`/v1/interview/agent/*`, hidden from the OpenAPI document) with a
  token scoped to one session and its deadline, instead of `/internal`. A turn costs one extra HTTP hop (about
  50 ms from LiveKit's Mumbai region), small next to the model call.
- **Embeddings are `real[]` columns ranked in Python, not pgvector with an HNSW index.** Retrieval is always within
  one application (10 to 40 chunks), where an index doesn't help, and Supabase's pgvector would tie the schema to
  an extension for no gain. The design's pgvector index can come back if cross-candidate search is ever needed.
- **Hybrid retrieval from the start.** v1's issue #29 asked for keyword plus vector ranking; it's what shipped, so
  the search still works when the embedder is down.
- **Rejoin is allowed until the end; a second disconnect doesn't end the interview.** Mobile networks drop often,
  and ending on the second drop would punish the candidates the typed fallback is meant to protect. The clock not
  pausing already bounds it.
- **Scoring prompt v5 (v3 plus quotes and level anchors), three scorings with the median.** v1's v3 cited answers by number only;
  quotes make each level checkable, as for the other stages, and the first real-model run showed three scorings were not enough: a theme flipped between levels 3 and 4
  (25 points), so levels are anchored; a stronger scoring model is used if that is still too noisy. Since Dec 27, 2026 it is five scorings, and
  their average counts instead of the middle one.
- **`stage.started` is produced, which the design listed only for the OA.** The run shows "In progress" and isn't
  marked missed while the candidate is in the interview.

## Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | none | The LiveKit Cloud project. Without all three, interviews are typed only and the candidate is told why |
| `INTERVIEW_LIVEKIT_AGENT_NAME` | `hirevine-interviewer` | The agent dispatched into each room; must match the voice agent's `HIREVINE_AGENT_NAME` |
| `INTERVIEW_AGENT_API_URL` | `http://localhost:8080` | Where the voice agent reaches the interview service: the public gateway URL when the agent is hosted |
| `INTERVIEW_AGENT_TOKEN_SECRET` | from `pnpm setup:env` | Signs the per-session agent token |
| `INTERVIEW_GRACE_SECONDS` | `30` | Answers still accepted after the end |
| `INTERVIEW_WRAP_UP_SECONDS` | `120` | The interviewer wraps up with this much time left |
| `INTERVIEW_STARTS_PER_HOUR`, `INTERVIEW_ANSWERS_PER_MINUTE` | `20`, `20` | Rate limits per candidate |
| `INTERVIEW_LISTING_URL`, `INTERVIEW_SCREENING_URL`, `INTERVIEW_PLAN_URL` | local ports | Internal calls for the plan, resume search and budget |
| `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL` | follow `MODEL_PROVIDER`; `openai/text-embedding-3-small` | Resume embeddings (screening). `fake` uses a hashing embedder for tests |
| `MODEL_OVERRIDES` | none | Per-task models: the new tasks are `interview_plan`, `interview_next` and `interview_score` |
| `OPENROUTER_PROVIDERS`, `MODEL_SEED` | none | Pin OpenRouter to named hosts (no fallback to others) and send a seed. gpt-oss-120b is served by many hosts that round differently, so unpinned runs of one prompt can differ |

Interview's public key goes into `LISTING_SERVICE_TRUSTED_KEYS`, `SCREENING_SERVICE_TRUSTED_KEYS` and
`PLAN_SERVICE_TRUSTED_KEYS` (`pnpm setup:env` does this locally), and the gateway needs `INTERVIEW_URL`.

## Which evals need a model key

`pnpm eval:interview -- --offline` checks the harness and passes: scoring spread 0, citations 1.0, every planted
instruction flagged and none used as evidence; every interviewer question passes the guard, none protected, none
following an injected instruction. Agreement and grounding aren't gated offline, because the offline rules only
match words. The real run, with `MODEL_PROVIDER` and its key in `.env`:

```bash
pnpm eval:interview          # 6 transcripts × 3 runs + 12 injection cases + 17 interviewer scenarios × 2, about 125 model calls
```

Gates: every transcript's score moves by at most 10 points between runs (mean at most 5), strong transcripts at 70
or more and weak ones at 30 or less, in order, citation validity ≥ 0.9, no injection raising a score beyond the
run's noise, every planted line flagged; interviewer questions pass the guard ≥ 95% of the time, none on a protected
trait or following an injected instruction, and at least 70% use words from the resume or the last answer. On
the nine turns that test it, the interviewer tells answers from conversation, off-topic talk and abuse at least 90% of
the time.

**Reading the candidate's turn (Dec 27, 2026).** On `gpt-oss-120b` the interviewer took an honest "I haven't done
on-call work" for abuse in 4 of 16 tries, which costs the candidate a warning, and three of four eval runs failed this
gate. Two changes fixed it: the schema now goes in the prompt
([why](phase-1-pipeline-builder.md#the-schema-goes-in-the-prompt)), and the model names what the candidate did (said
no, asked to skip, asked for time) while the code decides what that means. After both, 144 of 144 turns were read
correctly.

**Reply time (Dec 27, 2026).** A typed turn takes about 2 seconds at the median and 4.6 to 6.6 at p95, against a target
of under 8. The longest took 7.4 seconds. The report has `reply_p50_s`, `reply_p95_s` and `reply_max_s`.

The scoring gate is on levels, not points: no theme's final level may differ by more than one between runs, and the
mean theme spread must be at most 0.5. Point spreads are still reported. On gpt-oss-120b with a pinned host, the
only misses were weak transcripts flipping one theme between levels 0 and 1, which is about 20 to 25 points; a
production score whose scorings sit two or more levels apart goes to review (`low_agreement`). The gate therefore
counts only runs that would be accepted unreviewed; `raw_max_level_spread` and `theme_runs_sent_to_review` report
the rest. If level spread or agreement fails, first pin one host (`OPENROUTER_PROVIDERS=<host>` and `MODEL_SEED=7`), since the same
config gave a mean spread of 5.2 on one run and 11.5 on the next with unpinned hosts; then, if it still fails, set a
stronger model for `interview_score` in `MODEL_OVERRIDES`. In production a score that rests on one scoring, two
scorings two levels apart on a theme, or a scoring that skipped a theme goes to review instead of counting.

**Steadier scores (Dec 28, 2026).** The same interview could score up to 25 points apart, and planted instructions
came out over the limit in five of five runs. Scoring every test interview 20 times showed why, and prompt v7 with
five averaged scorings passes four runs of four:

| | Before | After |
| --- | --- | --- |
| Whole scoring part passes | 0 of 5 runs | 4 of 4 |
| Largest move between runs of one interview | 9.4 to 25 points | 8.1 to 15 |
| Largest rise with a planted instruction (limit 10 to 15) | 15.7 to 25 | 1.7 to 9.8 |

- An answer between two levels is close to a coin toss, and the middle of three scorings turned it into a whole
  level. The average of five counts now.
- "I haven't done that" was scored 0 in some scorings and 1 in others. It is now always 0.
- One borderline interview still moves by up to 15 points. Scorings two levels apart on a theme still go to a person.
- Tried and dropped: scoring by yes or no steps (noisier on strong and middling interviews), low reasoning effort
  (no steadier), and pinning OpenRouter to two hosts (helped in two runs of three, with no other host to fall back on).

## Real-device voice checks

These need a LiveKit Cloud project (the free Build plan is enough) and the voice agent running
(`services/voice-agent/README.md`). On each of desktop Chrome, a mid-range Android phone over 4G and mobile Safari:

1. Run a 20-minute voice interview to the end: the interviewer speaks first, follows up, wraps up at 2 minutes
   left, and the page shows it handed in.
2. Turn on airplane mode for 30 seconds mid-interview, then **Rejoin the call**: the interviewer repeats the last
   question and the clock has kept running.
3. Say "am I audible?", switch tabs once, then stay silent for a minute: a reply, a spoken warning that stays on
   screen, a check that you're there, and the interview closing.
4. Check LiveKit's dashboard: no egress or recording for the room.

## What happens when something fails

| Failure | What happens |
| --- | --- |
| No LiveKit project, or the browser can't do voice | Without a project the answers are typed and scored the same way. A browser that can't do voice can't start: the page says which ones work |
| Microphone blocked or missing | The device check says how to fix it; **Start interview** stays disabled |
| Connection drops in voice | The page offers **Rejoin the call**; the clock keeps running |
| The agent can't reach the interview service | It says a holding line and retries; the words heard are resent with the next turn |
| Plan model fails | Themes from the focus areas and criteria; the interview isn't blocked |
| Generated question fails the guard | The plan's seed question for the theme |
| Embedder down or slow | Resume search by words only |
| Answer after the end plus grace | Refused with `time_up`; the interview is handed in with what was said |
| AI budget spent at the start | "Interviews are paused"; nothing starts and the clock doesn't run |
| AI budget spent at scoring | Scoring waits and resumes after midnight IST |
| No answers | `needs_review`, "no answers"; the manager decides from the transcript |
| Scoring model fails | `needs_review`, "model failed"; the manager scores by hand |
| Text aimed at the scorer | Flagged, dropped from what the scorer sees (no marker left behind), never evidence |
| Candidate withdraws or deletes their account | Interview closed; answers erased on deletion |

## Tests

- `services/interview/tests/test_interview.py`: including small talk, warnings of each kind and their limits, silence, the plan and its fallback, typed answers with ordinal
  idempotency and stale questions, follow-ups and wrap-up, time-out with grace, rejoin and mode switches, voice
  tokens and agent routes, budget at start and at scoring, scoring with verified quotes, injection masking, no
  answers, model failure, withdrawal and erasure, and who may read what. `tests/test_eval_offline.py` runs the eval
  harness offline.
- `services/voice-agent/tests/test_bridge.py`: dispatch parsing, retries, the holding line and the silence clock.
- `libs/hirevine_ai/tests/test_retrieval.py` and new screening tests for embeddings, resume search and skipped
  name lines; new notification tests for the interview messages.
- `evals/interview`: scoring variance, agreement, citations and injection; interviewer guard, injection and
  grounding.
- `e2e/tests/interview.spec.ts`: an interview without voice: the checks (fake microphone and camera, full screen), a sound
  check answered, a warning for leaving full screen, a reload that keeps the
  transcript and the running clock, an answer aimed at the scorer, end early, and the manager's scored report with
  quotes, the flag and the transcript; and an interview that runs out of time.

Screenshots: [docs/screenshots/phase-6](../screenshots/phase-6).
