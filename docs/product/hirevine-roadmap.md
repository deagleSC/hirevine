# Hirevine roadmap and fresh-repo evaluation

Last updated Dec 24, 2026. Source of truth: [Claude Doc](https://claude.ai/artifact/FMX4Ch2NNjNunKBDQkeuKp); this file is an exported copy.

## Summary

Hirevine is at the **demo** stage, and two phases follow it: **MVP**, then **Beyond MVP**. The demo is built and live in production: a manager can take a job description all the way to released outcomes. The MVP proves it with real people, on what is already built and hosted. Beyond MVP opens it to everyone, starting with a domain and email, and later moves it to AWS.

| | Demo (now) | MVP | Beyond MVP |
| --- | --- | --- | --- |
| Who it's for | People we show it to | Invited managers and their real candidates | Anyone, including paying teams |
| What it adds | The full loop, contact support, invite links | Trials, compliance basics, monitoring, pilot feedback | Domain and email, public launch, paid plans, AWS, team features |
| Status | Live; two checks left | Next | Later |
| Done when | The two checks below pass | 3 to 5 pilot companies each finish a real hire | Ongoing; each item has its own trigger |

```
Demo (now) ──gate: two demo checks──▶ MVP ──gate: 3–5 pilots finish a real hire──▶ Beyond MVP
 built and live                       invited users,                              domain and email, public launch,
                                      current hosting, no email                   paid plans, product depth, AWS
```

There are no dates: each phase starts when the one before it passes its gate.

## Demo (now)

Everything planned for the demo is merged and live: the pipeline builder, job board, resume analysis, online assessment, take-home, AI interview, outcomes, analytics, the admin app, contact support, invite links and password resets sent by an admin. The UX audit is finished, and production has demo data. The [build record](#build-record) lists each step.

**Left before presenting:**

- [ ] One full voice interview in desktop Chrome, with a spare candidate. The voice agent has changed since the only real call.
- [ ] A click through the admin app's support inbox, invite links and password reset.

The [demo readiness page](../engineering/demo-readiness.md) has the script and what to avoid on stage.

## MVP

The MVP is a closed pilot: people we invite, hiring for real, on the free plan. It needs no domain and no new hosting. Work runs in this order:

| Step | What it covers | Done when |
| --- | --- | --- |
| 1. Check the AI and voice | Run the listing builder's eval on the real model. It scored 95 to 97% on Dec 17, 2026, but the builder and its chat have changed since and have only been tested offline. Check voice interviews on Android over 4G and mobile Safari (issues 31 and 32) | Builder scores 90% or more; a 20-minute interview completes on both phones, or candidates are told to use a laptop |
| 2. Trials with real people | Five managers and five candidates each try one full journey, then we fix what stops them. Trial applicants know it's a trial | All ten finish without help, or what stopped them is fixed |
| 3. Ready for real candidates | Plain-language privacy notice, AI use notice and consent; retention purge with 48 hours' notice; data export and deletion; a named grievance contact, on top of the support inbox; a breach runbook | Notices match the product spec's data protection rules; purge and export work on a copy |
| 4. Ready to operate | A page in the admin app with each vendor's usage against its limits; alerts and runbooks; a tested backup restore; a check of Vercel's terms, because the Hobby plan is for non-commercial use only | A limit is seen before a candidate hits it; a backup restores |
| 5. Closed pilot | 3 to 5 Indian startups, each onboarded with an invite link; in-app feedback from managers, a one-question survey for candidates, and the success metrics on an admin page | Each pilot company finishes a real hire |

**Also in the MVP:** submit the sitemap in [Google Search Console](https://search.google.com/search-console). It covers the marketing site, takes a few minutes and depends on nothing else. Submit it again when the domain changes.

**Living without email.** Until there is a domain, notifications stay in the app, an admin sends password reset links by hand, and email addresses aren't verified. That is workable for a handful of pilots. Candidates won't be alerted outside the app, so pilot managers should message them when a stage opens.

**Success metrics** come from the product spec: job description to published pipeline in under 5 minutes (median), 90% or more of chat edits applied correctly, 70% or more of started stages finished, 80% or more agreement with the AI's top 5, bias within re-run noise, and 40% or more of free-plan managers publishing a listing.

## Beyond MVP

Everything else is here, grouped by theme. The order is the suggested one, and the trigger says when a group is worth starting.

| Group | What it covers | Start when |
| --- | --- | --- |
| Domain and email | A Hirevine domain; password reset emails; email verification; notification emails for candidates (invites, deadline reminders, outcomes) and managers (new applications, results ready); invite links sent by email | A domain is bought. First in line, because public sign-ups can't rely on an admin |
| Public launch | A one-off legal review of the privacy notice, AI use notice and consent by a freelance lawyer who knows India's DPDP Act; job pages in Google; an alternative to the voice interview for people who can't use voice | Pilots have finished real hires. The DPDP Act's main duties apply from about May 2027 |
| Paid plans | Plans with Razorpay; commercial hosting (Vercel Pro, or AWS if it's ready); paid models for the interviewer and grading; LiveKit Ship ($50 a month) | A pilot asks to pay for more, and cost per candidate is known |
| Depth and teams | Company knowledge base; MCP server for managers' AI assistants; organisations, members and roles; search by meaning across applicants and better retrieval (issues 26 to 30); assessment proctoring; more take-home types; Naukri, LinkedIn and calendar integrations; job board filters | Customers ask, one item at a time |
| AWS migration | Move to AWS in Mumbai, with Cognito (Google sign-in, MFA, SSO) and Bedrock | Vendor cost or limits, or an enterprise buyer, calls for it |
| Reach | WhatsApp notifications, phone sign-in, Hindi and regional languages; volume and non-tech roles; candidate paid plan; documentation app; EU and US markets, after their AI hiring rules are met | The Indian launch segment is working |

**Job pages in Google: not yet.** Single job pages stay out of search while most roles are trials. The decision comes with the public launch, once most listings are real. Letting them in also means rendering those pages on a server with `JobPosting` data ([deployment guide](../engineering/deployment.md#search-engines-and-link-previews)).

**What the MVP keeps open.** The code already has the places these changes plug into, such as adapters for vendors, one tool registry for agents and grant sources for plans. The [engineering design](../engineering/hirevine-mvp-engineering-design.md#beyond-mvp-out-of-scope) has the detail, including the AWS migration order.

## Risks

| Risk | Effect | What we do |
| --- | --- | --- |
| Candidates miss a stage because nothing is emailed | Stage completion falls short of 70% | Pilot managers message candidates by hand; if completion stays low, bring the domain and email forward |
| A forgotten password needs an admin | Support work, and lost candidates | Fine for 3 to 5 pilots; public sign-up waits for email |
| Vercel's Hobby plan is for non-commercial use | A pilot might not fit its terms | Check before the pilot; move to Vercel Pro if needed. AWS isn't required for this |
| Voice interviews fail on phones | Candidates drop out | Test phones first; if they fail, ask candidates to use a laptop. Typing is no longer offered in production, so there is no fallback inside the interview |
| Free limits run out mid-pilot (LiveKit allows 5 calls at once and 1,000 minutes a month) | Interviews or scoring stop | Usage page and alerts before the pilot; pay for one vendor early if needed |
| Notices haven't been reviewed by a lawyer | Can't open to the public | The closed pilot runs on plain-language notices; the review comes before the public launch |
| MVP scope grows | Pilots start later | New asks go to Beyond MVP unless a pilot can't start without them |

## Decisions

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
| 6. AI interview | Done | [PR 62](https://github.com/deagleSC/hirevine/pull/62), Dec 19, 2026 | Typed interview works end to end, survives a reload and hands itself in on time-out. Interview eval passes on `gpt-oss-120b`. **Open:** voice on Android over 4G and mobile Safari |
| 5. Take-home | Done | [PR 61](https://github.com/deagleSC/hirevine/pull/61), Dec 18, 2026 | Private, late and oversized hand-ins are refused; planted instructions are flagged, and none raised a score beyond tolerance. Take-home eval passes on `gpt-oss-120b` (Spearman 0.91) |
| 4. Online assessment | Done | [PR 59](https://github.com/deagleSC/hirevine/pull/59), Dec 18, 2026 | Attempts survive a reload and hand themselves in on time-out. Grading eval passes on `gpt-oss-120b` (spread 1.7 against a target of 5) |
| 3. Plan limits and admin | Done | [PR 57](https://github.com/deagleSC/hirevine/pull/57) | Third listing and 201st applicant refused, also under concurrent requests. An admin's grant shows on the plan page |
| 2. Job board, apply, resume analysis | Done | [PR 54](https://github.com/deagleSC/hirevine/pull/54), eval results in PR 56 | Apply → scored → advanced → candidate notified passes end to end (about 9 seconds). Screening, bias and injection evals pass every gate on `openai/gpt-oss-120b` |
| 1. Pipeline builder | Done | [PR 52](https://github.com/deagleSC/hirevine/pull/52), Dec 17, 2026 | JD to published 5-node pipeline in about 5 seconds in the e2e test (bound: 5 minutes); third listing refused with the draft kept. Builder eval 95 to 97% (58/61 and 59/61) on `openai/gpt-oss-20b` with `gpt-oss-120b` as fallback; target 90% |
| 0. Platform foundations | Done | [PR 46](https://github.com/deagleSC/hirevine/pull/46), followed by PRs 48 to 51 (seed accounts, sidebar logo, name, empty states) | Three roles sign in; test event delivered exactly once; Storybook a11y green in dark and light |

Each phase's page has the full results, its settings, and where it differs from the design. The [docs index](../README.md#what-each-phase-shipped) links them all.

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
- v1 `README.md` and repository on `main`, and open issues 26 to 32
- [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template)
- [next-forge](https://vercel.com/templates/monorepos/next-forge)
- [Next.js SaaS boilerplate comparison, March 2026](https://dev.to/huangyongshan46a11y/nextjs-saas-boilerplate-comparison-table-updated-march-2026-jlh)
