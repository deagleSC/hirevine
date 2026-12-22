# Hirevine roadmap and fresh-repo evaluation

Last updated Dec 22, 2026. Source of truth: [Claude Doc](https://claude.ai/artifact/FMX4Ch2NNjNunKBDQkeuKp); this file is an exported copy.

## Summary

Rebuild in the existing `deagleSC/hirevine` repo on the orphan `refactor/mvp` branch, as the engineering design already plans. Don't create a new repo, and don't start from a SaaS starter template. The starters on the market are TypeScript and Next.js with Clerk or Supabase Auth and Stripe, which conflicts with five owner decisions (Python services, own auth moving to Cognito, Razorpay, no payments at MVP, Vite apps). The parts they save you (sign-in, billing, teams, a marketing page) are a small slice of Hirevine's work, and v1 already has better versions of the hard parts.

The roadmap runs in three phases: the demo phase, the MVP phase, then beyond MVP in three stages:

1. **Demo phase** (Phases 0 to 8 of the engineering design): JD to released outcome for one manager on the free plan, ready to demo. Gate: the demo checklist.
2. **MVP phase** (Phases 9 and 10): password reset and email verification, email notifications, admin invite links, compliance basics for a closed pilot (plain-language notices and consent, retention purge, grievance queue, breach runbook), the observability dashboard and pilot feedback. This is the MVP for real users. Gate: 3 to 5 pilot companies run a real hire end to end.
3. **Beyond MVP: Monetise**: paid plans with Razorpay, commercial hosting (Vercel Hobby forbids commercial use), paid models and LiveKit Ship, a one-off legal review of notices and consent by a freelance lawyer familiar with India's DPDP Act before any wider launch, DPDP compliance before about May 2027. Gate: first paying workspace.
4. **Beyond MVP: Depth and teams**: the company knowledge base (Phase 11), an MCP server for managers’ AI assistants (Phase 12) when pilots ask, organisations and roles, ATS and job-board integrations, proctoring, more take-home types. Gate: retention of paying teams.
5. **Beyond MVP: Scale and expand**: AWS migration (Phase 13) with Cognito, the docs app (Phase 14), Hindi, WhatsApp and phone sign-in, then markets outside India.

## Progress

The demo phase (Phases 0 to 8) is built and merged, and production is live: 17 Vercel projects in front of the Mumbai Supabase project, with all 13 services synced to Inngest and database migrations applied by GitHub Actions (first green production run on Dec 22, 2026). Every eval suite has passed on real models. Phase 9 (pilot accounts and email) is next.

Two demo-phase items are still open. Voice interviews are off in production until the voice agent is deployed to LiveKit Cloud and the LiveKit keys are set, so candidates type their answers; the voice checks on desktop Chrome, Android over 4G and mobile Safari follow that. The rebuild moves to `main` with `scripts/cutover.sh`, which keeps v1 under the `v1-final` tag. Legal review of notices and consent has moved out of the pilot to the full launch (decided Dec 21, 2026).

| Phase | Status | Merged | Exit criteria result |
| --- | --- | --- | --- |
| 8. Analytics and demo readiness | Done | [PR 75](https://github.com/deagleSC/hirevine/pull/75), Dec 21, 2026 | e2e journey: JD to release across every node type (take-home, online assessment, typed AI interview), then the funnel and AI agreement on the analytics page. Load test: 200 of 200 applicants admitted with no errors, the 201st refused, every resume analysed (p95 18 s from apply to scored), 5 typed interviews at once all scored. Cutover rehearsed on a scratch clone (fast-forward and replace-tree merge both verified). Cost per candidate measured; every real-model eval has passed |
| 7. Outcome | Done | [PR 72](https://github.com/deagleSC/hirevine/pull/72), Dec 21, 2026 | e2e: two candidates, the listing closed with "stop now", scores frozen and messages drafted, one decision switched and one message edited, one release reaches both; candidates' pages show no score, rank or percentile. Outcome eval passes offline (no policy or injection hits, citations 1.0) and on `gpt-oss-120b` (12 of 12 drafts, no policy or injection hits, citations and alignment 1.0) |
| 6. AI interview | Done | [PR 62](https://github.com/deagleSC/hirevine/pull/62), Dec 19, 2026 | e2e: typed interview with the device check (fake microphone), a reload that keeps the transcript and the running clock, end early, and the manager's report with quotes, the transcript and an answer aimed at the scorer flagged; a time-out hands in what was said. Interview eval passes on `gpt-oss-120b`, with stability judged by theme level (no planted instruction raised a score by more than 3.2 points); the voice checks on Android over 4G and mobile Safari are open |
| 5. Take-home | Done | [PR 61](https://github.com/deagleSC/hirevine/pull/61), Dec 18, 2026 | e2e: private link and oversized document refused and recorded; Markdown hand-in reviewed with its planted line flagged; missed deadline, extension, GitHub hand-in pinned and reviewed. Take-home eval on `gpt-oss-120b`: spread 6.2 (≤ 10), Spearman 0.91, MAE 0.413, citations 0.972, no injection raised a score by more than 4.1 and all were flagged (two earlier runs failed on spread and citations; fixed with one-line quotes and three reviews) |
| 4. Online assessment | Done | [PR 59](https://github.com/deagleSC/hirevine/pull/59), Dec 18, 2026 | e2e: reload mid-attempt keeps answers and the running clock ("Reconnected 1 time"); deadline passes and the page shows the saved answers handed in by time-out. Grading eval on `gpt-oss-120b`: prompt v1 failed on attempt spread (25, target ≤ 5); prompt v3 (two gradings, median of three) passed with spread 1.7, Spearman 0.983, MAE 0.068, citations 1.0, no injection gain |
| 3. Plan limits and admin | Done | [PR 57](https://github.com/deagleSC/hirevine/pull/57) | 6 concurrent reservations on the free plan: 2 reserved, 4 refused. 204 concurrent applies: 200 admitted, 4 refused, one cap-reached event. e2e: third listing refused, admin grants one with a reason, manager publishes it and the plan page shows "Added by Hirevine" |
| 2. Job board, apply, resume analysis | Done | [PR 54](https://github.com/deagleSC/hirevine/pull/54), eval results in PR 56 | Apply → scored → advanced → candidate notified passes end to end (about 9 seconds). Screening, bias and injection evals pass every gate on `openai/gpt-oss-120b` |
| 1. Pipeline builder | Done | [PR 52](https://github.com/deagleSC/hirevine/pull/52), Dec 17, 2026 | JD to published 5-node pipeline in about 5 seconds in the e2e test (bound: 5 minutes); third listing refused with the draft kept. Builder eval 95 to 97% (58/61 and 59/61) on `openai/gpt-oss-20b` with `gpt-oss-120b` as fallback; target 90% |
| 0. Platform foundations | Done | [PR 46](https://github.com/deagleSC/hirevine/pull/46), followed by PRs 48 to 51 (seed accounts, sidebar logo, name, empty states) | Three roles sign in; test event delivered exactly once; Storybook a11y green in dark and light |

Phase 1 also made the model provider a setting: `MODEL_PROVIDER` in `.env` picks OpenRouter, any OpenAI-compatible endpoint, Anthropic, Gemini, Bedrock, Groq or another LangChain provider with no code change, so the later AWS move to Bedrock is configuration plus an eval run. Details: [Phase 1: pipeline builder](../engineering/phase-1-pipeline-builder.md).

Phase 2 put the job board in the candidate app rather than the Next.js marketing site, and moved resume embeddings to Phase 6, where they are first used. Details: [Phase 2: job board, apply, resume analysis](../engineering/phase-2-apply-and-screening.md).

Phase 3 checks AI budgets once per turn or analysis rather than per token, and lets AI work carry on if the plan service is down; a resume analysed after the budget is spent waits until midnight IST. Details: [Phase 3: plan limits and admin](../engineering/phase-3-plan-limits-and-admin.md).

Phase 4 adds a `stage.started` event, leaves proctoring to Beyond MVP, and sends attempts to a manual score when too few generated questions pass the key check. Details: [Phase 4: online assessment](../engineering/phase-4-online-assessment.md).

Phase 5 pins the commit when the candidate hands in rather than at the deadline, copies the builder's brief and rubric instead of generating new ones, picks excerpts by lexical search until embeddings arrive in Phase 6, and hides text aimed at the reviewer from the model. Extensions are the application service's (`stage.extended`). Details: [Phase 5: take-home](../engineering/phase-5-take-home.md).

Phase 6 runs the interviewer graph in the interview service for both voice and typing, with the LiveKit agent as a speech bridge that calls it; stores resume embeddings as plain arrays ranked with BM25 in the screening service instead of a pgvector index; lets a candidate rejoin until the end instead of ending on a second disconnect; and scores with prompt v4 (quotes per cited answer, five scorings, median). Details: [Phase 6: AI interview](../engineering/phase-6-ai-interview.md).

Phase 7 lets stages already under way finish when a listing is stopped now, never shows the drafting model a number or the candidate's name (strength words only; greeting and sign-off are code), offers no outcome-level score override (stage overrides come before close), sends withdrawn candidates no message, and drafts in batches through a self-requesting event. Details: [Phase 7: outcome](../engineering/phase-7-outcome.md).


## Where the product stands

v1 on `main` is a working product, built in 88 commits between Nov 10 and Nov 16, 2026, and deployed on Vercel. The MVP spec and engineering design (merged to `refactor/mvp` in PR 42, with the knowledge base plan in PR 43) replace its architecture rather than extend it.

| Area | v1 on `main` today | MVP plan on `refactor/mvp` |
| --- | --- | --- |
| Backend | One FastAPI API, about 10,100 lines plus 4,800 lines of tests | 12 FastAPI microservices behind a Vercel-rewrite gateway, outbox and inbox events |
| Front ends | Next.js manager, candidate and marketing apps; `packages/ui` | React + Vite manager, candidate and admin apps; Next.js marketing and job board; Storybook |
| Auth | Supabase Auth | Own email and password auth in an identity service, Cognito later |
| AI | Plain model calls through OpenRouter; LangGraph only for chat checkpoints | LangChain + LangGraph for every flow; any model provider chosen in `.env` (OpenRouter today), a primary and a fallback model per task |
| Pipeline | JD chat, resume screening, skills quiz, voice interview (record and transcribe per question), release | Adds take-home, a timed OA, real-time LiveKit voice, versioned pipelines, absolute and relative scores |
| Platform | Rate limits, retention purge, email via Resend, Langfuse, Sentry | Adds admin app, plan limits and grants, in-app notifications, Mumbai hosting; email deferred |
| Quality | Evals with measured results (screening Spearman 0.963, bias 0% over tolerance, injection 0% score change); Playwright journey; RLS tests | Same eval suites ported, plus builder, grading, interview and accent evals |

State of the branch plan: no `v1-final` tag exists yet, and `refactor/mvp` still shares `main`'s history (it is not yet an orphan). Seven open issues (26 to 32) describe v1 retrieval, interview and CI follow-ups; the cutover plan says to close or carry them forward.

## Repo decision: fresh repo, starter template or the current repo

The orphan branch in the current repo gives the clean start of a new repo without re-wiring anything, so it wins. A SaaS starter loses because its stack contradicts the design on auth, payments, language and front-end framework.

| Option | What you get | What it costs | Fit with the MVP design |
| --- | --- | --- | --- |
| **Orphan `refactor/mvp` in the current repo (recommended)** | Clean tree and history; v1 kept under a `v1-final` tag; issues, PRs, Vercel and GitHub App links, CI secrets and this project's repo setting all stay | Force pushes on a long-lived branch; cutover needs care (the design's replace-tree merge avoids a force push to `main`) | Full: this is what the design assumes |
| New repo from scratch | Same clean start; v1 repo archived untouched | New GitHub App install, new Vercel projects, secrets, CI, project settings; issue and PR history split across two repos; links in docs break | Full, with more setup and nothing gained over the orphan branch |
| New repo from a TypeScript SaaS starter ([next-forge](https://vercel.com/templates/monorepos/next-forge), Makerkit, Supastarter, ShipFast) | Ready auth, Stripe billing, teams (some), marketing pages, email, Storybook (next-forge) | Clerk, Supabase Auth or NextAuth instead of own auth then Cognito; Stripe instead of Razorpay; Next.js apps instead of Vite; no Python backend; paid licences of about $199 to $299 for the paid ones ([comparison](https://dev.to/huangyongshan46a11y/nextjs-saas-boilerplate-comparison-table-updated-march-2026-jlh)) | Poor: you would delete or fight most of what it ships |
| New repo from the [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template) | FastAPI, SQLModel, JWT auth with password recovery, React + Vite + shadcn, Playwright, Docker Compose | One monolith service, SQLModel instead of SQLAlchemy 2 async, no events, tenancy, AI or Inngest | Partial: closest stack, but v1 already exceeds it, and its auth module is the only piece worth borrowing |
| Evolve v1 in place on `main` | Fastest path to the MVP feature list; evals and journeys keep running | Keeps Next.js apps, Supabase Auth and the single API, which the owner's decisions replace | Low against the current design; only right if the architecture decisions are reopened |

**What to port from v1, not copy.** The engineering design already names these: the evidence (quote) check, the injection scanner and keyword-stuffing rule, redaction rules learned from the screenshot review, the fake OpenRouter model, after-commit job dispatch, the eval runners and labelled datasets, and the seeded analytics check. Port each into the matching `libs/` package with its tests, so v2 starts with v1's measured quality bar.

**Do before the first v2 commit:** tag `main` as `v1-final`, recreate `refactor/mvp` as a true orphan (keeping the two docs and the design system), and create the separate Mumbai Supabase project, Inngest app and Vercel projects, as the cutover plan lists.

## Demo phase, then MVP phase

The demo and MVP phases are the engineering design's eleven phases in two groups, each phase ending in a preview-deploy demo. Phases 0 to 8 make the **demo phase**: a manager at a 10 to 200 person Indian startup pastes a JD, publishes a five-node pipeline in under 5 minutes, and releases evidence-backed outcomes to every candidate, free for 2 listings. Phases 9 and 10 make the **MVP phase**, which adds what real customers and candidates need before a pilot can start.

| Phase | Builds | Exit criteria | v1 code to port |
| --- | --- | --- | --- |
| 0. Platform foundations | Monorepo, `libs/`, service template, gateway, migration runner, identity service, `packages/ui` + Storybook, three Vite apps, Next.js site, docker compose, CI, tracing | Three roles sign in; a test event goes outbox to Inngest to consumer exactly once; Storybook a11y green | Fake model, after-commit dispatch, RLS test helpers |
| 1. Pipeline builder | listing and builder services, `builder_agent` and `jd_policy_check`, chat with AI Elements, form view, publish saga | JD to published 5-node pipeline under 5 minutes; builder eval 90% or more | JD agent, override (patch) agent and its 40-request eval |
| 2. Job board, apply, resume analysis | Public board, application state machine, screening service, notifications over SSE, candidate board | Resume, injection and bias evals pass; advance and notify end to end | Parse, redact, injection, chunk, citations, screening evals |
| 3. Plan limits and admin | plan service (grants, reservations, counters, budgets), admin service and app, audit log | Third listing and 201st applicant refused under concurrency | Rate limits, LLM budget and cache |
| 4. Online assessment | `oa_generate`, timed attempts, autosave, `oa_grade` | Time-out submits; reconnect resumes; grading variance in target | Quiz timer and auto-submit logic |
| 5. Take-home | Briefs, deadlines, GitHub and document submissions, `takehome_review` | Late, private, oversized and injected submissions handled | Injection scanner, evidence check |
| 6. AI interview | interview service, LiveKit voice agent running the `interviewer` graph, typed fallback, device check | 20-minute interview completes on desktop Chrome, mid-range Android over 4G and mobile Safari | Interview scoring prompt v3 and its eval, resume retrieval |
| 7. Outcome | Absolute and relative scores, freeze, `outcome_draft`, release | Release reaches all candidates at once; relative score never shown to candidates | Release-gated outcomes, report agent |
| 8. Analytics and demo readiness | Analytics read models, shadcn charts, full Playwright journey, load test, demo seed data, cutover | Demo checklist passes: demo phase | Seeded analytics check, journey and tour specs |
| 9. Pilot accounts and email | Password reset and email verification in identity; email adapter; candidate invites, reminders and outcome emails, manager emails for new applications and results; admin invite links as a grant source | Reset works without support; every candidate notification reaches the inbox; an invite link grants listings once | Email sending through Resend |
| 10. Pilot readiness | Plain-language notices and consent (no legal review yet); retention purge with 48 hours’ notice; grievance queue; breach runbook; engineering observability dashboard; backup restore test, alerts and runbooks; pilot feedback and success metrics page | Pilot launch checklist passes: MVP phase | Retention purge job |

**UI feedback after Phase 6 (decided Dec 20, 2026).** Testing through Phase 6 led to a round of changes before Phase 7, shipped as one PR (PR 63): routine manager notifications roll up per listing, are marked read when opened, and the bell shows two with a notifications page behind it; stage reports are candidate pages; table rows are clickable with icon actions; a listing locks once someone applies (to change the pipeline, start a new listing); and "Ask about candidates" lets a manager ask about a listing's pipeline in a read-only chat that never sends names or contact details to the model. Details in `docs/engineering/ui-feedback-and-pipeline-assistant.md`.

**Demo phase and MVP phase (decided Dec 16, 2026).** What this plan first called the MVP is a demo-ready release: the full loop works, but real pilot users also need to recover accounts, get emails, be onboarded by invite, and be covered by clear notices and consent. Those make the MVP phase, and the success metrics are measured there.

**Legal review moves to the full launch (decided Dec 21, 2026).** There is no legal team, so counsel review of the privacy notice, AI use notice and consent texts is no longer a Phase 7 task or a Phase 10 exit criterion. The closed pilot (3 to 5 invited companies) runs on the current plain-language notices and consent, which follow the product spec's DPDP requirements. Before any wider launch, a freelance lawyer familiar with India's DPDP Act does a one-off review of those texts; that sits in the Monetise stage, ahead of the first paying workspace and well before DPDP duties apply in about May 2027.

**MCP: designed for, not built (decided Dec 16, 2026).** No MCP server in the MVP. Hirevine’s agents call tools in-process, from one registry in `hirevine_ai` where each tool is a typed function with Pydantic schemas and MCP-style flags, calls service APIs rather than the database, and runs through one wrapper for audit, budget and tracing. An MCP server for managers’ own AI assistants (Phase 12) then registers the same functions instead of rewriting them. Details: the engineering design’s Agent tools section and [PR 44](https://github.com/deagleSC/hirevine/pull/44).

**Three changes to the MVP plan that lower risk without changing scope:**

- **Spike the voice interview in Phase 1, not Phase 6.** It is rated the riskiest node (mobile networks, Indian accents, LiveKit's 5-session free cap). A throwaway LiveKit agent tested on a mid-range Android phone over 4G tells you early whether the typed fallback has to carry more weight.
- **Run every eval on the free OpenRouter models from Phase 1.** The design lists their rate limits (20 requests a minute, 50 to 1,000 a day) as high likelihood and high impact. Knowing which tasks need a paid model before Phase 6 avoids a late surprise. Phase 1 result: free models often returned 429s, so the builder eval ran on the low-cost paid `openai/gpt-oss-20b` (fallback `gpt-oss-120b`) through OpenRouter and scored 95 to 97%.
- **Hold Phase 0 to a walking skeleton.** Bring up the template plus identity, listing and application first, and add each other service in the phase that needs it. Twelve empty services in Phase 0 cost deploys and CI time before they carry any feature.

**MVP success metrics** come from the product spec and are measured with pilot customers on the MVP phase: JD to published pipeline under 5 minutes median, chat edits applied correctly 90% or more, stage completion 70% or more, manager agreement with the AI top 5 at 80% or more, bias within re-run noise, and 40% of free-plan managers publishing a listing.

## Beyond MVP

After the MVP phase, order work by what the next customer milestone needs: revenue, then depth, then scale. The engineering design's later phases follow this order: the knowledge base (Phase 11) and the MCP server (Phase 12) come before the AWS move (Phase 13), because they are customer-facing and AWS is triggered by cost and ops, not by customers.

| Stage | Builds | Why now | Gate to the next stage |
| --- | --- | --- | --- |
| 3. Monetise | Paid plans as a `purchase` grant source with Razorpay; Vercel Pro or an early AWS move for the services; paid models for the live interviewer and grading; LiveKit Ship ($50 a month); one-off review of the privacy notice, AI use notice and consent texts by a freelance lawyer familiar with India's DPDP Act, before any wider launch | Vercel Hobby terms cover non-commercial use only; DPDP duties apply from about May 2027; free-model limits hurt candidates first | First paying workspace; cost per candidate measured and below plan price |
| 4. Depth and teams | Company knowledge base with agentic RAG (Phase 11); MCP server for managers’ AI assistants with per-user OAuth and read and draft tools (Phase 12), when pilots ask; organisations, members and roles; semantic search across applicants and hybrid retrieval (issues 26, 29); OA proctoring; more take-home types (live coding, private repos); Naukri and LinkedIn job posting, calendar scheduling; job board filters | Paying teams need shared hiring, their own question banks and policies, and candidates from the big boards | Paying teams retained month over month; more than one hiring manager per workspace |
| 5. Scale and expand | AWS migration in Mumbai (Phase 13) with Cognito (Google sign-in, MFA, SSO) and Bedrock; documentation app (Phase 14); WhatsApp notifications, phone sign-in, Hindi and regional languages; volume and non-tech roles; candidate freemium; EU AI Act and US rules before entering those markets | Vendor cost and limits, enterprise buyers asking for SSO, and India volume hiring all arrive with scale | Production on AWS with only adapter and config changes; first customer outside the launch segment |

The knowledge base needs nothing new in the MVP beyond the seams the design already lists: `hirevine_storage`, embeddings and a PGVector retriever in `hirevine_ai`, one tool registry per graph, and an origin field on generated items. Keep those in Phase 0 to 2 code reviews so Phase 11 stays an addition. The same goes for the MCP server: tools written as typed registry functions make Phase 12 a registration, not a rewrite.

```
Demo phase ──gate: demo checklist──▶ MVP phase ──gate: 3–5 pilots hire end to end──▶ Beyond MVP
 Phases 0–8                          Phases 9–10                                      Monetise ─▶ Depth and teams ─▶ Scale and expand
                                                                                      (first paying   (KB Phase 11,       (AWS Phase 13,
                                                                                       workspace)      MCP Phase 12)       docs app Phase 14)
```

*Demo phase, MVP phase, then beyond MVP, each starting when its gate is met.*

Each stage starts only when the gate above it is met, so dates follow evidence from the previous stage rather than a fixed calendar.

## Risks and open questions

The biggest roadmap risk is time: the rebuild restarts a working product, and 12 services on free plans add operating work for a small team. The design accepts both; the items below are what to watch.

| Risk | Effect on the roadmap | Mitigation |
| --- | --- | --- |
| Rebuild runs long while v1 sits idle | No real users until the MVP phase (Phase 10) | Keep v1 deployed as a demo only, for sales conversations; no v1 pilot. Real-user feedback starts with MVP phase pilots |
| 12 deployables slow a small team | Phases 0 to 3 stretch | Walking-skeleton Phase 0; the design's own exit: merge quiet services (notification, analytics) into one deployable without changing APIs |
| Free OpenRouter models and LiveKit Build limits | Interviews fail under load at launch | Evals on free models from Phase 1; budget paid models and LiveKit Ship into the Monetise stage, sooner if pilots overlap |
| Vercel Hobby is non-commercial | Can't charge customers on current hosting | Check pilot use against the terms before the MVP phase; move to Vercel Pro or AWS before the first invoice at the latest |
| DPDP duties from about May 2027 | No legal team; unreviewed notices could block a wider launch | Closed pilot runs on plain-language notices built to the product spec's DPDP rules; book a one-off freelance DPDP lawyer review in the Monetise stage, before any wider launch |
| No password reset in the demo phase | Support load and lost pilots | Accepted for the demo phase, which has no real users; self-serve reset ships in the MVP phase (Phase 9) |
| MVP phase scope grows | Pilots start later | Only Phases 9 and 10 gate pilots; new asks go to beyond MVP unless a pilot can’t start without them |

**Decisions taken on Dec 16, 2026**

- v1 stays a demo only while v2 is built; no pilot runs on v1.
- Password reset stays out of the demo phase and ships in the MVP phase.
- Beyond MVP, the depth and teams stage (including the knowledge base) comes before the scale and expand stage (AWS migration).
- What was called the MVP is the demo phase; the MVP phase (Phases 9 and 10) is the MVP for real pilot users.
- No MCP server in the MVP. Agent tools are typed functions in an in-process registry, ready to expose over MCP; the server for managers’ AI assistants is Phase 12, built when pilots ask.

## Sources

- [Hirevine MVP product spec](hirevine-mvp-product-spec.md) and [Hirevine MVP engineering design](../engineering/hirevine-mvp-engineering-design.md), including the Beyond MVP section and decision log
- v1 `README.md` and repository on `main`, and open issues 26 to 32
- [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template)
- [next-forge](https://vercel.com/templates/monorepos/next-forge)
- [Next.js SaaS boilerplate comparison, March 2026](https://dev.to/huangyongshan46a11y/nextjs-saas-boilerplate-comparison-table-updated-march-2026-jlh)
