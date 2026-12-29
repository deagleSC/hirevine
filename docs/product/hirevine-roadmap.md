# Hirevine product and engineering roadmap

Last updated Dec 28, 2026. Source of truth: [Claude Doc](https://claude.ai/artifact/StcDZFcC19feKqcQrjetx4); this file is an exported copy.

## Summary

Hirevine is live at the **demo** stage: a manager can take a job description all the way to released outcomes. The **MVP** polishes the product, gives us the tools to run it, and proves it in a closed pilot. **Beyond MVP** opens it to everyone, starting with a domain and email.

```
Today: demo ──two checks──▶ Now to MVP ──3 to 5 pilots finish a real hire──▶ Beyond MVP
                            polish, run, prove                               domain and email first
```

|  | Today (demo) | Now to MVP | MVP to beyond |
| --- | --- | --- | --- |
| Who it’s for | People we show it to | Invited managers and their real candidates | Anyone, including paying teams |
| What it adds | The full hiring loop, support, invite links | Motion and marketing polish, an internal admin section, site analytics, speed work, compliance, the pilot | Domain and email, public launch, paid plans, team features, AWS |
| Done when | Two checks by hand pass | 3 to 5 pilot companies each finish a real hire | Each item has its own trigger |

There are no dates. Each stage starts when the one before it is done, though the MVP’s polish and tools can start today.

## Where the app is today

Phases 0 to 9 are merged and live, and the full hiring loop works in production. Two checks by hand are left before a demo.

### Product

| Area | What works now |
| --- | --- |
| Hiring managers | Job description to a published pipeline through chat, candidates board, evidence-quoted scores, “Ask about candidates”, outcomes released together, analytics |
| Candidates | Job board, apply, take-home, timed assessment, spoken AI interview, outcome letter with feedback |
| Admin | Overview, support inbox, enquiries, users, organisations, invites, listings, AI usage and cost, audit log, and Observability: integrations, services with failed jobs, and releases |
| Marketing site | Landing page, hiring teams and jobseekers pages, responsible AI, contact, search and link previews |
| Limits | Free plan with 2 listings and 200 applicants a listing; notifications in the app only; password resets sent by an admin |

### Engineering

| Area | Where it stands |
| --- | --- |
| Architecture | Twelve FastAPI services behind one gateway, events through Inngest, one Postgres in Mumbai with a schema per service, a LiveKit voice agent |
| Apps | React and Vite for manager, candidate and admin; Next.js for marketing; one shared component library |
| Hosting | Vercel (Hobby), Supabase, Inngest and LiveKit Cloud; merging to main deploys everything except the voice agent |
| Quality | All 11 production journeys passed twice on Dec 23, 2026. The AI evals pass, but the listing builder has changed since its last run on the real model (95 to 97% on Dec 17) |
| Load, on a local stack with a fake model | 200 of 200 applicants admitted; applying took 2.35 s at p95 |

### Gaps the MVP closes

- **Motion:** pages, tabs, lists, panels and pipeline stages move in the apps, from one settings file, and each person can choose Full, Reduced or Off. Every marketing page has a load animation.
- **Admin app:** shows integration health and limits, services and releases. Live Vercel, Inngest and Sentry figures wait for their keys, and nothing alerts us yet (item 11).
- **Site analytics:** a cookie banner asks first, and the admin app shows visits beside enquiries and sign-ups ([how it works](../engineering/site-analytics.md)).
- **Speed:** the [first baseline](../engineering/performance.md) is in. Every page meets its target on a mid-range phone, and the first request after a quiet spell takes 2.4 to 3.5 seconds (3 to 8 before Dec 26).

**Left before a demo**

- [ ] One full voice interview in desktop Chrome, with a spare candidate
- [ ] A click through the admin app’s support inbox, enquiries, invites and password reset

## Now to MVP

The MVP has three tracks: **polish** the product, **run** it with our own tools, and **prove** it with real people. The MVP is done when 3 to 5 pilot companies each finish a real hire, on current hosting and without email.

**Built (Dec 26, 2026):** the speed baseline, items 3 and 4, and item 13 in the first MVP pull request; motion (items 1 and 2) in the second; the admin app section (item 5) in the third; site analytics (item 6) in the fourth; the docs pages rebuilt from shadcn blocks (item 5) in the fifth; speed (item 7) in the sixth; the real-model checks (item 8) in the seventh. **Next:** trials, compliance and the pilot (items 9 to 12).

### Suggested order

1. **Speed baseline** (part of item 7), so new animation can be measured against it.
2. **Landing page fit and the hiring teams hero** (items 3 and 4), the two visible faults. Then **organisations and invite-only access** (item 13), because the trials and the pilot depend on it.
3. **Motion** in the apps and on the marketing site (items 1 and 2).
4. **Admin app section** (item 5): observability. Its roadmap board and docs pages were removed on Dec 28, 2026.
5. **Site analytics** (item 6), then the remaining speed fixes (item 7).
6. **Trials, compliance and the pilot** (items 8 to 12). The real-model check can run alongside the steps above.

### Polish

| Item | What we’ll build | Done when |
| --- | --- | --- |
| 1. Motion in the platform apps (built) | Transitions between pages, tabs, panels, lists and pipeline stages, added to the design system. **Configurable** in two places: one settings file for speed, easing and which transitions run, and a Full, Reduced or Off choice for each user that starts from their device’s setting | Every transition uses the shared settings and has a Storybook example; Off removes all of them; no page feels slower |
| 2. Load animations on the marketing site (built) | Headlines, screenshots and sections arrive in a short sequence on every page, using the same settings. Each plays once and nothing loops, as the design system asks | All pages have one; text is readable straight away; reduced motion shows still pages |
| 3. Landing page without scroll on desktop (built) | Size the page to its real header and footer (141 px, not 124), and tighten the content so it also fits a 720 px high window | No scroll from 1280 × 720 to 1920 × 1080. Shorter windows and enlarged text can still scroll, so nothing is cut off |
| 4. Hiring teams hero (built) | Fill the empty right half with a small animated scene: a job description turning into a five-stage pipeline. It shows what the page sells and doesn’t repeat the landing page’s candidate card | Two balanced columns on desktop, one on phones; the product screenshot still shows below |

### Run

#### 5. A new Engineering section in the admin app (built)

| Page | What it holds | Done when |
| --- | --- | --- |
| Docs (removed on Dec 28, 2026) | The repo’s docs, readable and searchable in the app; the design system and its live component library; links to the Claude Docs, artifacts and design screens | Every document in the repo’s docs index opens from here, and updates when main deploys |
| Observability | One row per vendor (Vercel, Supabase, Inngest, OpenRouter, LiveKit, Langfuse, Sentry, GitHub Actions) with health, usage against its limit and a **link to its dashboard**; recent deployments; service health, speed and errors; failed jobs and event backlogs | A limit shows at 80%, before a candidate hits it; a failed deployment shows without opening Vercel |
| Roadmap board (removed on Dec 28, 2026) | A simple board with Later, Next, Doing and Done. Cards have a title, track, notes and a link to the issue or PR; they move by drag or keyboard. It starts filled with this document’s items | We plan from it, and each move is in the audit log |

Vendors without a usage API get a figure typed in by hand. Three vendors need a key for live figures, kept on the server; [how it works](../engineering/observability.md) lists them. Observability moved to the main menu, with failed jobs, when the other two pages went.

#### 6. Analytics on the marketing site (built)

**PostHog** collects visits, sources, pages and clicks on “Contact us” and “Sign in”. A page in the admin app shows them beside enquiries and sign-ups.

- **Consent first:** the site asks each visitor, and nothing is sent or stored until they accept. Visitors who decline aren’t counted, so visits will read low.
- **Admin page:** our server reads the figures through PostHog’s [query API](https://posthog.com/docs/api/queries) and keeps its own copy by day, so the page stays fast.
- **Needed from us:** a PostHog project in the EU, and an API key that can only run queries.

The privacy page changes in the same release. **Done when** the admin app shows visits to sign-ups for any week, and the figures match PostHog.

#### 7. Performance benchmarks and improvements (built)

Measure first, fix the worst, then keep a budget so it stays fixed. Today’s figures are from Dec 25 and 26, 2026 (`pnpm speed`).

| Part | Today | Target |
| --- | --- | --- |
| Main content shown on a mid-range phone over 4G | 0.6 to 1.4 s; the job board 2.3 s | Under 2.5 s |
| First JavaScript download | Candidate 231 KB, manager 237 KB, admin 236 KB (571, 441 and 232 KB before Dec 26) | Under 250 KB each, by loading heavy screens only when opened |
| Applying to a job | 2.35 s at p95, local stack | Under 3 s at p95 in production |
| Interviewer’s reply | 4.6 to 6.6 s at p95, about 2 s at the median (typed, real model, Dec 27) | Under 8 s at p95 for a typed turn |
| Requests once warm | 272 to 308 ms at the median in production; 3 to 20 ms locally | Find and fix the ten slowest queries under real data |
| First request after a quiet spell | 2.4 to 2.9 s for most services; 3.1 to 3.5 s for interview, builder and screening (7 to 8 s before Dec 26 for the slowest) | Under 3 s for every service |

**Done when** a scheduled benchmark reports to the observability page, and a pull request that breaks a page’s budget fails its checks.

Both are in place since Dec 26, 2026. **Left for later:** slow queries, including the analytics service loading every application to build its summary, are fixed once pilot data shows which ones matter.

#### 13. Organisations and invite-only access (built)

Hiring teams join by invitation, as an organisation. We invite its first admin, who then adds and manages the team. Candidates still sign up themselves.

| Part | What we’ll build |
| --- | --- |
| Invite only | The hiring sign-up page opens only from a valid invite link. Without one, or with a used, cancelled or expired link, it explains why and points to the contact form. The server refuses the sign-up too |
| Contact form for hiring teams | A “Contact us” form in the hiring teams section of the marketing site: name, work email, company, team size and message. It replaces “Try the preview” there |
| Enquiries in the admin app | Those messages get their own page, separate from support requests, with a status (new, contacted, invited, closed), notes and a button that starts an invite |
| Onboarding | From our admin app: name the organisation, set its listing allowance and invite its first admin |
| Team page | The organisation’s admin invites people, changes roles, removes people and sends password reset links. Every change is logged |
| Roles | **Admin** does everything a member does, and manages the team and the organisation’s settings. **Member** creates listings, reviews candidates and makes decisions |

Each workspace becomes an organisation and its current owner becomes the admin, so no listing or candidate data moves. Until there is email, invites are links that people copy and send. One email address belongs to one organisation, and can’t also be a candidate account.

**Done when** nobody can create a hiring account without an invite, a member is refused every team and settings action, an enquiry shows in the admin app and never in the support inbox, a removed person loses access within 15 minutes, and an organisation always keeps at least one admin.

#### 14. Reports for organisations (built)

Hiring teams generate a report for a period, keep it, and export it as CSV or PDF: hiring summary, pipeline and speed, assessment quality, AI decision record (with a decision log for audits) and usage. [What each one counts, and what it can't say yet](../engineering/organisation-reports.md).

#### 15. Neumorphic design and enterprise copy (built)

Every app and the marketing site share one neumorphic design system, live since Dec 28, 2026. Yellow surfaces mark work that requires action, destructive actions use hold to confirm, and theme and motion settings are on a User preferences page. The wording across the apps follows one enterprise vocabulary: [Hirevine design system](https://claude.ai/artifact/Gj5GLLk1dFjstTrP2FjsR8) and [MVP screens](https://claude.ai/artifact/UBCPzHPLYvyAMDrSgJBnqm).

#### 16. New design in the product (built)

Every app and the marketing site moved to one flat design on the Astro Vista theme: lists that fill the screen and are paged by number, notes in a solid colour by type, line, donut and radar charts, a top bar for candidates, and a marketing site with a clearer story. New with it: a candidate's report exports as a PDF, and messages to support reach admins without a refresh. Gone with it: withdrawing an application from the app, and typing in the AI interview, which is now a voice call only.

### Prove

| Item | What it covers | Done when |
| --- | --- | --- |
| 8. AI and voice checks (built) | Listing builder eval on the real model: 189 of 189 on Dec 27, 2026. Voice interviews on phones are marked done (Dec 25, 2026) | Builder scores 90% or more |
| 9. Trials | Five managers and five candidates each try one full journey | All ten finish without help, or what stopped them is fixed |
| 10. Compliance basics | Privacy and AI notices, consent, retention purge, data export and deletion, grievance contact, breach runbook | Notices match the product spec; purge and export work on a copy |
| 11. Ready to operate | Alerts and runbooks on top of the observability page, a tested backup restore, a check of Vercel’s non-commercial terms | An alert reaches us; a backup restores |
| 12. Closed pilot | 3 to 5 Indian startups on invite links, feedback from managers and candidates, success metrics in the admin app, sitemap submitted to Search Console | Each company finishes a real hire |

## MVP to beyond

Beyond MVP opens Hirevine to everyone. The order is a suggestion, and each group starts when its trigger is met.

| Group | Product | Engineering | Start when |
| --- | --- | --- | --- |
| Domain and email | Emailed password resets, email verification, and notification emails for candidates and managers | A Hirevine domain; an email adapter with delivery and bounce tracking | A domain is bought. First in line, because public sign-ups can’t rely on an admin |
| Public launch | Legal review of notices and consent; job pages in Google; an alternative for people who can’t use voice | Job pages rendered on a server with job posting data | Pilots have finished real hires |
| Paid plans | Plans and payments through Razorpay | Commercial hosting; paid models for interviews and grading; LiveKit Ship | A pilot asks to pay for more, and cost per candidate is known |
| Depth and teams | More roles, one person in several organisations, read status for each person, company knowledge base, search by meaning, proctoring, more take-home types, Naukri, LinkedIn and calendar integrations | An external MCP server on the existing tool registry; better retrieval (issues 26 to 30) | Customers ask, one item at a time |
| AWS migration | Google sign-in, MFA and single sign-on | Move to AWS in Mumbai with Cognito and Bedrock; the observability page adds AWS metrics and cost | Vendor cost or limits, or an enterprise buyer, calls for it |
| Reach | WhatsApp, phone sign-in, Hindi and regional languages, non-tech roles, EU and US markets | Public documentation site; regional hosting where the law needs it | The Indian launch segment is working |

## Risks and open decisions

| Risk | Decision (Dec 25, 2026) |
| --- | --- |
| Polish and internal tools delay the pilot | Accepted: the pilot can wait, so item 5 is built in full |
| New animation slows the apps | Agreed: take the speed baseline first; the budget check covers motion too |
| Candidates miss a stage because nothing is emailed | Accepted for now: pilot managers message them. Email stays beyond MVP |
| Free limits run out during the pilot | Accepted for now: stay on the free plans, then check usage and upgrade in the vendors’ dashboards later |
| Voice interviews fail on phones | Closed: the phone check is marked done |

**Decided:** PostHog for the marketing site. It replaced Google Analytics, whose figures need a Google Cloud project to read. Two roles in an organisation, Admin and Member. Notifications keep one read status for the whole organisation until after the MVP (all Dec 25, 2026).

**Still to decide**

- [ ] Name of the admin section: “Engineering” is the working name

## Detail behind this roadmap

- [Product spec](hirevine-mvp-product-spec.md): behaviour, limits, compliance rules
- [Engineering design](../engineering/hirevine-mvp-engineering-design.md): architecture, data model, decision log
- [Design system](../design-system/hirevine-design-system.md) and [design screens](https://claude.ai/artifact/UBCPzHPLYvyAMDrSgJBnqm)
- [Demo readiness](../engineering/demo-readiness.md): script and what to avoid on stage
- [Build record](build-record.md): what shipped in Phases 0 to 9 and the repo decision
