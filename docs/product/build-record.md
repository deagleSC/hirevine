# Hirevine build record and repo decision

What was built in Phases 0 to 9 and in the MVP so far, the decisions behind it, and why the rebuild stayed in this repo. What comes next is in the
[roadmap](hirevine-roadmap.md). Source of truth: [Claude Doc](https://claude.ai/artifact/FMX4Ch2NNjNunKBDQkeuKp).

## Decisions

- **The orange button stays as it is (Dec 29, 2026).** White text on it is 3.6:1. It is reviewed beyond MVP.
- **Withdrawing consent through support goes to a lawyer beyond MVP (Dec 29, 2026),** before the public launch.
- **Voice only (Dec 23 and 29, 2026).** Candidates can't type in the AI interview, and withdrawing an application goes through support.
- **Two phases after the demo (Dec 24, 2026).** MVP, then Beyond MVP. This replaces the numbered phases from 10 on and the three later stages (Monetise, Depth and teams, Scale and expand). The AWS migration and the email domain are both beyond MVP.
- **Phase 9 counts as part of the demo (Dec 24, 2026).** It is built and live.
- **Contact support instead of email (Dec 24, 2026).** People ask for help in the app, and an admin answers from an inbox. Details in [Phase 9](../engineering/phase-9-contact-support.md).
- **Legal review waits for the public launch (Dec 21, 2026).** There is no legal team, so the closed pilot runs on plain-language notices.
- **No MCP server in the MVP (Dec 16, 2026).** Agents call typed functions from one in-process registry, which an MCP server can expose later ([why](../engineering/mcp-vs-tool-registry.md)).
- **The rebuild stays in this repo (Dec 16, 2026).** The [comparison](#repo-decision-fresh-repo-starter-template-or-the-current-repo) is kept below.

## Build record

The demo was built in ten numbered phases, all merged and live. Numbers stop at 9: later work is named, not numbered. The UX and UI audit followed Phase 8, and all 11 end-to-end journeys passed against production on Dec 23, 2026 (`pnpm test:e2e:production`).

| Phase | Status | Merged | Exit criteria result |
| --- | --- | --- | --- |
| 9. Contact support, invites and password resets | Done | [PR 95](https://github.com/deagleSC/hirevine/pull/95), Dec 24, 2026 | A manager's request is answered from the admin inbox and read in the app; an invite link grants its listings once, only for its own address; a forgotten password is reset with a link from an admin |
| 8. Analytics and demo readiness | Done | [PR 75](https://github.com/deagleSC/hirevine/pull/75), Dec 21, 2026 | JD to release works across every stage in one e2e run. 200 of 200 applicants admitted with no errors and the 201st refused. Cost per candidate measured. Cutover rehearsed |
| 7. Outcome | Done | [PR 72](https://github.com/deagleSC/hirevine/pull/72), Dec 21, 2026 | One release reaches every candidate, and their pages show no score or rank. Outcome eval passes on `gpt-oss-120b` (12 of 12 drafts) |
| 6. AI interview | Done | [PR 62](https://github.com/deagleSC/hirevine/pull/62), Dec 19, 2026 | Typed interview works end to end, survives a reload and hands itself in on time-out. Interview eval passes on `gpt-oss-120b`. Voice on Android and mobile Safari marked done Dec 25, 2026 |
| 5. Take-home | Done | [PR 61](https://github.com/deagleSC/hirevine/pull/61), Dec 18, 2026 | Private, late and oversized hand-ins are refused; planted instructions are flagged, and none raised a score beyond tolerance. Take-home eval passes on `gpt-oss-120b` (Spearman 0.91) |
| 4. Online assessment | Done | [PR 59](https://github.com/deagleSC/hirevine/pull/59), Dec 18, 2026 | Attempts survive a reload and hand themselves in on time-out. Grading eval passes on `gpt-oss-120b` (spread 1.7 against a target of 5) |
| 3. Plan limits and admin | Done | [PR 57](https://github.com/deagleSC/hirevine/pull/57) | Third listing and 201st applicant refused, also under concurrent requests. An admin's grant shows on the plan page |
| 2. Job board, apply, resume analysis | Done | [PR 54](https://github.com/deagleSC/hirevine/pull/54), eval results in PR 56 | Apply → scored → advanced → candidate notified passes end to end (about 9 seconds). Screening, bias and injection evals pass every gate on `openai/gpt-oss-120b` |
| 1. Pipeline builder | Done | [PR 52](https://github.com/deagleSC/hirevine/pull/52), Dec 17, 2026 | JD to published 5-node pipeline in about 5 seconds in the e2e test (bound: 5 minutes); third listing refused with the draft kept. Builder eval 95 to 97% (58/61 and 59/61) on `openai/gpt-oss-20b` with `gpt-oss-120b` as fallback; target 90% |
| 0. Platform foundations | Done | [PR 46](https://github.com/deagleSC/hirevine/pull/46), followed by PRs 48 to 51 (seed accounts, sidebar logo, name, empty states) | Three roles sign in; test event delivered exactly once; Storybook a11y green in dark and light |

Each phase's page has the full results, its settings, and where it differs from the design. The [docs index](../README.md#what-each-phase-shipped) links them all.

## MVP so far

| Work | Merged |
| --- | --- |
| Organisations, invite-only access and the marketing pages | [PR 102](https://github.com/deagleSC/hirevine/pull/102), Dec 25, 2026 |
| Motion in the apps and on the marketing site | [PR 103](https://github.com/deagleSC/hirevine/pull/103), Dec 25, 2026 |
| Observability in the admin app | [PR 104](https://github.com/deagleSC/hirevine/pull/104), Dec 25, 2026; its own menu in [PR 122](https://github.com/deagleSC/hirevine/pull/122), Dec 28 |
| Site analytics | [PR 105](https://github.com/deagleSC/hirevine/pull/105), Dec 26, 2026 |
| Speed | [PR 108](https://github.com/deagleSC/hirevine/pull/108) and [PR 110](https://github.com/deagleSC/hirevine/pull/110), Dec 26, 2026 |
| Paged lists and one error format | PRs 109, 111, 114 and 117 to 120, Dec 26 to 28, 2026 ([the standard](api-pagination-and-responses.md)) |
| Listing builder eval on the real model, and steadier interview and take-home scores | [PR 115](https://github.com/deagleSC/hirevine/pull/115) and [PR 116](https://github.com/deagleSC/hirevine/pull/116), Dec 27 and 28, 2026 |
| Organisation reports, and the chat on the left | [PR 127](https://github.com/deagleSC/hirevine/pull/127), Dec 28, 2026. Plan limits in the usage report since Dec 29 |
| Neumorphic design and business copy, since replaced | PRs 125, 126, 128 and 130, Dec 28 and 29, 2026 |
| New flat design in every app and the marketing site | [PR 131](https://github.com/deagleSC/hirevine/pull/131) and [PR 132](https://github.com/deagleSC/hirevine/pull/132), Dec 29, 2026 |

## Background: v1 and the rebuild

v1, now under the `v1-final` tag, is a working product, built in 88 commits between Nov 10 and Nov 16, 2026, and deployed on Vercel. The MVP spec and engineering design (merged to `refactor/mvp` in PR 42, with the knowledge base plan in PR 43) replace its architecture rather than extend it.

| Area | v1 | MVP plan |
| --- | --- | --- |
| Backend | One FastAPI API, about 10,100 lines plus 4,800 lines of tests | 12 FastAPI microservices behind a Vercel-rewrite gateway, outbox and inbox events |
| Front ends | Next.js manager, candidate and marketing apps; `packages/ui` | React + Vite manager, candidate and admin apps; Next.js marketing and job board; Storybook |
| Auth | Supabase Auth | Own email and password auth in an identity service, Cognito later |
| AI | Plain model calls through OpenRouter; LangGraph only for chat checkpoints | LangChain + LangGraph for every flow; any model provider chosen in `.env` (OpenRouter today), a primary and a fallback model per task |
| Pipeline | JD chat, resume screening, skills quiz, voice interview (record and transcribe per question), release | Adds take-home, a timed OA, real-time LiveKit voice, versioned pipelines, absolute and relative scores |
| Platform | Rate limits, retention purge, email via Resend, Langfuse, Sentry | Adds admin app, plan limits and grants, in-app notifications, Mumbai hosting; email deferred |
| Quality | Evals with measured results (screening Spearman 0.963, bias 0% over tolerance, injection 0% score change); Playwright journey; RLS tests | Same eval suites ported, plus builder, grading, interview and accent evals |

## Repo decision: fresh repo, starter template or the current repo

**Decided: the rebuild stays in the current repo.** It gives the clean start of a new repo without re-wiring anything. A SaaS starter loses because its stack contradicts the design on auth, payments, language and front-end framework.

| Option | What you get | What it costs | Fit with the MVP design |
| --- | --- | --- | --- |
| **Orphan `refactor/mvp` in the current repo (recommended)** | Clean tree and history; v1 kept under a `v1-final` tag; issues, PRs, Vercel and GitHub App links, CI secrets and this project's repo setting all stay | Force pushes on a long-lived branch; cutover needs care (the design's replace-tree merge avoids a force push to `main`) | Full: this is what the design assumes |
| New repo from scratch | Same clean start; v1 repo archived untouched | New GitHub App install, new Vercel projects, secrets, CI, project settings; issue and PR history split across two repos; links in docs break | Full, with more setup and nothing gained over the orphan branch |
| New repo from a TypeScript SaaS starter ([next-forge](https://vercel.com/templates/monorepos/next-forge), Makerkit, Supastarter, ShipFast) | Ready auth, Stripe billing, teams (some), marketing pages, email, Storybook (next-forge) | Clerk, Supabase Auth or NextAuth instead of own auth then Cognito; Stripe instead of Razorpay; Next.js apps instead of Vite; no Python backend; paid licences of about $199 to $299 for the paid ones ([comparison](https://dev.to/huangyongshan46a11y/nextjs-saas-boilerplate-comparison-table-updated-march-2026-jlh)) | Poor: you would delete or fight most of what it ships |
| New repo from the [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template) | FastAPI, SQLModel, JWT auth with password recovery, React + Vite + shadcn, Playwright, Docker Compose | One monolith service, SQLModel instead of SQLAlchemy 2 async, no events, tenancy, AI or Inngest | Partial: closest stack, but v1 already exceeds it, and its auth module is the only piece worth borrowing |
| Evolve v1 in place on `main` | Fastest path to the MVP feature list; evals and journeys keep running | Keeps Next.js apps, Supabase Auth and the single API, which the owner's decisions replace | Low against the current design; only right if the architecture decisions are reopened |

**What to port from v1, not copy.** The engineering design already names these: the evidence (quote) check, the injection scanner and keyword-stuffing rule, redaction rules learned from the screenshot review, the fake OpenRouter model, after-commit job dispatch, the eval runners and labelled datasets, and the seeded analytics check. Port each into the matching `libs/` package with its tests, so v2 starts with v1's measured quality bar.

**What happened in practice.** `refactor/mvp` was never made an orphan, so `main` simply fast-forwarded to it on Dec 22, 2026, with v1 tagged as `v1-final` first. The separate Mumbai Supabase project, Inngest app and Vercel projects are live.

## Sources

- [Hirevine MVP product spec](hirevine-mvp-product-spec.md) and [Hirevine MVP engineering design](../engineering/hirevine-mvp-engineering-design.md), including the Beyond MVP section and decision log
- v1 repository, under the `v1-final` tag, and open issues 26 to 32
- [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template)
- [next-forge](https://vercel.com/templates/monorepos/next-forge)
- [Next.js SaaS boilerplate comparison, March 2026](https://dev.to/huangyongshan46a11y/nextjs-saas-boilerplate-comparison-table-updated-march-2026-jlh)
