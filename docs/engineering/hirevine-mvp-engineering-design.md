# Hirevine MVP engineering design

Last updated Dec 16, 2026. Source of truth: [Claude Doc](https://claude.ai/artifact/NnycE7ekvhyMoDKPx9b6h2); this file is an exported copy.

**Contents:** [How to use this doc](#how-to-use-this-doc) · [Summary](#summary) · [Engineering principles](#engineering-principles) · [High-level design](#high-level-design-hld) · [Event-driven design](#event-driven-design) · [MCP server](#mcp-server) · [Tech stack](#tech-stack) · [Trade-offs](#trade-offs) · [Repo structure](#repo-structure) · [Low-level design](#low-level-design-lld) · [Data model](#data-model-and-relationships) · [Security](#security-privacy-and-ai-quality) · [Deployment](#deployment) · [Implementation plan](#implementation-plan) · [Branch and cutover](#branch-and-cutover-plan) · [Risks](#risks-and-open-technical-questions) · [After the MVP](#after-the-mvp-out-of-scope) · [Decision log](#appendix-decision-log) · [Sources](#sources)

## How to use this doc

This doc covers **the MVP only**: what we build first, how it fits together, and why. Everything planned for after the MVP is in the "After the MVP (out of scope)" section near the end, and nowhere else. If a section doesn't mention a later change, that change isn't part of the MVP. The product behaviour behind this design is in the [Hirevine MVP product spec](../product/hirevine-mvp-product-spec.md).

**New to the project? Read in this order:**

1. **Summary** and **Engineering principles**: the shape of the system and the rules every service follows.
2. **High-level design** and **Event-driven design**: the services, what each one owns, and how they talk to each other.
3. **Low-level design** and **Data model**: conventions, the AI graphs, the stage-run state machine and the five main flows.
4. **Implementation plan**: what gets built in each phase, and how we know a phase is done.
5. **Appendix: decision log**: why each choice was made, what we turned down, and when to revisit it.

### Glossary

| Term | Meaning |
| --- | --- |
| Workspace | The tenant: a hiring manager's account. It owns listings, plan limits and data, and every business row and event carries its `workspace_id`. |
| Listing | A job post and its pipeline. It counts against the plan the first time it is published. |
| Pipeline | The ordered stages (nodes) a candidate goes through for one listing. Pipelines are versioned, and each application stays on the version it started with. |
| Node | One pipeline stage: resume analysis, take-home, online assessment (OA), AI interview or outcome. |
| Stage run | One candidate's pass through one node, tracked by the stage-run state machine. |
| Grant | A record that adds listings to a workspace's quota. The quota is the sum of its grants. |
| Outbox and inbox | Tables that make publishing events reliable (outbox) and make handling the same event twice harmless (inbox). |
| Saga | A command that spans services, made of steps that each have an undo step in case a later step fails. |
| Read model | A table that one service builds from another service's events, so it can answer queries without calling that service. |
| Graph | A LangGraph workflow: one AI task split into typed steps that can each be retried. |
| MCP | Model Context Protocol: the open protocol AI assistants use to call tools in other products. Hirevine's MCP server lets a manager's own assistant work with Hirevine. |
| Evidence | The exact quote from a candidate's material that a score relies on. Code checks that it really exists. |

## Summary

Hirevine MVP is twelve FastAPI microservices behind one API gateway, with React + Vite apps and a Next.js site in front. It runs on Vercel and managed vendors, with vendor code behind adapters so hosting can change later without a rewrite. It implements the [Hirevine MVP product spec](../product/hirevine-mvp-product-spec.md) and is built from scratch on `refactor/mvp`.

| Layer | MVP choice |
| --- | --- |
| Front ends | React + Vite apps for manager, candidate and admin; Next.js marketing site and public job board |
| Backend | 12 FastAPI microservices, one Vercel project each (free Hobby plan) |
| Communication | Domain events through Inngest by default; internal HTTP only where the user needs an answer now |
| AI | LangChain + LangGraph, with OpenRouter free models |
| Voice interview | LiveKit Cloud agent with built-in speech to text and text to speech |
| Database and files | Supabase Postgres and Storage (Mumbai), one schema per service |
| Auth | Own email and password auth in the identity service |
| UI | shadcn components and blocks, with a Storybook design system |
| AI assistant access | One remote MCP server (`apps/mcp`) for hiring managers' AI assistants, signed in with OAuth 2.1 through the identity service |

### **Key decisions**

1. **Microservices by business capability.** Twelve services, each owning its data, API and events.
2. **One database, one schema per service, for now.** Each schema can become its own database on AWS.
3. **Events through a transactional outbox.** No event is lost, and consumers handle duplicates.
4. **LangChain and LangGraph for every AI flow**, including the live interviewer.
5. **shadcn first in the UI**, with every shared component documented in Storybook.
6. **Separate apps per role**, not runtime micro-frontends; public job pages in Next.js for search engines.
7. **Vendor code behind adapters**, so the AWS move is configuration, not a rewrite.
8. **Free plan only:** 2 listings per workspace, no payments at MVP.
9. **Data in India** (Mumbai region) wherever the vendor offers it.
10. **One MCP server for managers' AI assistants**, with read and draft tools only; decisions about candidates stay in the app.

## Engineering principles

Every service and every PR follows these principles. When a design choice has to break one, the PR says why.

### Event-driven by default

- Each service owns its data and announces changes as events, and other services react to them. A service never reads another service's tables.
- An event is a fact in the past tense, such as `listing.published`. Only the service that owns that domain publishes it.
- A synchronous call is used in only two cases: the user is waiting for the answer (plan checks), or the data is too big to put in an event (evidence for an interview plan). Everything else goes through events.
- Events leave through the outbox in the same transaction as the change. Delivery is at least once and in no guaranteed order, so every consumer is idempotent and checks state before it acts.
- The envelope, the delivery rules and the full list of events are in **Event-driven design**.

### Multi-tenant SaaS

- **Tenant isolation:** `workspace_id` is on every business row and in every access token, event, log line and trace. Postgres row-level security enforces it as a backstop behind the service checks.
- **Fair use per tenant:** plan limits, daily AI budgets and rate limits are counted per workspace and per user. Background jobs are capped per workspace with Inngest concurrency keys, so one busy workspace can't slow down the others.
- **Audit:** admin actions and overrides go to an append-only audit log, with the person who did it and the reason.
- **Data lifecycle:** consent is recorded per application. Deleting an account publishes `user.deleted`, and every service holding that user's data erases it. Retention follows the DPDP Rules.
- **Cost visibility:** AI usage is recorded per workspace, listing and candidate, so we know what each customer costs before we set prices.

### Service design

- **API first, contract tested:** every service publishes an OpenAPI spec, and clients are generated from it. Contract tests cover both HTTP APIs and event payloads in CI.
- **Backward-compatible changes:** APIs are versioned (`/v1`) and only grow. Event schemas are versioned, and a breaking change is a new event type. Database migrations use expand-then-contract, so old and new code can run side by side during a deploy.
- **Stateless, twelve-factor services:** config and secrets come from the environment, and no service keeps local state. Each service runs the same way in Docker locally and on Vercel.
- **Idempotent commands:** every POST takes an `Idempotency-Key`, so a retry from the client, a job or another service is never applied twice.
- **Fail soft:** every sync call has a timeout and one retry. AI tasks have fallback models, voice interviews have a typed fallback, and a failed stage can be scored by hand.
- **Observable:** one trace ID follows a request from the browser through each service, event and model call. Logs are structured, and errors go to Sentry.
- **Secure by default:** least-privilege database roles, short-lived tokens, private storage behind signed URLs, and candidate content treated as untrusted input to models.
- **Portable:** vendor SDKs are used only inside adapter libraries.

## High-level design (HLD)

```mermaid
flowchart TB
  subgraph FE[Front ends]
    MK[Marketing site<br/>Next.js, public job pages]
    MG[Manager app<br/>Vite, shadcn, AI Elements]
    AD[Admin app<br/>Vite, shadcn blocks]
    CA[Candidate app<br/>Vite, LiveKit client]
  end
  GW[API gateway<br/>Vercel rewrites route /v1/service-name; every service checks the access JWT]
  MK & MG & AD & CA --> GW
  subgraph SV[FastAPI microservices: one Vercel project and one Postgres schema each]
    identity[identity<br/>auth, workspaces, roles]
    listing[listing<br/>jobs, pipelines, board]
    builder[builder<br/>LangGraph JD agent]
    application[application<br/>stage-run engine]
    screening[screening<br/>resume analysis]
    assessment[assessment<br/>OA and take-home]
    interview[interview<br/>plans, rooms, scoring]
    outcome[outcome<br/>scores, release]
    plan[plan<br/>quotas, caps, budgets]
    notification[notification<br/>in-app, SSE]
    analytics[analytics<br/>funnels, AI usage]
    admin[admin<br/>moderation, audit]
  end
  GW --> SV
  BUS[[Event bus<br/>outbox + relay on Inngest, at least once]]
  SV <--> BUS
  SB[(Supabase<br/>Postgres, Storage, pgvector)]
  OR[OpenRouter<br/>LLMs through LangChain]
  IN[Inngest Cloud<br/>events, jobs, retries, cron]
  LK[LiveKit Cloud<br/>rooms and hosted voice agent]
  SV --> SB
  SV --> OR
  BUS <--> IN
  CA -. interview audio .-> LK
  LK -- turns --> interview
```

*Twelve services behind one gateway, connected by events through an outbox.*

Every app calls the gateway, which routes to one service per path prefix. Services react to each other's events through the event bus; the few calls that need an immediate answer go over internal HTTP. The candidate's browser streams interview audio straight to LiveKit Cloud (right-hand line), where the hosted voice agent joins the room and reports each turn to the interview service. Langfuse and Sentry receive traces and errors from every service. Managers' AI assistants reach the platform through the MCP server (`apps/mcp`), which calls the gateway like the other apps (see **MCP server**).

### **Service catalog**

| Service | Owns | Main API (through the gateway) | Publishes | Consumes |
| --- | --- | --- | --- | --- |
| identity | Users, credentials (argon2id hashes), refresh tokens, profiles, workspaces, members, roles. Issues 15-minute access JWTs with role and workspace claims, and publishes its public keys (JWKS). | Sign-up, sign-in, refresh, sign-out, `/v1/identity/me`, workspace settings | workspace.created, user.deleted | none |
| listing | Jobs, pipeline versions, share links, the public job board read model | Listings CRUD, publish, close, `/v1/listing/public/*`; internal: hide or restore | listing.published, listing.closed, listing.moderated, pipeline.versioned | pipeline.patch.approved |
| builder | Agent threads, LangGraph checkpoints | `/v1/builder/threads/{id}/messages` (AI SDK stream) | pipeline.patch.approved, ai.usage.recorded | listing.published |
| application | Applications, consents, stage runs, the stage-run state machine | Apply, withdraw, board, advance, stop, override | application.submitted, stage.invited, stage.advanced, stage.stopped, applications.settled | stage.submitted, stage.scored, listing.closed, user.deleted |
| screening | Resumes, extracted and redacted text, chunks and vectors, resume scores | Resume upload URL, report | stage.scored (resume), ai.usage.recorded | application.submitted, user.deleted |
| assessment | OA question pools, attempts and answers; take-home briefs and submissions; their scores | Start attempt, save answer, submit; submit take-home | stage.submitted, stage.scored (OA, take-home), ai.usage.recorded | stage.invited (OA, take-home), listing.published, user.deleted |
| interview | Interview plans, sessions, turns, scores; LiveKit tokens; internal API for the voice agent | Start interview (token), device check | stage.submitted, stage.scored (interview), ai.usage.recorded | stage.invited (interview), user.deleted |
| outcome | Final reports, ranks, outcome messages, release | Report, drafts, edit, release | outcome.released, ai.usage.recorded | stage.scored, applications.settled, user.deleted |
| plan | Plans, quota grants, applicant counters, AI budgets | Plan usage; internal: reserve-listing, admit-applicant, check-budget, add-grant | quota.granted, budget.exceeded | workspace.created, ai.usage.recorded |
| notification | Notifications, SSE streams | List, mark read, `/v1/notification/stream` | none | Events marked for notification in the event catalog, user.deleted |
| analytics | Read models built from events (funnels, stage times, score distributions, AI cost) | Manager analytics, admin usage | none | Most domain events, ai.usage.recorded |
| admin | Audit log, moderation records | Admin endpoints. Changes go through the owning service's internal API (such as hiding a listing or adding a grant), and that service publishes the event. | none | none |

### **Communication rules**

- **Async by default:** domain events through the outbox, as described in **Event-driven design**.
- **Sync only when needed:** internal HTTP with a short-lived service JWT (issued by the calling service), a 2-second timeout and one retry. It is used for commands the user is waiting on (publishing asks plan to reserve a listing; applying asks plan to admit an applicant) and for on-demand reads too big for an event (interview fetches screening and assessment evidence to build a plan; the voice agent fetches that plan).
- **Sagas, not distributed transactions:** for example, publishing reserves a listing in plan and then publishes; if publishing fails, it releases the reservation.
- **No shared tables:** a service that needs another service's data calls its API or keeps a small read model fed by events. The job board and analytics work this way.

## Event-driven design

### Event envelope

Every event uses the same envelope, defined in `libs/hirevine_events`.

| Field | Meaning |
| --- | --- |
| id | Unique event ID (UUID v7). Consumers use it to drop duplicates. |
| type | Past-tense name, `<domain>.<fact>`, such as `stage.scored` |
| version | Schema version of `data`. A breaking change gets a new type. |
| source | The service that published it |
| time | When the fact happened, in UTC |
| workspace\_id | The tenant the event belongs to |
| subject | The main entity ID: a listing, application or stage run |
| correlation\_id | Links every event from one user action or saga. It is also the trace ID. |
| data | IDs and small values only, never personal data. Consumers fetch more from the owner's API if they need it. |

### Delivery rules

- **Publish:** the service writes the event to its outbox table in the same transaction as the change. After the commit, a relay sends it to Inngest, and a cron job every minute sends anything that was left behind.
- **Consume:** each consumer is an Inngest function inside the consuming service. It writes the event ID to its inbox table in the same transaction as its own change, so a repeated delivery does nothing.
- **Order:** not guaranteed. Consumers compare the current state, such as a stage run's status or a version number, and ignore events that would move an entity backwards.
- **Failure:** Inngest retries with backoff. After the last retry the event is marked failed and shows up in the admin jobs view, where it can be replayed. Sentry alerts on failed events and on a growing outbox backlog.
- **Fairness:** consumer functions use `workspace_id` as their concurrency key.
- **No personal data in events:** events carry IDs, so candidate data doesn't spread between services and each service erases its own data.

### Event catalog

| Event | Producer | Consumers | Meaning |
| --- | --- | --- | --- |
| workspace.created | identity | plan | A new workspace exists, and plan adds the free plan grant |
| user.deleted | identity | application, screening, assessment, interview, outcome, notification | A user deleted their account, and every service erases or anonymises their data |
| pipeline.patch.approved | builder | listing | The manager approved a pipeline change proposed in chat |
| pipeline.versioned | listing | analytics | A new pipeline version was saved |
| listing.published | listing | builder, assessment, analytics, notification | A listing is live, and assessment pre-generates its OA questions |
| listing.closed | listing | application, analytics, notification | The manager closed a listing, with a close mode |
| listing.moderated | listing | notification, analytics | An admin hid or restored a listing |
| application.submitted | application | screening, analytics, notification | A candidate applied, and resume analysis starts |
| stage.invited | application | assessment, interview, notification | A candidate was invited to a node |
| stage.submitted | assessment, interview | application, analytics | A candidate finished a node, and the producing service starts scoring |
| stage.scored | screening, assessment, interview | application, outcome, analytics, notification | A node's score and evidence are ready |
| stage.advanced | application | analytics, notification | The manager moved a candidate to the next node |
| stage.stopped | application | analytics | The manager stopped a candidate at a node |
| applications.settled | application | outcome | Every open stage run on a closed listing has ended, so outcomes can be computed |
| outcome.released | outcome | notification, analytics | Outcomes are now visible to candidates |
| quota.granted | plan | analytics, notification | Listings were added to a workspace's quota |
| budget.exceeded | plan | notification, analytics | A daily AI budget ran out, and new AI work waits until the next day |
| ai.usage.recorded | builder, screening, assessment, interview, outcome | plan, analytics | Tokens and cost of one model call |

`stage.submitted` and `stage.scored` share one schema with a `node_type` field, so the application service handles every node the same way. Each node service publishes them only for its own node types.

## MCP server

Hiring managers can connect their own AI assistant (Claude, ChatGPT, Cursor or any other MCP client) to Hirevine and work with their listings and candidates from it. The MVP ships one remote MCP server with read tools and three draft-only write tools; every decision about a candidate stays in the manager app.

### **Shape**

- **An app, not a service.** `apps/mcp` is a Python app on the official MCP Python SDK, serving Streamable HTTP at one URL (for example `https://mcp.<hirevine-domain>/mcp`), deployed as its own Vercel project in Mumbai. Like the web apps, it owns no schema, publishes no events and reaches services only through the gateway, so the twelve services and their boundaries don't change.
- **Stateless.** It targets MCP protocol 2026-07-28, which removed sessions and the `initialize` handshake, so every tool call is one short request that fits a Vercel function. The SDK also answers clients still on 2025-11-25.
- **Thin tools.** Each tool validates its input, calls one or two public service APIs, and shapes the result for a model: short fields, stable IDs, a deep link to the same page in the manager app. Tool lists are returned in a fixed order.

### **Auth and workspace scoping**

- **Resource server.** The MCP server serves OAuth 2.0 Protected Resource Metadata (RFC 9728) and answers an unauthenticated call with `401` and `WWW-Authenticate: Bearer resource_metadata="…", scope="…"`. It accepts only access tokens whose audience is its own URL (RFC 8707 resource indicators).
- **Authorization server in the identity service.** Identity adds OAuth 2.1 endpoints: authorization server metadata (RFC 8414); an authorize endpoint backed by a sign-in and consent page in the manager app that names the client and shows its redirect host; a token endpoint (authorization code with S256 PKCE, form-encoded, `iss` in responses per RFC 9207, rotating refresh tokens, `invalid_grant` on a reused or revoked one); and revocation.
- **Client registration.** Client ID Metadata Documents are the main path (`client_id_metadata_document_supported: true`, public clients with `none` at the token endpoint), fetched with SSRF protection and cached. Dynamic Client Registration stays on as a rate-limited fallback for older clients, since the 2026-07-28 spec deprecates but keeps it. Loopback redirects match `localhost` and `127.0.0.1` on any port, for CLI clients such as Claude Code.
- **Who can connect.** Only users with the manager role. Candidate and admin logins are refused at the consent page.
- **Tokens.** 15-minute access tokens carry `sub`, `workspace_id`, `client_id` and the granted scopes; refresh tokens are stored hashed and tied to the client. New tables in the identity schema: `oauth_clients` (client_id, kind: cimd or dcr, name, redirect_uris, metadata_fetched_at), `oauth_grants` (user_id, workspace_id, client_id, scopes, created_at, revoked_at) and `oauth_codes`.
- **No token passthrough.** For each tool call the MCP server exchanges its token at an internal identity endpoint (RFC 8693 token exchange) for an ordinary 15-minute access JWT with the same user and workspace claims, narrowed to the granted scopes, plus an `act` claim naming the MCP client. Services check it like any other access JWT, RLS applies as usual, and every write records which client acted.
- **Revoking.** A "Connected AI apps" page in manager settings lists each client, its scopes and when it was last used; revoking deletes its refresh tokens, and its access tokens expire within 15 minutes.

### **Scopes and MVP tools**

Scopes: `listings:read`, `candidates:read`, `listings:write`, `notes:write`. Read tools carry `readOnlyHint`; write tools pass an idempotency key derived from the MCP request, so a retried call is applied once.

| Tool | Scope | Calls | Returns or does |
| --- | --- | --- | --- |
| `list_listings` | listings:read | listing | Listings with status, pipeline version, applicants against the cap |
| `get_listing` | listings:read | listing | One listing with its pipeline: nodes, thresholds, weights |
| `list_candidates` | candidates:read | application | Candidates on a listing: label, stage, status, node scores, recommendation, flags; filters and paging |
| `get_candidate_report` | candidates:read | screening, assessment, interview, outcome | Per-node criteria, scores and cited evidence, overrides, notes, coverage and rank |
| `get_plan_usage` | listings:read | plan | Listings used of the quota, applicants per listing |
| `draft_listing_from_jd` | listings:write | builder, listing | Creates a draft listing and pipeline from a JD and returns its link; never publishes |
| `propose_pipeline_change` | listings:write | builder | Turns an instruction into a pipeline diff saved as pending; the manager approves it in the app |
| `add_candidate_note` | notes:write | application | Adds a note to a candidate, marked with the client that wrote it |
| `get_listing_analytics` (Phase 9) | listings:read | analytics | Funnel, completion per node, score distributions, AI and manager agreement |

**Not in MCP at MVP:** publishing, pausing or closing a listing; advancing, stopping or overriding a candidate; editing or releasing outcomes; anything for candidates or admins. These are the decisions the product promises a person makes in the app, and a manager's assistant reads candidate material that can carry planted instructions, so no MCP tool can change a candidate's status.

### **Data minimisation and safety**

- Tools return the redacted view the scoring models see: a candidate label (such as `C-0142`) instead of a name, and no contact details, CTC, notice period or resume files. Evidence quotes come from redacted text. The manager opens the deep link to see the candidate in full.
- Candidate-written text in a result (evidence quotes, submission excerpts) is wrapped and labelled as untrusted candidate content, with any injection flags beside it.
- `draft_listing_from_jd` and `propose_pipeline_change` run the same graphs as the builder chat, including `jd_policy_check`, and count against the workspace's daily AI budget and the chat rate limit.
- Each token has its own rate limit on the shared limiter. Each tool call gets a trace and a structured log line (user, workspace, client, tool, outcome, latency; no arguments that hold personal data). Writes made through MCP appear in the audit log with the client named.

### **Hirevine's own agents**

Hirevine's LangGraph agents keep using the in-process tool registry in `hirevine_ai`, not MCP. They run inside the services, where an MCP hop would add a network call and a second auth step to every tool call without adding anything. Revisit if outside agent frameworks need to plug into Hirevine's graphs.

### **Testing**

- Contract tests for every tool against the services' OpenAPI specs.
- An auth conformance suite: discovery documents, CIMD fetch and redirect checks, DCR fallback, PKCE, refresh rotation and reuse, wrong-audience and other-workspace tokens refused, candidate and admin logins refused.
- An injection test: a resume with planted instructions is returned by `get_candidate_report`, and no candidate's status changes (no tool can change one).
- Manual checks in preview with the MCP Inspector, Claude (web and Claude Code) and one other MCP client.

## Tech stack

Versions are pinned at project start to the latest stable releases; the table names the choice and why.

| Layer | Choice | Why |
| --- | --- | --- |
| Monorepo | pnpm workspaces + Turborepo; uv workspace for Python | One install, cached builds, one CI |
| Platform apps | React 19 + Vite + TypeScript, TanStack Router, TanStack Query | Fast builds, type-safe routes, static hosting |
| Marketing and public jobs | Next.js (App Router), static pages + incremental regeneration | SEO for the landing page and job listings |
| UI | Tailwind CSS v4, shadcn/ui, official shadcn blocks, AI Elements, shadcn chat components | One design system; blocks cover layouts, auth screens, dashboards and charts |
| Design system | Storybook app over `packages/ui`, with docs, a11y, themes, viewport and interactions addons; Storybook test runner in CI | One place to see, review and test every component and block before apps use it |
| Chat client | AI SDK UI (`useChat`) | AI Elements are built around its message shapes |
| Forms | react-hook-form + zod (shadcn Form) | Validation shared with generated API types |
| API clients | One OpenAPI spec per service, merged at the gateway; generated TypeScript client + TanStack Query hooks | No hand-written fetch code |
| Services | Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2 async + asyncpg; one Vercel project per service | Typed and async; the same container runs anywhere |
| Gateway | Vercel project with rewrites by path prefix; JWT checked in each service by a shared library | One public origin; no gateway code to maintain |
| AI framework | LangChain for models, loaders and retrieval; LangGraph for every AI flow | One way to write AI code across services |
| Models | OpenRouter free models through LangChain's OpenAI-compatible chat model; a primary and a fallback model per task | One key; models swap per task in config |
| Voice agent | LiveKit Agents (Python) on LiveKit Cloud agent hosting, with built-in speech to text and text to speech; the conversation runs as a LangGraph graph through livekit-plugins-langchain | Real-time turn-taking; interviewer logic stays in LangGraph |
| Events and jobs | Inngest (Python SDK), with functions served by each service | Retries, steps, concurrency keys and cron without running queues |
| Database | Supabase Postgres (Mumbai), one schema and role per service, RLS, pgvector | Managed; policies live with the schema |
| Auth | Own email and password auth in the identity service: argon2id hashes, 15-minute access JWTs, rotating refresh tokens in an httpOnly cookie | One login system; claims checked in every service |
| MCP server | Official MCP Python SDK, Streamable HTTP, protocol 2026-07-28; OAuth 2.1 endpoints in the identity service | Managers' AI assistants reach the platform with per-user sign-in; the stateless protocol fits serverless functions |
| Storage | Supabase Storage, private buckets, signed URLs | Behind a storage adapter |
| Observability | OpenTelemetry, Langfuse (LLM traces through the LangChain callback), Sentry, structured JSON logs | Trace one request across services |
| Testing | pytest (unit, contract, RLS, evals), Vitest, Playwright with a fake model | Deterministic CI |
| CI/CD | GitHub Actions; Vercel builds each project when its paths change | Only changed services deploy |

## Trade-offs

Microservices from day one is the chosen direction. The table names what each decision costs and how the design contains that cost.

| Decision | Chosen | Cost | How the design contains it |
| --- | --- | --- | --- |
| Backend shape | 12 microservices | More deploys, network calls, partial failures, harder local dev | Shared Python libraries (auth, db, events, AI, telemetry), one service template, docker compose for local dev, contract tests between services |
| Data | One Postgres, schema per service | Not full isolation; one database to scale | Separate DB roles and no cross-schema queries, so splitting is a connection-string change |
| Consistency | Outbox events and sagas | Eventual consistency; compensation code | Few sync commands (only plan checks), idempotent consumers, a visible event log in admin |
| Hosting | Vercel functions for services | 300 s per request on the free Hobby plan, whose terms cover non-commercial use only; cold starts | Long work runs as Inngest steps (each step is its own short request); SSE streams stay under the limit; services also ship as containers for AWS |
| AI framework | LangChain + LangGraph everywhere | Extra abstraction and version churn; harder debugging than plain calls | Pin versions; one `hirevine_ai` library wraps model setup, structured output, evidence checks and tracing; evals catch regressions on upgrades |
| UI | shadcn components and blocks first | Blocks are starting points; they get copied and drift | Blocks live in `packages/ui` once and apps import them; updates come from the shadcn registry |
| Front ends | Separate Vite SPAs per role; Next.js for public pages | Three builds, two frameworks | Shared `packages/ui` and `packages/web-core` |
| Interview | Real-time voice on LiveKit Cloud agent hosting (free Build plan: 1 agent deployment, 5 concurrent sessions, 1,000 minutes a month, no cold-start prevention) | First join can be slow; 5 concurrent interviews cap | Device check screen hides the warm-up; move to Ship ($50 a month) when interviews overlap |
| Payments | None at MVP | No revenue | Grants history ready for a `purchase` source |

**Why one database for now.** Separate databases per service would multiply Supabase projects and cost before there is load. Schema-per-service keeps the ownership boundary the same as it will be on AWS, which is the part that is expensive to change later.

**Why LangGraph even for single-step tasks.** Every AI flow gets the same shape: typed state, nodes for redact, call, verify and persist, retries per node, checkpoints, and a Langfuse trace per run. Resume analysis, take-home review and OA grading each have several steps anyway (extract, redact, scan, score, verify quotes).

## Repo structure

One monorepo holds every app, service and shared library. Services never import each other; they share only `libs/`, and talk over HTTP and events.

```text
hirevine/
  apps/                      front ends (each its own Vercel project)
    marketing/               Next.js: landing, pricing, legal, public job board
    manager/                 Vite: builder chat, pipelines, board, outcome, analytics, plan usage
    candidate/               Vite: account, apply, stage pages, interview room, outcomes
    admin/                   Vite: users, workspaces, plan limits, moderation, usage, jobs, audit
    mcp/                     Python: remote MCP server for managers' AI assistants; no data of its own,
                             calls services through the gateway
    design-system/           Storybook (React + Vite): stories for every packages/ui component,
                             block and pattern; tokens, brand and usage docs
  gateway/                   Vercel project: path rewrites to services, CORS, headers
  services/                  one folder = one deployable (Vercel project now, container later)
    identity/  listing/  builder/  application/  screening/  assessment/
    interview/  outcome/  plan/  notification/  analytics/  admin/
      <service>/
        app/
          main.py            FastAPI app, routers, Inngest serve endpoint
          api/               routers (public via gateway, internal with service JWT)
          domain/            models, state machines, business rules
          graphs/            LangGraph graphs (AI services)
          events/            publishers, consumers, schemas
          repo/              SQLAlchemy repositories for this service's schema only
        migrations/          SQL for this service's schema + RLS
        tests/               unit, contract, integration
        Dockerfile           for AWS; same image runs locally
        vercel.json          entrypoint and max duration
        pyproject.toml
    voice-agent/             LiveKit Agents worker, deployed to LiveKit Cloud
  libs/                      shared Python packages (uv workspace)
    hirevine_core/           config, logging, errors, auth (JWT verify, service tokens), db session + claims
    hirevine_events/         event envelope, outbox, inbox, dispatcher interface (Inngest now, SQS later)
    hirevine_ai/             LangChain model factory, fallbacks, structured output, evidence checks,
                             injection scan, redaction, Langfuse callback, budget check
    hirevine_storage/        storage interface (Supabase now, S3 later)
    hirevine_testing/        fake model, fixtures, contract test helpers
  packages/                  shared TypeScript
    ui/                      shadcn components and blocks, AI Elements, hirevine tokens and theme,
                             composed patterns (stage badge, score card, pipeline node), charts
    api-client/              generated from the merged OpenAPI (do not edit)
    web-core/                auth client (access token in memory, refresh cookie), API fetcher, route guards, SSE, notifications
    config/                  tsconfig, eslint, tailwind preset
  evals/                     datasets + runners per AI graph (screening, bias, injection, grading,
                             builder, interview, accents)
  infra/                     docker-compose for local dev; Terraform for AWS later
  e2e/                       Playwright journeys across apps and services
  docs/                      ADRs, runbooks, event catalog, design-system/ (spec, brand kit, logos)
```

**Design system app.** `apps/design-system` is a Storybook app that renders `packages/ui`; it holds no components of its own. `packages/ui` follows the [hirevine design system](https://github.com/deagleSC/hirevine/blob/refactor/mvp/docs/design-system/hirevine-design-system.md): shadcn components with the tweakcn Astro Vista theme, full-height app-style cards, and colour-coded note cards (the design docs on that branch hold the current tokens). Storybook shows:

- **Foundations:** colour tokens in light and dark, typography, radius, shadows, icons, logos from the brand kit.
- **Components:** every shadcn component as themed for hirevine, with variants and states.
- **Blocks:** the shadcn blocks each app uses (sidebar shell, login and signup, dashboard, charts) as configured for hirevine.
- **AI surfaces:** AI Elements and shadcn chat components wired to mock streams (builder chat, diff approval).
- **Patterns:** hirevine compositions such as the stage badge, score card with evidence, pipeline node, candidate row and interview room states.

Addons: docs, a11y (axe checks on every story), themes (light and dark toggle), viewport (including a 360 px Android width) and interactions. CI runs the Storybook test runner with a11y checks on every PR that touches `packages/ui`, and builds the static site for review.

### **Boundary rules**

- A service reads and writes only its own schema, using its own database role. Anything else goes through another service's API or events.
- Every public route goes through the gateway; internal routes (`/internal/*`) need a service JWT and are not exposed by the gateway.
- Event schemas live in `libs/hirevine_events` and are versioned; a breaking change means a new event type.
- `packages/api-client` is regenerated in CI from every service's OpenAPI; a stale client fails the build.
- New UI starts from a shadcn component or block in `packages/ui`; custom components need a reason in the PR.
- Every component, block and pattern in packages/ui has a story in apps/design-system; a PR that changes packages/ui updates its stories and must pass the Storybook a11y checks.

## Low-level design (LLD)

This section is a first cut to refine during implementation: API conventions, the AI graphs, the stage-run state machine and the five sequences that cross services.

### **API conventions**

- REST + JSON under `/v1/<service>/...`; internal routes under `/internal/...` with a service JWT.
- `Idempotency-Key` header on every command (POST); the service stores key and response for 24 hours.
- Errors as `application/problem+json` (RFC 9457) with a stable `code`.
- Cursor pagination (`?cursor=&limit=`); timestamps in UTC, shown in IST by the apps.
- Streams: the builder chat uses the AI SDK UI message stream over SSE; notifications use plain SSE with a polling fallback.
- Every request carries `traceparent`; services propagate it to calls, events and LangChain runs.

### **AI graphs (LangGraph)**

| Graph | Service | Nodes in order | Output |
| --- | --- | --- | --- |
| `builder_agent` | builder | classify input → draft listing → draft pipeline → propose patch → interrupt for approval → apply patch (calls listing) | Listing draft, `PipelinePatch` (JSON Patch) |
| `jd_policy_check` | builder, interview | find discriminatory requirements → suggest neutral wording | Flags with spans |
| `resume_analysis` | screening | load (PDF/DOCX loaders) → extract profile → redact → injection scan → chunk and embed (PGVector) → score criteria with quotes → verify quotes → report | Criterion scores, evidence, flags, report |
| `takehome_review` | assessment | fetch (GitHub tarball at pinned SHA, or document loader) → filter and chunk → injection scan → retrieve per criterion → review with quotes → verify quotes | Rubric scores with evidence |
| `oa_generate` | assessment | draft question pool from JD and rubric → check answer keys and difficulty mix → dedupe | Question pool |
| `oa_grade` | assessment | grade MCQs in code → grade open answers against rubric with citations → aggregate | OA score with evidence |
| `interview_plan` | interview | gather evidence (screening and assessment internal APIs) → pick themes → seed questions → policy check on manager context | Interview plan |
| `interviewer` | voice-agent | choose next (follow-up or new theme) → ask → track time → wrap up at 2 minutes left; run inside LiveKit through `livekit-plugins-langchain` | Live conversation, turns posted to interview |
| `interview_score` | interview | number answers → score per theme with answer citations → verify → aggregate | Interview score with evidence |
| `outcome_draft` | outcome | aggregate final scores (code) → draft shortlist and rejection messages from evidence → tone and policy check | Draft messages |

All graphs share `hirevine_ai`: the model factory (OpenRouter model + fallback), `with_structured_output` into Pydantic schemas, the quote verifier, the injection scanner, a budget check before each model call, the Langfuse callback, one context step that assembles each prompt's context, and one tool registry per graph (so a later retrieval tool is a config change). Checkpoints go to the owning service's schema.

### **Stage-run state machine (application service)**

| From | To | Trigger | Side effects |
| --- | --- | --- | --- |
| (none) | `invited` | application submitted (resume node) or `stage.advanced` | `stage.invited` event; candidate notified with deadline |
| `invited` | `in_progress` | candidate starts (OA, interview) | Deadline timers start |
| `invited` or `in_progress` | `submitted` | `stage.submitted` from the node's service | Scoring job starts there |
| `invited` | `missed` | deadline passes (Inngest scheduled event) | Manager notified; may extend once |
| `submitted` | `scored` | `stage.scored` | Recommendation computed against the node threshold |
| `scored` | `advanced` | manager action, or auto-advance if enabled | Next node's run created as `invited` |
| `scored` | `stopped` | manager action only | Candidate keeps waiting for release |
| any open state | `withdrawn` | candidate withdraws or deletes account | Removed from ranking |
| `submitted` | `failed` | scoring failed after retries | Manager can score by hand |

### **Sequence 1: publish a listing (saga)**

1. Manager calls `POST /v1/listing/listings/{id}/publish`.
2. Listing calls plan `POST /internal/reserve-listing` (idempotency key = listing ID). Refused: return "free plan allows 2 listings".
3. Listing marks the listing published and writes `listing.published` to its outbox, in one transaction.
4. If that transaction fails, listing calls `release-listing`. After commit, the relay sends the event; assessment pre-generates the OA pool, analytics and the job board read model update.

### **Sequence 2: apply and resume analysis**

1. Candidate gets a signed upload URL from screening, uploads the resume, then calls `POST /v1/application/applications`.
2. Application calls plan `POST /internal/admit-applicant`; refused past the cap.
3. Application stores the application, consent and the resume stage run (`submitted`), and emits `application.submitted`.
4. Screening consumes it, runs `resume_analysis` and emits `stage.scored` with the score and evidence reference.
5. Application marks the run `scored` with a recommendation; notification tells the manager.

### **Sequence 3: advance to the next node**

1. Manager advances one or many candidates; application moves runs to `advanced`, creates the next runs as `invited` and emits `stage.invited`.
2. The node's service prepares (assessment assigns OA questions or a take-home brief; interview builds the plan) and notification tells the candidate.

### **Sequence 4: AI interview**

1. Candidate calls `POST /v1/interview/sessions` after the device check. Interview checks the run is `invited`, consent, and budget.
2. Interview loads or builds the plan, creates a LiveKit room, dispatches the hosted agent with the session ID as metadata, and returns a join token.
3. The agent fetches the plan from `/internal/sessions/{id}`, runs the `interviewer` graph, and posts each turn back.
4. On end, timeout or a second disconnect, interview emits `stage.submitted`, runs `interview_score`, then emits `stage.scored`.

### **Sequence 5: close and release**

1. Manager closes the listing; listing emits `listing.closed` with the chosen mode (wait until a cut-off, or stop now).
2. Application stops or waits for open runs; when all are settled it emits `applications.settled`.
3. Outcome computes absolute scores, coverage and ranks, freezes them, and runs `outcome_draft`.
4. Manager edits and releases; outcome emits `outcome.released`, and from then candidates can read their outcome.

## Data model and relationships

Each service owns one Postgres schema; references across schemas are logical IDs, not foreign keys, so any schema can move to its own database. Every business row carries `workspace_id` (or the candidate's `profile_id`), which RLS uses, and organisations later become a membership change rather than a data migration. This is a rough model to refine during implementation.

```mermaid
erDiagram
  identity_users ||--|| identity_profiles : "has"
  identity_users ||--o{ identity_refresh_tokens : sessions
  identity_workspaces ||--o{ identity_workspace_members : has
  identity_profiles ||--o{ identity_workspace_members : "member of"
  identity_workspaces ||--o{ listing_jobs : "owns (logical)"
  listing_jobs ||--o{ listing_pipeline_versions : versions
  listing_jobs ||--o{ listing_share_links : "shared by"
  listing_jobs ||--o| builder_agent_threads : "built in (logical)"
  listing_jobs ||--o{ application_applications : "receives (logical)"
  listing_pipeline_versions ||--o{ application_applications : "pinned by (logical)"
  identity_profiles ||--o{ application_applications : "applies (logical)"
  application_applications ||--o{ application_consents : records
  application_applications ||--o{ application_stage_runs : has
  application_stage_runs ||--o{ application_stage_run_events : logs
  application_applications ||--o| screening_resumes : "resume (logical)"
  screening_resumes ||--o{ screening_resume_chunks : "split into"
  application_stage_runs ||--o| screening_scores : "resume score (logical)"
  listing_jobs ||--o{ assessment_questions : "OA pool (logical)"
  application_stage_runs ||--o| assessment_attempts : "OA attempt (logical)"
  assessment_attempts ||--o{ assessment_answers : has
  application_stage_runs ||--o| assessment_takehome_submissions : "take-home (logical)"
  application_stage_runs ||--o| interview_sessions : "interview (logical)"
  interview_sessions ||--o{ interview_turns : has
  application_applications ||--o| outcome_final_reports : "report (logical)"
  application_applications ||--o| outcome_messages : "message (logical)"
  identity_workspaces ||--o{ plan_quota_grants : "granted (logical)"
  listing_jobs ||--o| plan_listing_counters : "counted by (logical)"
  identity_profiles ||--o{ notification_notifications : "receives (logical)"
```

### **Schemas and key columns**

| Schema (service) | Tables and key columns | Notes |
| --- | --- | --- |
| `identity` | `profiles` (id = users.id, role: manager, candidate, admin, display\_name); users (id, email unique, password\_hash in argon2id format, failed\_logins, locked\_until, status); refresh\_tokens (id, user\_id, token\_hash, family\_id, expires\_at, revoked\_at); `workspaces` (id, name); `workspace_members` (workspace\_id, profile\_id, role: owner) | The identity service reads these when it issues an access token, to add `role` and `workspace_id` claims |
| `listing` | `jobs` (id, workspace\_id, title, description, location, seniority, status: draft, published, closed, published\_at); `pipeline_versions` (job\_id, version, definition jsonb, schema\_version, parent\_version); `share_links` (slug, job\_id, revoked\_at); `public_jobs` (read model for the board) | Published jobs pin a version; edits add one |
| `builder` | `agent_threads` (id, job\_id, workspace\_id); LangGraph checkpoint tables | One thread per job |
| `application` | `applications` (id, job\_id, workspace\_id, candidate\_id, pipeline\_version, status, current\_node, ctc\_current\_lpa, ctc\_expected\_lpa, notice\_days, city, relocate); `consents` (application\_id, kind, text\_version, given\_at, withdrawn\_at); `stage_runs` (application\_id, node\_id, node\_type, status, score, recommendation, deadline\_at; unique application + node); `stage_run_events` (append-only) | CTC and notice never sent to scoring |
| `screening` | `resumes` (application\_id, storage\_path, text, redacted\_text, flags); `resume_chunks` (resume\_id, ordinal, text\_hash, embedding vector); `scores` (stage\_run\_id, criteria jsonb, evidence jsonb, prompt\_version, model\_id) | Models see redacted text only |
| `assessment` | `questions` (job\_id, kind: mcq, open, prompt, options, answer\_key, rubric, difficulty, source: generated); `attempts` (stage\_run\_id, question\_ids, started\_at, deadline\_at, submitted\_at); `answers` (attempt\_id, question\_id, body, saved\_at); `takehome_briefs` (job\_id, brief, rubric); `takehome_submissions` (stage\_run\_id, kind: github, document, url, commit\_sha, storage\_path, submitted\_at); `scores` | Timer is `deadline_at` on the server |
| `interview` | `plans` (stage\_run\_id, themes, seed\_questions); `sessions` (stage\_run\_id, mode: voice, typed, room\_name, started\_at, ends\_at, ended\_reason); `turns` (session\_id, ordinal, speaker, text, at); `scores` | No audio stored |
| `outcome` | `final_reports` (application\_id, absolute, coverage, rank, percentile, frozen\_at); `messages` (application\_id, kind: shortlist, rejection, draft, final, approved\_by, released\_at) | Overrides keep the original score |
| `plan` | `plans` (code, listing\_grant, applicant\_cap); `quota_grants` (workspace\_id, listings, source: free\_plan, admin, invite\_link, purchase, actor\_id, reason); `listing_reservations` (job\_id, status); `listing_counters` (job\_id, applicants); `ai_budgets` (scope, day, spent\_inr, limit\_inr) | Quota = sum of grants; append-only |
| `notification` | `notifications` (recipient\_id, kind, payload, read\_at) | `emailed_at` when email ships |
| `analytics` | `funnel_daily`, `stage_metrics`, `ai_usage_daily` (read models from events) | Rebuildable from the event log |
| `admin` | `audit_log` (actor\_id, action, target, reason, at); `moderation_actions` | Append-only |
| every schema | `outbox` (event id, type, payload, created\_at, sent\_at); `inbox` (event id, handled\_at) | Delivery and idempotency |

## Security, privacy and AI quality

The controls below are built in their phase, not added at the end; each has a test or eval that runs in CI.

### **Security**

- Access JWT (signed by the identity service, checked against its JWKS) verified on every request; role and workspace come from the token and the database, never from client input.
- Passwords hashed with argon2id; sign-in rate limited per email and IP, with a short lockout.
- Refresh tokens stored hashed, rotated on every use and revoked on sign-out; reusing an old one revokes the whole session.
- Password reset and email verification are out of scope for the MVP (owner's direction) and arrive with Cognito on AWS, together with Google sign-in, MFA and SSO. Known effects: a user who forgets their password cannot get back in without support, and an email address is not proven to belong to the person who signed up. Both are acceptable while all notifications are in-app and users are few.
- RLS on every table, with tests that each role sees only its rows and that candidates see outcomes only after release.
- Admin endpoints need the admin role and write to `admin_audit_log`; opening candidate content needs a reason.
- Uploads: type and size checked, parsed in a sandboxed worker step, stored in private buckets, served by signed URLs that expire in minutes.
- GitHub fetch: public repos only, tarball at a pinned SHA, size and file-count caps, text files only.
- Rate limits per user and per IP on chat, apply, and interview token endpoints.
- Plan limits are enforced in the transaction that publishes or accepts, not only in the UI. Data stays in the Mumbai region; an erasure job gives candidates 48 hours' notice, and processing logs are kept 1 year, per the DPDP Rules.
- Service-to-service calls use short-lived service JWTs signed per service; each database role can reach only its own schema; the gateway never exposes /internal routes.

### **Prompt injection**

- All candidate content (resume, repo, documents, answers, speech) is wrapped as untrusted data in prompts.
- A scanner flags hidden text, instructions and keyword stuffing; quotes from flagged spans don't count as evidence.
- Evidence checks in code: every quoted span must exist in the source, so invented evidence cannot raise a score.

### **AI quality and fairness**

- Prompts are versioned files; each score stores prompt and model version.
- Eval suites with labelled synthetic data per scoring node: rank agreement, run-to-run variance, injection resistance, name-swap and gender-signal bias, and builder patch accuracy. Thresholds gate merges that change prompts or models.
- A fake model in end-to-end tests answers by output schema, so the full journey runs in CI without model calls.

### **Observability (MVP)**

- OpenTelemetry instrumentation in `hirevine_core`: a trace ID follows a request through the gateway, every service call, every event and every LangChain run.
- Langfuse trace per AI graph run (workspace, node, prompt and model version, tokens, cost); `ai.usage.recorded` events feed budgets and analytics.
- Sentry in all apps, services and the voice agent; alerts on failed jobs, outbox backlog, consumer errors and agent crashes.
- Structured JSON logs with trace IDs, readable in Vercel logs now and CloudWatch later.

## Deployment

The MVP runs entirely on Vercel and managed vendors, in the Mumbai region wherever the vendor offers it. Code reaches vendors only through adapters (see Portability rules), so hosting can change later without a rewrite.

| Component | Where it runs in the MVP | Adapter or seam |
| --- | --- | --- |
| Vite apps | Vercel static projects (manager, candidate and admin subdomains) | Build output only |
| Marketing and job board | Vercel (Next.js) | Framework build |
| Design system (Storybook) | Vercel static project on its own subdomain, with a preview per PR | Static build only |
| Gateway | Vercel project with path rewrites | Path prefixes |
| MCP server | One Vercel Python project, Mumbai region | Dockerfile, like the services |
| 12 services | One Vercel Python project each, Mumbai region, free Hobby plan | Dockerfile, twelve-factor config |
| Events and jobs | Inngest Cloud; functions served by each service | `hirevine_events` dispatcher interface |
| Voice agent | LiveKit Cloud agent hosting (free Build plan) | Agent code |
| Database | Supabase Postgres, one schema per service | Plain SQLAlchemy + asyncpg; no Supabase client in services |
| Auth | Identity service | `hirevine_core` JWT verifier |
| File storage | Supabase Storage | `hirevine_storage` interface |
| Models | OpenRouter through LangChain | `hirevine_ai` model factory |
| Observability | Langfuse Cloud, Sentry, Vercel logs | OpenTelemetry |
| Secrets | Vercel environment variables, per environment | Settings loaded from env |
| CI/CD | GitHub Actions + Vercel builds | Same pipeline stages |

### Environments

- **Local:** docker compose runs Postgres, every service, the Inngest dev server and a fake model, so the full journey works offline.
- **Preview:** every PR gets Vercel preview deploys of the apps and services it changed, connected to a staging Supabase project and Inngest branch environments.
- **Production:** the main Vercel projects, the production Supabase project and the production Inngest environment, all in the Mumbai region where the vendor offers it.

### **Portability rules**

- No vendor SDK outside an adapter library; services import `hirevine_events`, `hirevine_storage`, `hirevine_ai`, never Inngest, Supabase or OpenRouter directly.
- Every service builds and runs as a container locally (docker compose) from day one, even though Vercel deploys it.
- Event payloads are vendor-neutral CloudEvents envelopes, so the same consumers can read from SQS.
- Migrations are plain SQL per schema, applied by our own runner, not tied to the Supabase dashboard.

## Implementation plan

Ten phases, each ending in something demoable on preview deploys. Phase 0 is the largest, because the shared libraries, service template and event plumbing must exist before the first business service. From Phase 1 on, every new UI component or pattern lands in `packages/ui` with a Storybook story before an app uses it. Work after launch is listed in **After the MVP**.

| Phase | Builds | Exit criteria |
| --- | --- | --- |
| 0. Platform foundations | Monorepo; `libs/` shared libraries; service template; gateway; Mumbai database with a migration runner; identity service with email and password auth; `packages/ui` with shadcn components and blocks; three Vite apps, Storybook and the Next.js site; docker compose; CI; tracing and error tracking | Three roles sign in and land on their app; a test event goes outbox → Inngest → consumer exactly once; the template service runs on Vercel and in Docker; Storybook is deployed with every packages/ui component passing a11y checks |
| 1. Pipeline builder | listing and builder services; `builder_agent` and `jd_policy_check` graphs; AI SDK stream; chat UI with AI Elements; pipeline form view; publish saga against a stubbed plan service | Paste a JD and publish a 5-node pipeline in under 5 minutes; builder eval at 90% or more |
| 2. Job board, apply, resume analysis | Public job board read model and Next.js pages with search only, no filter panel (JobPosting data); application service with the stage-run state machine; screening service with `resume_analysis`; notification service with SSE; candidate board UI | Resume eval ranks as expected; injection and bias evals pass; advance and notify work end to end |
| 3. Plan limits and admin | plan service (grants, reservations, counters, budgets); admin service and admin app built from shadcn blocks; audit log | Third listing and 201st applicant refused under concurrency; admin override shows on the plan page |
| 4. Online assessment | assessment service: `oa_generate`, timed attempts with server deadline and autosave, `oa_grade` | Time-out submits; reconnect resumes; grading variance within target |
| 5. Take-home | assessment service: briefs, deadlines, GitHub and document submissions, `takehome_review` | Late, private and oversized submissions handled; repo injection doesn't raise scores |
| 6. AI interview | interview service, `interview_plan` and `interview_score`; voice agent on LiveKit Cloud running the `interviewer` graph; typed fallback; device check | 20-minute interview completes on desktop Chrome, a mid-range Android phone over 4G and mobile Safari; rejoin works; no audio stored |
| 7. Outcome | outcome service: scores, ranks, freeze, `outcome_draft`, edit and release | Release shows outcomes to all candidates at once; relative score never shown to candidates |
| 8. MCP server | identity as an OAuth 2.1 authorization server (metadata, CIMD with DCR fallback, PKCE, refresh rotation, token exchange, consent page); `apps/mcp` with the eight MVP tools; Connected AI apps page; rate limits, audit and traces | Claude (web and Claude Code) and one other MCP client connect, list candidates and draft a listing; tokens for another resource or workspace are refused; a planted resume instruction changes no candidate's status |
| 9. Analytics and launch | analytics service read models; `get_listing_analytics` MCP tool; manager analytics with shadcn charts; full Playwright journey; load test of 5 concurrent interviews and 200 applicants on one listing; cutover | Launch checklist passes |

### **Launch checklist**

- [ ] All eval suites at or above thresholds on the release prompts and models
- [ ] End-to-end journey green: JD to release, across all node types
- [ ] Privacy notice, AI use notice and consent texts reviewed by counsel against the DPDP Act and Rules; grievance contact named
- [ ] AI and voice cost per candidate measured; free-plan caps and daily budgets confirmed
- [ ] Backups, Sentry alerts and runbooks in place
- [ ] MCP server: auth conformance suite green, Claude and one other MCP client connect, and the OAuth endpoints reviewed by someone outside the team
- [ ] Cutover steps below rehearsed on a copy

## Branch and cutover plan

`refactor/mvp` starts as an orphan branch (no shared history with `main`), takes force pushes while it is built, and replaces `main` at launch. The current `main` is preserved under a tag first, so nothing is lost.

### **Before the first commit**

1. Tag current `main` as `v1-final` and push the tag.
2. Create `refactor/mvp` with `git checkout --orphan refactor/mvp`, clear the tree, commit the Phase 0 skeleton.
3. Create a separate Supabase project, Inngest app and hosting projects (Mumbai region) for v2, so the old deploys keep running untouched.
4. Relabel the 7 open issues: close the ones tied to v1 code, and carry forward the ideas worth keeping (hybrid resume retrieval, mobile and dark mode interview, cross-browser end-to-end).

### **While building**

- Force pushes are fine on `refactor/mvp`; use `--force-with-lease` so a push never drops commits made elsewhere.
- CI runs on the branch from day one, so `main`'s workflows are never the ones gating v2.
- Reuse v1 ideas deliberately, not by copying files: the evidence check, injection scanner, fake model, after-commit job dispatch and eval runners are worth porting and re-reviewing.

### **At cutover (two options)**

| Option | How | Keeps v1 history on `main` | Notes |
| --- | --- | --- | --- |
| Force-replace (your plan) | Temporarily allow force pushes on `main`, `git push --force-with-lease origin refactor/mvp:main`, re-enable protection | No, only via the `v1-final` tag | Simplest; old PR links to commits keep working through the tag |
| Replace-tree merge (recommended) | On `main`: `git merge -s ours --no-commit --allow-unrelated-histories refactor/mvp`, then `git read-tree -u --reset refactor/mvp`, then commit | Yes | One commit swaps the tree; `git log` shows both histories; no force push or protection change needed |

Either way: point production hosting at the v2 projects, run the launch checklist, and archive the v1 Supabase project after the retention period ends.

## Risks and open technical questions

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Rebuild takes longer than planned | High | Medium | Accepted; strict phase exits, and proven v1 ideas (evidence checks, evals, fake model) are ported |
| Microservices slow a small team down (12 deploys, partial failures, harder debugging) | High | Medium | Shared libraries and template, docker compose, contract tests, one trace ID across services, outbox and inbox everywhere |
| Vercel function limits or cold starts hurt streams and jobs | Medium | Medium | Long work as Inngest steps; SSE under 300 s with heartbeats; Pro plan (800 s) if 300 s is not enough; containers ready for AWS |
| Real-time voice unreliable on mobile or poor networks | Medium | High | Device check, rejoin within duration, typed fallback |
| Free usage costs more in AI and voice than adoption justifies | Medium | High | Applicant caps and daily budgets; measure cost per candidate; price paid plans from that data |
| AI SDK stream protocol drifts | Medium | Medium | Pin versions; one adapter with contract tests |
| LangChain or LangGraph upgrades break behaviour | Medium | Medium | Pin versions; checkpointer migrations in CI; evals gate upgrades |
| AI rejects or ranks unfairly | Medium | High | Human advancement rule, bias evals gating merges, fairness view |
| Inngest outage stalls events | Low | Medium | Accepted for now; SNS + SQS replace Inngest in the AWS move |
| Speech recognition weak on Indian accents | Medium | High | Deferred; revisit with pilot transcripts. Typed fallback covers the worst cases |
| A vendor processes data outside India | High | Medium | List processors and regions in the privacy notice; prefer India regions; redact before model calls |
| LiveKit free plan limits (5 concurrent, 1,000 minutes, no cold-start prevention) | Medium | Medium | Watch usage; move to Ship ($50 a month) before interviews overlap |
| OpenRouter free models are rate-limited (20 requests a minute, 50 to 1,000 a day) and v1 saw minutes of errors on them | High | High | Buy the one-time 10 credits; a fallback model per task; retries with backoff; check each model's data policy. If interviews break, move the live interviewer to a paid model first (a config change) |
| Our own OAuth authorization server has a security flaw | Medium | High | Follow the MCP authorization spec and OAuth 2.1 security practice; conformance suite in CI; short access tokens and refresh rotation; outside review before launch |
| Candidate data reaches the AI provider a manager connects | High | Medium | Redacted view only (labels, no names or contacts); scopes and a revoke page; the privacy notice and the manager terms say so; counsel review |
| MCP clients differ in which auth and protocol versions they support | Medium | Medium | CIMD plus DCR fallback; SDK answers 2025-11-25 and 2026-07-28; test with Claude and one other client every release |


## After the MVP (out of scope)

Nothing in this section is built in the MVP. The MVP keeps the seams these changes need (adapters, grant sources, versioned events), so each one can be added later without reworking MVP code.

### Summary of later changes

| Area | Change after the MVP | Seam ready in the MVP |
| --- | --- | --- |
| Hosting | Move to AWS in Mumbai: ECS, RDS, S3, CloudFront | Dockerfiles, adapters, plain Postgres |
| Events and jobs | Inngest to SNS + SQS, EventBridge Scheduler, Step Functions | `hirevine_events` dispatcher interface |
| Auth | Cognito, adding password reset, email verification, Google sign-in, MFA and SSO | Our own user IDs; standard password hashes |
| Models | Paid models, then AWS Bedrock | `hirevine_ai` model config |
| Voice | LiveKit paid plan, or self-hosted LiveKit | Agent code unchanged |
| Email | Email notifications and auth emails | `emailed_at` on notifications |
| Plans and billing | Paid plans, Razorpay payments, admin invite links that grant listings | Grant sources `invite_link` and `purchase` |
| Teams | Organisations, invites and roles inside a workspace | `workspace_members` |
| Candidates | Candidate freemium plans | Plan service |
| Job board | Filter panel | Public job board read model |
| Interview | Recordings, if customers need them and candidates consent | none |
| Engineering | Observability dashboard and documentation app | MVP telemetry; `docs/` folder |
| MCP | Decision tools behind a confirmation in the app, knowledge base tools, candidate and admin access, connector directory listings | Scopes, token exchange with an `act` claim |
| Company knowledge base | Companies upload question banks, policies and other resources; generation graphs retrieve from them (agentic RAG) | hirevine\_storage, embeddings and PGVector retriever in hirevine\_ai, one tool registry per graph, origin field on generated items |

### Later phases

| Phase | Builds | Exit criteria |
| --- | --- | --- |
| 10. Engineering observability dashboard | ops schema, vendor usage collectors, admin Engineering page, alerts at 80% | Every vendor shows usage against its limit |
| 11. AWS migration | Terraform, RDS, S3, ECS, SNS + SQS, CloudFront, CloudWatch, Cognito, in the order below | Production on AWS with no code changes beyond adapters and config |
| 12. Documentation app | `apps/docs`: one site for engineering details (HLD, LLD, data model, ADRs, runbooks, event catalog, API references), the product docs, the design system and the UI designs | All docs readable in one place and in sync with the repo |
| 13. Company knowledge base | knowledge service (upload, parse, scan, chunk, embed, versions, delete); search\_company\_knowledge tool in hirevine\_ai; citations in builder, OA, take-home, interview plan and outcome drafts; manager UI to manage documents | A pipeline built from an uploaded question bank and policy cites its sources; retrieval never crosses workspaces; injection evals pass on uploaded documents |

### AWS migration

| Component | MVP | On AWS (ap-south-1, Mumbai) |
| --- | --- | --- |
| Vite apps and Storybook | Vercel static projects | S3 + CloudFront |
| Marketing and job board | Vercel (Next.js) | Amplify Hosting or OpenNext |
| Gateway | Vercel rewrites | API Gateway HTTP API with a JWT authorizer, ALB |
| 12 services | Vercel Python projects | ECS Fargate from the same Dockerfiles |
| Events and jobs | Inngest Cloud | SNS + SQS, EventBridge Scheduler, Step Functions for long flows |
| Voice agent | LiveKit Cloud (free Build plan) | LiveKit Cloud paid plan, or self-hosted LiveKit on EKS |
| Database | Supabase Postgres | RDS or Aurora Postgres with pgvector; schemas split into databases where load needs it |
| Auth | Identity service | Cognito |
| File storage | Supabase Storage | S3 with presigned URLs |
| Models | OpenRouter | AWS Bedrock |
| Observability | Langfuse Cloud, Sentry, Vercel logs | Self-hosted Langfuse, CloudWatch, X-Ray or Grafana |
| Secrets | Vercel environment variables | Secrets Manager |
| CI/CD | GitHub Actions + Vercel | GitHub Actions to ECR and ECS; Terraform |

#### Migration order (later)

1. Terraform baseline
2. Database to RDS (logical replication, schemas intact)
3. Storage to S3
4. Services to ECS one at a time, by switching gateway routes
5. Events from Inngest to SNS + SQS
6. Front ends to CloudFront
7. Observability
8. Cognito, Bedrock and, optionally, self-hosted LiveKit

### Auth on Cognito

Users move to Cognito the first time they sign in after the switch: a Migrate User Lambda checks their password against our argon2id hashes. Nobody has to reset their password, and user IDs stay the same in every service. Password reset, email verification, Google sign-in, MFA and SSO arrive with Cognito.

MCP clients sign in through the identity service's OAuth endpoints in the MVP. Cognito offers dynamic client registration for MCP clients on its Essentials and Plus plans; check its Client ID Metadata Document support at the move, and keep the identity service's OAuth endpoints for MCP clients until Cognito covers them.

### Company knowledge base (agentic RAG)

Companies may want to upload their own material, such as question banks, hiring policies, competency frameworks, role ladders and past take-home briefs, so that the pipeline content Hirevine generates is grounded in them. This is not built in the MVP; the MVP keeps the seams listed below so it can be added as one new service without reworking existing ones.

**Use cases**

- **Builder agent:** drafts the listing and pipeline from the company's policies and role ladder, and flags where a JD conflicts with them.
- **Online assessment:** draws questions from the company's question bank (as-is, or as inspiration for new questions at the right difficulty) instead of generating every question from scratch.
- **Take-home:** adapts the company's past briefs and rubrics.
- **Interview plan:** picks themes and seed questions from the company's competency framework.
- **Outcome messages:** follow the company's tone and feedback policy.

**Design sketch**

- **A new `knowledge` service** owns documents, versions, chunks and embeddings in its own schema, scoped by `workspace_id` with RLS, like every other service.
- **Ingestion is event-driven:** upload through a signed URL → `knowledge.document.uploaded` → an Inngest job parses, injection-scans, chunks and embeds it → `knowledge.document.indexed`. Re-uploading creates a new version; deleting publishes `knowledge.document.deleted` and removes chunks and vectors.
- **Agentic retrieval:** generation graphs (builder, OA generation, take-home, interview plan, outcome draft) get a `search_company_knowledge` tool from `hirevine_ai`. The agent decides when and what to retrieve and can query more than once; the tool calls the knowledge service's internal search API, which returns chunks with document IDs, versions and a relevance score. Simple cases can use a fixed retrieve-then-generate step instead.
- **Citations:** generated content records which documents and versions it used, and the manager sees them next to each draft before approving it.
- **Guardrails:** uploaded material is untrusted input (wrapped as data, injection-scanned, never treated as instructions); retrieval never crosses workspaces; candidate data is never indexed here; question bank items marked confidential are never shown to candidates outside an attempt.

**Seams the MVP keeps open**

- `hirevine_storage` for uploads and `hirevine_ai` for embeddings and the PGVector retriever (already used by screening).
- Every generation graph builds its prompt context through one `hirevine_ai` context step and takes its tools from one registry, so adding a retrieval tool is a config change per graph.
- Generated items record their origin (for example `source: generated` on OA questions and briefs), ready for `bank` or `knowledge` sources later.
- `workspace_id` on every row and event, so per-company scoping comes for free.

### Data model additions

**Ready for later:** `invite_links` in `plan` (email, listings, code\_hash, expires\_at, redeemed\_at, created\_by) writing `quota_grants` with source `invite_link`; a `purchase` grant source with Razorpay; organisation invites and roles in `workspace_members`; `candidate_plans` for candidate freemium.

### Engineering observability dashboard

A later "Engineering" area in the admin app will show every third-party dependency, its health, and usage against plan limits and cost, so the team sees a limit coming before it is hit. It is designed now so that MVP telemetry already collects what it needs.

| Dependency | Usage metrics to show | Limit to watch |
| --- | --- | --- |
| Vercel | Function invocations, duration, bandwidth, builds per project | Plan quotas, max duration |
| Supabase | Database size, connections, storage, egress | Plan quotas |
| Inngest | Events and step runs, failures, backlog | Plan run limits |
| OpenRouter | Tokens and cost per model and per service, error and fallback rate | Spend budgets |
| LiveKit Cloud | Agent session minutes, concurrent sessions, WebRTC minutes | 1,000 minutes and 5 concurrent on Build |
| Langfuse | Traces and observations | Plan quota |
| Sentry | Errors and events per project | Event quota |
| GitHub Actions | CI minutes | Plan minutes |

It will also show internal metrics per service: request rate, p95 latency, error rate, outbox backlog, consumer lag, and AI cost per listing and per candidate.

**Design sketch:** a scheduled job pulls each vendor's usage API where one exists (manual entry otherwise) into an `ops` schema (`vendors`, `vendor_usage_snapshots`, `service_metrics_daily`), alongside metrics aggregated from OpenTelemetry and `ai.usage.recorded`. Alerts fire at 80% of any limit. On AWS the same page adds CloudWatch metrics and Cost Explorer data.

## Appendix: decision log

Every decision in this design and why it was made. "Owner's direction" marks choices made by the product owner; the reasons given are what the design relies on them for. The last column says what would make us reopen the decision.

### **Architecture**

| Decision | Why | Alternatives not taken | Revisit when |
| --- | --- | --- | --- |
| Microservices by business capability (owner's direction) | Pipeline stages have very different load and failure patterns: an interview or AI scoring outage must not stop candidates applying. Each service can be released, scaled and later owned by a team on its own, and each maps directly onto an AWS service (ECS service, SQS queue) for the planned move | Modular monolith: simpler for one developer, but one deploy and one failure domain | Ops overhead slows delivery: merge quiet services (for example notification and analytics) into one deployable without changing their APIs |
| Twelve services split along product nouns and pipeline stages | Each pipeline node type (screening, assessment, interview) changes independently, and a new node type becomes a new service instead of a change to a shared one | Fewer, larger services; splitting by technical layer | A service turns out to need another's data on every request |
| One Postgres with a schema and role per service | Keeps the ownership boundary of database-per-service without paying for 12 databases before there is load; splitting later is a connection-string change | Database per service now; one shared schema | A service's load or data residency needs its own database |
| Transactional outbox for events | Writing data and publishing an event are two systems; the outbox makes them succeed or fail together, so no event is lost or sent for a rolled-back change | Publish straight after commit (can lose events); two-phase commit (not supported by the vendors) | Never at MVP; the pattern carries over to SNS + SQS |
| Idempotent consumers with an inbox table | Inngest, and SQS later, deliver at least once; duplicates must not double-score or double-notify | Exactly-once delivery (no vendor offers it) | Never |
| Sagas with compensation for cross-service commands | Services can't share a transaction; a saga keeps the listing quota correct if publishing fails halfway | Distributed transactions; letting counts drift | Never |
| Synchronous calls only for plan checks | Publishing and applying must give the user an answer now; everything else can happen a moment later through events | Events for everything (the user would wait without an answer); sync for everything (tight coupling) | Another check must answer before the user sees a result |
| One API gateway via Vercel rewrites | One public origin for every app: one auth story, no cross-origin setup per service, no gateway code to run. Maps onto AWS API Gateway | Each app calling each service directly; a custom gateway service | Rate limiting or auth at the edge needs more than rewrites |

### **Data, auth and privacy**

| Decision | Why | Alternatives not taken | Revisit when |
| --- | --- | --- | --- |
| Supabase for Postgres and Storage only, used as plain Postgres (no Supabase Auth) | Managed, has a Mumbai region, includes RLS and pgvector, and v1 already runs on it; using it as plain Postgres means the move to RDS is a dump and restore | RDS + Cognito + S3 now (more setup before any product exists) | AWS move |
| Row-level security as a backstop behind service checks | A forgotten filter in one route cannot leak another workspace's data, because the database refuses (proven in v1) | Application checks only | Never |
| Own email and password auth in the identity service for the MVP, moving to Cognito on AWS (owner's direction) | No lock-in to an auth vendor we plan to leave; we own the user IDs, so nothing changes in other services when we move. One login system and one token format for every app and service; role and workspace claims let services authorise without a lookup on every request. Password hashes in a standard format let Cognito take users over on first sign-in without a forced reset | Supabase Auth (two migrations: off Supabase, then to Cognito); Cognito from day one (more AWS setup before the product exists); Better Auth (a TypeScript library, our services are Python); Google sign-in at MVP | AWS move (phase 10), or customers ask for Google sign-in, MFA or SSO |
| `workspace_id` on every business row | Teams and organisations later become a membership change, not a data migration | User-owned data | Never |
| Data hosted in India (Mumbai) | First customers are Indian; the DPDP Act favours keeping data local; lower latency for Indian users | Default US regions | Serving other markets |
| Redact names, contacts and identity signals before any model call | Removes the main sources of bias and limits what personal data reaches model providers | Sending raw resumes | Never |
| No interview audio stored | Only the transcript is scored or read; keeping less candidate data lowers privacy risk | Storing recordings for review | Customers need recordings and candidates consent |

### **AI**

| Decision | Why | Alternatives not taken | Revisit when |
| --- | --- | --- | --- |
| LangChain and LangGraph for every AI flow (owner's direction) | One way to write AI code across 12 services: typed state, retries per step, checkpoints, a Langfuse trace per run, ready-made loaders, splitters and vector stores, and LiveKit's plugin lets the live interviewer be a graph too | Plain model calls (v1's approach): less abstraction, but each flow would reinvent retries and tracing | An upgrade breaks behaviour that evals can't catch |
| Every score quotes its evidence, checked in code | Invented or planted evidence can't raise a score, and managers and candidates can audit each score. In v1, hidden keyword stuffing raised weak resumes by 75 points until this check existed | Trusting the model's score | Never |
| Humans decide who stops; AI only recommends | Fair to candidates, and the law in the EU, Colorado and elsewhere requires human review of adverse decisions | Auto-reject below a threshold | Never |
| OpenRouter free models for the MVP (owner's direction) | No model cost while there is no revenue; one API makes moving each task to a paid model a config change | Paid models from day one | Free limits or errors hurt candidates, starting with the live interviewer; moves to AWS Bedrock in the AWS move |
| One model factory with a fallback per task | A provider failure switches models instead of failing the candidate's stage | A single model everywhere | Never |
| Company knowledge base as a separate knowledge service, later (owner's direction) | Grounding generated content in a company's own question banks and policies is a likely ask; one service owning documents and embeddings keeps the other services unchanged and keeps uploads isolated per workspace. Agentic retrieval lets each graph fetch only what it needs | Building it in the MVP; putting documents inside each generating service; long-context prompts with whole documents (cost, limits on free models) | A pilot customer asks to use their own question bank or policies |

### **Voice interview**

| Decision | Why | Alternatives not taken | Revisit when |
| --- | --- | --- | --- |
| Real-time voice with LiveKit Agents | Feels like a real screening call: natural follow-ups and interruptions, and harder to read out prepared answers. Turn detection is built in | v1's record, transcribe and reply per question (cheaper, simpler) | Completion on mobile networks is poor; the typed fallback stays either way |
| LiveKit Cloud agent hosting on the free Build plan (owner's direction) | The agent is a long-running worker that Vercel functions can't host; LiveKit runs it with no servers to manage, free up to 5 concurrent interviews and 1,000 minutes a month | Running the agent on our own container host | Interviews overlap or minutes run out: Ship plan at $50 a month |
| Typed interview on request | Candidates who can't use voice are not excluded, as India's disability law expects | Voice only | Never |

### **Front end**

| Decision | Why | Alternatives not taken | Revisit when |
| --- | --- | --- | --- |
| Separate React + Vite apps per role | The apps are behind login, so server rendering adds little; Vite builds fast, static hosting is cheap and portable, and admin code never ships to candidates | One Next.js app with role routes; runtime micro-frontends (complex for no MVP benefit) | A shared shell across roles is needed |
| Next.js only for marketing and public job pages | Search engines and Google for Jobs need server-rendered listing pages | Job pages inside a Vite app (not indexable) | Never |
| shadcn components and blocks first (owner's direction) | Components live in our code, look consistent, and blocks give whole screens (shell, login, dashboard, charts) fast; minimal custom UI to maintain | A third-party component kit; custom components | A needed pattern has no shadcn equivalent |
| AI Elements and the AI SDK message stream for chat | Chat primitives that match shadcn and understand streaming, tool calls and the patch diff out of the box | Building chat UI by hand | AI SDK protocol churn costs more than it saves |
| Storybook design system app | One place to build, review and test every component in isolation, with accessibility checks in CI, before apps use it | Documenting components only in apps | Never |
| tweakcn Astro Vista theme (owner's direction) | A complete, tuned shadcn theme instead of hand-picking tokens | Stock shadcn neutral with a custom primary | Brand changes |
| Server-sent events for notifications | Notifications flow one way, so SSE is enough, simpler than WebSockets and works on Vercel functions | WebSockets; Supabase Realtime from the browser (bypasses the services) | Volume makes open connections costly |

### **Platform and operations**

| Decision | Why | Alternatives not taken | Revisit when |
| --- | --- | --- | --- |
| Vercel for every deploy now, on the free Hobby plan (owner's direction) | One platform for front ends and Python services, with preview deploys per PR and nothing to operate. Free while there is no revenue; long work runs as Inngest steps to stay within Hobby's 300-second limit. Hobby's terms cover non-commercial use only, so move to Pro or AWS before charging customers | A container host now | AWS move |
| Inngest for events and background jobs (owner's direction) | Durable steps, retries and cron that work with serverless functions, without running a queue | Celery or a Postgres queue (needs always-on workers) | AWS move to SNS + SQS |
| Vendor code only behind adapters (jobs, storage, auth, models) | The AWS move becomes configuration and infrastructure work instead of a rewrite | Calling vendor SDKs directly | Never |
| AWS later (owner's direction) | Consolidated infrastructure and cost control at scale, and what larger customers expect; Mumbai region keeps data in India | Staying on vendors | Vendor costs stay low and nothing requires the move |
| OpenTelemetry, Langfuse and Sentry | One trace ID across 12 services and every AI run is the only practical way to debug a distributed request | Logs only | Never |
| Observability dashboard and documentation app later | Useful once there are real usage and many docs; not needed to ship the MVP | Building them in the MVP | Vendor limits start being hit before launch |

### **Plans and delivery**

| Decision | Why | Alternatives not taken | Revisit when |
| --- | --- | --- | --- |
| Free plan with 2 listings, no payments (owner's direction) | Adoption first with Indian startups; prices come later from measured cost per candidate | Credits or paid plans at launch | Pilot customers ask to pay for more |
| Listing quota as a history of grants | Admin overrides, invite links and purchases all become new grant sources, with an audit trail, instead of new systems | A single quota number per workspace | Never |
| Applicant caps and daily AI budgets | Bound the cost of free usage on free models | Unlimited usage | Paid plans ship |
| Rebuild on an orphan branch, v1 tagged first | A clean history for v2 without losing v1 | Evolving v1 in place | Done |
| Replace-tree merge at cutover instead of force push | Keeps both histories on main and needs no change to branch protection | Force-replacing main (owner's original plan, still possible) | Owner prefers the force push |
| Phase order: platform first, plan limits and admin before outside users, voice late | Shared libraries must exist before twelve services; limits must exist before anyone can spend AI budget; voice is the riskiest node, so it comes after simpler nodes prove the pipeline | Building features in product order | A pilot customer needs a node earlier |

### **MCP server**

| Decision | Why | Alternatives not taken | Revisit when |
| --- | --- | --- | --- |
| One remote MCP server in the MVP (owner's direction) | Managers can run Hirevine from the AI assistant they already use | No MCP at MVP; a public REST API with API keys | Few managers connect a client after pilots |
| MCP server as an app with no data, calling the gateway | Keeps the twelve services and their ownership unchanged; tools are thin wrappers over public APIs | A thirteenth domain service; an MCP endpoint inside each service | A tool needs data no public API offers |
| OAuth 2.1 in the identity service, with Client ID Metadata Documents first | Hosted clients such as Claude need per-user OAuth; CIMD is the spec's preferred registration, and DCR is deprecated in 2026-07-28; Claude's static API-key headers are in beta and act for a whole organisation, not a person | API keys only; a hosted auth vendor | The Cognito move |
| Read and draft tools only; candidate decisions stay in the app | People decide who advances; a manager's assistant reads candidate material that can carry planted instructions | Full parity with the manager app | Pilots ask for decision tools; add them behind a confirmation in the app |
| Redacted candidate view through MCP | Data minimisation under the DPDP Act; the data goes to an AI provider the manager chose | Full candidate data | Customers need names in their assistant and the consent text covers it |
| Hirevine's own agents keep in-process tools | An MCP hop adds a network call and a second auth step per tool call inside services | Internal agents calling tools over MCP | Outside agent frameworks need to plug into Hirevine's graphs |

## Sources

- [LiveKit Cloud pricing](https://livekit.com/pricing): plans, included agent minutes, per-minute rates and concurrency
- [AI Elements component reference](https://elements.ai-sdk.dev/llms.txt): components and their AI SDK message types
- [shadcn chat components changelog, June 2026](https://ui.shadcn.com/docs/changelog/2026-06-chat-components): backend-agnostic chat primitives alongside AI Elements
- [Hirevine MVP product spec](../product/hirevine-mvp-product-spec.md): scope and behaviour this design implements
- v1 repository ADRs 0001 to 0010 (`docs/adr` on `main`): gateway and RLS, after-commit jobs, evidence checks, release-gated outcomes, LangGraph scope, voice interview
- [DPDP Rules 2025 key highlights](https://www.scconline.com/blog/post/2025/12/26/digital-personal-data-protection-rules-2025-key-highlights/): notification date, 18-month phase-in, erasure notice and log retention
- [LiveKit LangChain plugin](https://docs.livekit.io/agents/models/llm/plugins/langchain/): running a LangGraph workflow as the voice agent's LLM
- [Vercel function duration limits](https://vercel.com/docs/functions/configuring-functions/duration): 300 s on Hobby, 800 s on Pro, Python FastAPI apps as one function
- [MCP specification 2026-07-28, key changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog): stateless Streamable HTTP, CIMD preferred, DCR deprecated
- [MCP authorization, 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization): resource server, discovery, PKCE, resource indicators, no token passthrough
- [Authentication for Claude connectors](https://claude.com/docs/connectors/building/authentication): CIMD and DCR, callback URLs, token refresh, endpoint latency
- [Amazon Cognito dynamic client registration](https://docs.amazonaws.cn/cognito/latest/developerguide/cognito-user-pools-dynamic-client-registration.html): DCR for MCP clients on Essentials and Plus
