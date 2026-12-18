# Hirevine docs

The rebuild on `refactor/mvp` runs in three parts, and every doc uses the same names for them:

- **Demo phase** (Phases 0 to 8): the full loop from JD to outcome, ready to demo.
- **MVP phase** (Phases 9 and 10): what real pilot customers and their candidates need. This is the MVP.
- **Beyond MVP** (Phase 11 onwards): the knowledge base, MCP server, AWS move, docs app, and the roadmap's Monetise, Depth and teams, and Scale and expand stages.

| Document | What it covers |
| --- | --- |
| [Roadmap and fresh-repo evaluation](product/hirevine-roadmap.md) | Where the product stands, the repo decision, the phases and their gates, risks |
| [MVP product spec](product/hirevine-mvp-product-spec.md) | Users, scope, out of scope, pipeline behaviour, plans and limits, edge cases, compliance |
| [MVP engineering design](engineering/hirevine-mvp-engineering-design.md) | Architecture, engineering principles, event-driven design, tech stack, data model, implementation plan, Beyond MVP, decision log |
| [Phase 1: pipeline builder](engineering/phase-1-pipeline-builder.md) | What Phase 1 shipped, model provider settings, builder eval results, and what the manager sees when something fails |
| [Phase 2: job board, apply, resume analysis](engineering/phase-2-apply-and-screening.md) | What Phase 2 shipped, the resume analysis graph and stage states, storage settings, screening eval gates and results, and failure handling |
| [Phase 3: plan limits and admin](engineering/phase-3-plan-limits-and-admin.md) | What Phase 3 shipped: listing quota, applicant caps, daily AI budgets in rupees, rate limits, the admin app and audit log, and what happens when a limit is hit |
| [Phase 4: online assessment](engineering/phase-4-online-assessment.md) | What Phase 4 shipped: question pools, timed attempts with autosave and time-out hand-in, grading with verified quotes, the grading eval results, and failure handling |
| [MCP vs in-process tool registry](engineering/mcp-vs-tool-registry.md) | Why agents use an in-process tool registry now, and when an MCP server comes in |
| [Design system](design-system/hirevine-design-system.md) and [brand kit](design-system/hirevine-brand-kit.md) | shadcn setup, tokens, blocks per screen, brand and logos |

The roadmap, product spec, engineering design and MCP decision are exported from Claude Docs, which stay the source of truth; each file links its Claude Doc at the top. Re-export them here after changes. The engineering design is the only place that details beyond-MVP work; the other docs point to it.

Screenshots for Phases 2 to 4 are in `screenshots/phase-2/` to `screenshots/phase-4/`; the loose files in `screenshots/` are from v1.

Older material describes v1 on `main` and is kept for reference: `plans/` (v1 implementation plans) and `adr/` (v1 decisions; the MVP decision log replaces them).
