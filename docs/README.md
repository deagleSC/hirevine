# Hirevine docs

New here? Read the [product spec](product/hirevine-mvp-product-spec.md) for what Hirevine does, then the
[engineering design](engineering/hirevine-mvp-engineering-design.md) for how it's built.

## Product

| Document | What it answers |
| --- | --- |
| [Roadmap](product/hirevine-roadmap.md) | Where the app is today, the plan to the MVP, and what comes beyond it, for product and engineering |
| [API pagination and responses](product/api-pagination-and-responses.md) | Which lists need paging, the one response format, and the order to roll it out |
| [Build record](product/build-record.md) | What Phases 0 to 9 shipped, roadmap decisions, and why the rebuild stayed in this repo |
| [Product spec](product/hirevine-mvp-product-spec.md) | Who it's for, what's in and out of scope, limits, edge cases, compliance |

## Working on the code

| Document | What it answers |
| --- | --- |
| [Local development](engineering/local-development.md) | How do I run it? |
| [Services and packages](engineering/services.md) | What does each part do, and how do I add a service? |
| [Testing and evals](engineering/testing.md) | How do I check my change? |
| [Performance](engineering/performance.md) | How fast is it, and how do I measure a change? |
| [Deployment](engineering/deployment.md) | How does it get to production? |
| [Observability](engineering/observability.md) | The admin app's view of integrations, services and releases, and the vendor keys |
| [Site analytics](engineering/site-analytics.md) | How visits to the marketing site are counted, and how to connect PostHog |
| [Organisation reports](engineering/organisation-reports.md) | What each report counts, what it can't say, and how reports are kept |
| [Voice agent](../services/voice-agent/README.md) | How do voice interviews run? |

## Design

| Document | What it answers |
| --- | --- |
| [Engineering design](engineering/hirevine-mvp-engineering-design.md) | Architecture, events, data model, security, the plan for each phase, and the decision log |
| [Tool registry or MCP](engineering/mcp-vs-tool-registry.md) | Why agents call tools in-process, and when an MCP server comes in |
| [Design system](design-system/hirevine-design-system.md) | Components, tokens and screen layouts |
| [Brand kit](design-system/hirevine-brand-kit.md) | Logo, colour, type and writing style |

## What each phase shipped

Each page covers what was built, where it differs from the design, its settings, its eval results, and what people see
when something fails.

| Phase | In short |
| --- | --- |
| 0. Platform foundations | Sign-in, events, the service template. Covered in the engineering design |
| [1. Pipeline builder](engineering/phase-1-pipeline-builder.md) | Job description to published pipeline |
| [2. Job board, apply, resume analysis](engineering/phase-2-apply-and-screening.md) | Applying, and resume scores with quotes |
| [3. Plan limits and admin](engineering/phase-3-plan-limits-and-admin.md) | Quotas, caps, budgets and the admin app |
| [4. Online assessment](engineering/phase-4-online-assessment.md) | Timed tests and grading |
| [5. Take-home](engineering/phase-5-take-home.md) | Assignments and their review |
| [6. AI interview](engineering/phase-6-ai-interview.md) | Typed and voice interviews |
| [After 6. UI feedback and pipeline assistant](engineering/ui-feedback-and-pipeline-assistant.md) | Notification roll-ups, candidate pages, "Ask about candidates" |
| [After 8. Live test feedback](engineering/live-test-feedback.md) | Fixes from the first full live test in production |
| [7. Outcome](engineering/phase-7-outcome.md) | Closing, scoring and releasing |
| [8. Analytics and demo readiness](engineering/phase-8-analytics-and-demo.md) | Reports, load test, demo data |
| [9. Contact support, invites and password resets](engineering/phase-9-contact-support.md) | Asking for help, the admin inbox, and the links an admin sends |
| [MVP: organisations and invite-only access](engineering/mvp-organisations.md) | Invites, admins and members, enquiries from hiring teams |
| [Demo readiness](engineering/demo-readiness.md) | What to do before a demo, and the script to follow |

Screenshots are in `screenshots/phase-2/` to `screenshots/phase-9/`. They record each phase as it was built, so they show the
look before the neumorphic design system; `screenshots/neumorphic/` has the current one.

## Words the docs share

- **Demo:** where we are now. The full loop from job description to outcome, built in Phases 0 to 9 and live.
- **MVP:** the next phase. A closed pilot with real managers and candidates.
- **Beyond MVP:** everything after that, including a domain and email, the public launch and the move to AWS.

The engineering design has a [longer glossary](engineering/hirevine-mvp-engineering-design.md#glossary).

## Keeping docs current

A new document needs a row in the tables above.

The roadmap, product spec, engineering design and tool registry pages are copies of Claude Docs, linked at the top of
each. Edit the Claude Doc, then update the copy here.

## Older material

These describe v1 and are kept for reference:

- `plans/`: the v1 implementation plans.
- `adr/0001` to `adr/0010`: v1 decisions. ADRs 0011 to 0013 are current and record v2 decisions.
- The loose images in `screenshots/`.
