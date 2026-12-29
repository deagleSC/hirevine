# Hirevine product and engineering roadmap

Last updated Dec 29, 2026. Source of truth: [Claude Doc](https://claude.ai/artifact/StcDZFcC19feKqcQrjetx4); this file is an exported copy.

## Summary

Hirevine is live and **ready to demo**: a manager can take a job description all the way to released outcomes. The **MVP** is half done. The product work and the tools to run it are built, and trials, compliance and a closed pilot are left. **Beyond MVP** opens it to everyone, starting with a domain and email.

```
Demo: ready ──▶ Now to MVP ──3 to 5 pilots finish a real hire──▶ Beyond MVP
                trials, compliance, pilot                        domain and email first
```

|  | Today (demo) | Now to MVP | MVP to beyond |
| --- | --- | --- | --- |
| Who it’s for | People we show it to | Invited managers and their real candidates | Anyone, including paying teams |
| What it adds | The full hiring loop, support, invites, the new design, reports | Trials, compliance, alerts, the pilot | Domain and email, public launch, paid plans, team features, AWS |
| Done when | Done: the last checks passed on Dec 29, 2026 | 3 to 5 pilot companies each finish a real hire | Each item has its own trigger |

There are no dates. Each stage starts when the one before it is done.

## Where the app is today

Phases 0 to 9 and the MVP’s product work are merged and live, and the full hiring loop works in production. The last checks by hand, signing in to each app and one live voice interview on the new design, were marked done on Dec 29, 2026.

### Product

| Area | What works now |
| --- | --- |
| Hiring managers | Job description to a published pipeline through chat, candidates board, evidence-quoted scores, “Ask about candidates”, outcomes released together, analytics, reports to export |
| Candidates | Job board, apply, take-home, timed assessment, AI voice interview, outcome letter with feedback |
| Admin | Overview, support inbox, enquiries, users, organisations, invites, listings, AI usage and cost, audit log, and Observability: integrations, services with failed jobs, and releases |
| Marketing site | Landing page, hiring teams and jobseekers pages, responsible AI, contact, search and link previews |
| Limits | Free plan with 2 listings and 200 applicants a listing; notifications in the app only; password resets sent by an admin |

### Engineering

| Area | Where it stands |
| --- | --- |
| Architecture | Twelve FastAPI services behind one gateway, events through Inngest, one Postgres in Mumbai with a schema per service, a LiveKit voice agent |
| Apps | React and Vite for manager, candidate and admin; Next.js for marketing; one shared component library |
| Hosting | Vercel (Hobby), Supabase, Inngest and LiveKit Cloud; merging to main deploys everything except the voice agent |
| Quality | All 11 production journeys passed twice on Dec 23, 2026. The AI evals pass on the real model; the listing builder scored 189 of 189 on Dec 27 |
| Load, on a local stack with a fake model | 200 of 200 applicants admitted; applying took 2.35 s at p95 |

## Now to MVP

The MVP is done when 3 to 5 pilot companies each finish a real hire, on current hosting and without email. Items keep the numbers they were planned with.

### What’s left

In this order:

| Item | What it covers | Done when |
| --- | --- | --- |
| 9. Trials | Five managers and five candidates each try one full journey | All ten finish without help, or what stopped them is fixed |
| 10. Compliance basics | Privacy and AI notices, consent, retention purge, data export and deletion, grievance contact, breach runbook | Notices match the product spec; purge and export work on a copy |
| 11. Ready to operate | Alerts and runbooks on top of the observability page, a tested backup restore, a check of Vercel’s non-commercial terms | An alert reaches us; a backup restores |
| 12. Closed pilot | 3 to 5 Indian startups on invite links, feedback from managers and candidates, success metrics in the admin app, sitemap submitted to Search Console | Each company finishes a real hire |

### Built

| Item | What it does | More |
| --- | --- | --- |
| 1 and 2. Motion | Pages, tabs, lists, panels and pipeline stages move, from one settings file. Each person chooses Full, Reduced or Off. Marketing pages load with a short sequence | [Design system](../design-system/hirevine-design-system.md) |
| 3 and 4. Marketing pages | The landing page fits a desktop window without scrolling, and the hiring teams page opens on an animated product story | [Live site](https://hirevine.vercel.app) |
| 5. Observability | Health, limits, releases, services and failed jobs in the admin app. Its roadmap board and docs pages were removed on Dec 28, 2026 | [Observability](../engineering/observability.md) |
| 6. Site analytics | PostHog on the marketing site, only after a visitor accepts, with visits beside enquiries and sign-ups in the admin app | [Site analytics](../engineering/site-analytics.md) |
| 7. Speed | Every page meets its target on a mid-range phone, and a pull request that breaks a page’s limit fails its checks | [Performance](../engineering/performance.md) |
| 8. AI and voice checks | Listing builder eval on the real model: 189 of 189. Voice interviews on phones marked done on Dec 25, 2026 | [Testing and evals](../engineering/testing.md) |
| 13. Organisations | Hiring teams join by invitation, with admins and members. Candidates still sign up themselves | [Organisations](../engineering/mvp-organisations.md) |
| 14. Reports | Five reports for a period, kept and exported as CSV or PDF. The usage report shows plan limits since Dec 29, 2026 | [Reports](../engineering/organisation-reports.md) |
| 15 and 16. New design | One flat design on the Astro Vista theme in every app and the marketing site, with paged lists, new charts, candidate reports as PDF, and support messages that arrive without a refresh. It replaced the neumorphic design (item 15) on Dec 29, 2026. Withdrawing from the app and typing in the AI interview are gone | [Design system](https://claude.ai/artifact/Gj5GLLk1dFjstTrP2FjsR8), [MVP screens](https://claude.ai/artifact/UBCPzHPLYvyAMDrSgJBnqm) |

**Speed today** (`pnpm speed`, Dec 25 to 27, 2026)

| Part | Today | Target |
| --- | --- | --- |
| Main content shown on a mid-range phone over 4G | 0.6 to 1.4 s; the job board 2.3 s | Under 2.5 s |
| First JavaScript download | Candidate 231 KB, manager 237 KB, admin 236 KB | Under 250 KB each |
| Applying to a job | 2.35 s at p95, local stack | Under 3 s at p95 in production |
| Interviewer’s reply | 4.6 to 6.6 s at p95, about 2 s at the median (real model) | Under 8 s at p95 |
| First request after a quiet spell | 2.4 to 2.9 s for most services; 3.1 to 3.5 s for interview, builder and screening | Under 3 s for every service |

**Left for later:** slow queries, including the analytics service loading every application to build its summary, are fixed once pilot data shows which ones matter.

## MVP to beyond

Beyond MVP opens Hirevine to everyone. The order is a suggestion, and each group starts when its trigger is met.

| Group | Product | Engineering | Start when |
| --- | --- | --- | --- |
| Domain and email | Emailed password resets, email verification, and notification emails for candidates and managers | A Hirevine domain; an email adapter with delivery and bounce tracking | A domain is bought. First in line, because public sign-ups can’t rely on an admin |
| Public launch | Legal review of notices and consent, including a lawyer’s view on candidates withdrawing consent through support; job pages in Google; an alternative for people who can’t use voice; a review of the orange button’s contrast (white text on it is 3.6:1, and WCAG AA asks for 4.5:1) | Job pages rendered on a server with job posting data | Pilots have finished real hires |
| Paid plans | Plans and payments through Razorpay | Commercial hosting; paid models for interviews and grading; LiveKit Ship | A pilot asks to pay for more, and cost per candidate is known |
| Depth and teams | More roles, one person in several organisations, read status for each person, company knowledge base, search by meaning, proctoring, more take-home types, Naukri, LinkedIn and calendar integrations | An external MCP server on the existing tool registry; better retrieval (issues 26 to 30) | Customers ask, one item at a time |
| AWS migration | Google sign-in, MFA and single sign-on | Move to AWS in Mumbai with Cognito and Bedrock; the observability page adds AWS metrics and cost | Vendor cost or limits, or an enterprise buyer, calls for it |
| Reach | WhatsApp, phone sign-in, Hindi and regional languages, non-tech roles, EU and US markets | Public documentation site; regional hosting where the law needs it | The Indian launch segment is working |

## Risks and decisions

| Risk | Decision (Dec 25, 2026) |
| --- | --- |
| Candidates miss a stage because nothing is emailed | Accepted for now: pilot managers message them. Email stays beyond MVP |
| Free limits run out during the pilot | Accepted for now: stay on the free plans, then check usage and upgrade in the vendors’ dashboards later |
| Voice interviews fail on phones | Closed: the phone check is marked done |
| Candidates can withdraw consent only through support | Moved beyond MVP (Dec 29, 2026): a lawyer reviews it before the public launch |
| White text on the orange button is under the contrast guideline | Left as it is (Dec 29, 2026), to review beyond MVP |

**Decided:** PostHog for the marketing site. It replaced Google Analytics, whose figures need a Google Cloud project to read. Two roles in an organisation, Admin and Member. Notifications keep one read status for the whole organisation until after the MVP (all Dec 25, 2026).

## Detail behind this roadmap

- [Product spec](hirevine-mvp-product-spec.md): behaviour, limits, compliance rules
- [Engineering design](../engineering/hirevine-mvp-engineering-design.md): architecture, data model, decision log
- [Design system](../design-system/hirevine-design-system.md) and [design screens](https://claude.ai/artifact/UBCPzHPLYvyAMDrSgJBnqm)
- [Demo readiness](../engineering/demo-readiness.md): the script and what to avoid on stage
- [Build record](build-record.md): what shipped and when, and why the rebuild stayed in this repo
