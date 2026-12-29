# Hirevine docs

New here? Read the [product spec](product/hirevine-mvp-product-spec.md) for what Hirevine does, then the
[engineering design](engineering/hirevine-mvp-engineering-design.md) for how it's built.

## Product

| Document | What it answers |
| --- | --- |
| [Roadmap](product/hirevine-roadmap.md) | Where the app is today, what is left in the MVP, and what comes beyond it |
| [API pagination and responses](product/api-pagination-and-responses.md) | The one shape for items, lists and errors, and which lists page |
| [Build record](product/build-record.md) | What shipped and when, the decisions behind it, and why the rebuild stayed in this repo |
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
| [Pipeline assistant](engineering/pipeline-assistant.md) | How "Ask about candidates" answers, and how names stay out of the model |
| [Voice agent](../services/voice-agent/README.md) | How do voice interviews run? |

## Design

| Document | What it answers |
| --- | --- |
| [Engineering design](engineering/hirevine-mvp-engineering-design.md) | Architecture, events, data model, security, the plan for each phase, and the decision log |
| [Tool registry or MCP](engineering/mcp-vs-tool-registry.md) | Why agents call tools in-process, and when an MCP server comes in |
| [Design system](design-system/hirevine-design-system.md) | Components, tokens and screen layouts |
| [Brand kit](design-system/hirevine-brand-kit.md) | Logo, colour, type and writing style |
| [Decision records](adr) | Quotes must verify (0003), outcomes released together (0004), the fake model in tests (0007), voice on LiveKit (0011), resume retrieval (0012), analytics read models (0013) |

## What each phase shipped

Each page covers what was built, where it differs from the design, its settings, its eval results, and what people see
when something fails.

| Phase | In short |
| --- | --- |
| 0. Platform foundations | Sign-in, events, the service template. Covered in the engineering design |
| [1. Pipeline builder](engineering/phase-1-pipeline-builder.md) | Job description to published pipeline |
| [2. Job board, apply, resume analysis](engineering/phase-2-apply-and-screening.md) | Applying, resume scores with quotes, decisions and notifications |
| [3. Plan limits and admin](engineering/phase-3-plan-limits-and-admin.md) | Quotas, caps, budgets and the admin app |
| [4. Online assessment](engineering/phase-4-online-assessment.md) | Timed tests and grading |
| [5. Take-home](engineering/phase-5-take-home.md) | Assignments and their review |
| [6. AI interview](engineering/phase-6-ai-interview.md) | The voice interview, its rules and its scoring |
| [7. Outcome](engineering/phase-7-outcome.md) | Closing, scoring and releasing |
| [8. Analytics and demo readiness](engineering/phase-8-analytics-and-demo.md) | Reports, load test, demo data |
| [9. Contact support and password resets](engineering/phase-9-contact-support.md) | Asking for help, the admin inbox, and the reset links an admin sends |
| [MVP: organisations and invite-only access](engineering/mvp-organisations.md) | Invites, admins and members, enquiries from hiring teams |
| [Demo readiness](engineering/demo-readiness.md) | What to do before each demo, and the script to follow |

`screenshots/current/` has the design of today, and the [MVP screens](https://claude.ai/artifact/UBCPzHPLYvyAMDrSgJBnqm) show
every page.

## Words the docs share

- **Demo:** the full loop from job description to outcome, built in Phases 0 to 9, live and ready to show.
- **MVP:** the phase we are in. Its product work is built; trials, compliance and a closed pilot are left.
- **Beyond MVP:** everything after that, including a domain and email, the public launch and the move to AWS.

The engineering design has a [longer glossary](engineering/hirevine-mvp-engineering-design.md#glossary).

## Keeping docs current

A new document needs a row in the tables above.

The roadmap, build record, product spec, engineering design, demo readiness and tool registry pages are copies of Claude
Docs, linked at the top of each. Edit the Claude Doc, then update the copy here.

## Older material

The v1 plans, the v1 decision records and the screenshots of each phase were removed on Dec 29, 2026. They are in the
repository's history, and v1 itself is under the `v1-final` tag.
