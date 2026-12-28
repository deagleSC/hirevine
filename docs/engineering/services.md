# Services and packages

What each part of the repo does. For how the services fit together and the events they exchange, read the
[engineering design](hirevine-mvp-engineering-design.md#high-level-design-hld).

## Services

Each service is a FastAPI app with its own Postgres schema and its own Vercel project. Ports are for local
development and come from [`gateway/routes.json`](../../gateway/routes.json).

| Service | Port | Owns | Main parts |
| --- | --- | --- | --- |
| [`identity`](../../services/identity) | 8001 | Accounts, organisations, invites and sign-in | Issues EdDSA access tokens (15 minutes) and rotating refresh cookies (replaying a used one ends the session, except a retry within 30 seconds whose replacement never reached the browser), and serves the public keys (JWKS) |
| [`listing`](../../services/listing) | 8003 | Listings and their versioned pipelines | Policy flags, moderation, the public job board, and the publish saga that reserves a listing in the plan service |
| [`builder`](../../services/builder) | 8004 | The assistant that turns a job description into a pipeline | The `builder_agent` graph, streamed to the chat; suggested changes apply only when approved |
| [`application`](../../services/application) | 8005 | Applications, consent and stage runs | The state machine behind advance, stop, override and withdraw |
| [`screening`](../../services/screening) | 8006 | Resumes | Upload, parsing, redaction, the `resume_analysis` graph with verified quotes, and hybrid resume search for the interview |
| [`notification`](../../services/notification) | 8007 | In-app notifications | A live stream (server-sent events) for managers and candidates |
| [`plan`](../../services/plan) | 8008 | Limits | Listing quota and grants, applicant caps, and AI usage priced in rupees with daily budgets |
| [`admin`](../../services/admin) | 8009 | The admin API, support requests and enquiries | Calls identity, listing and plan, and keeps the append-only audit log. Also serves `/v1/support`, where people contact us, and `/v1/enquiries`, where hiring teams ask to join, and the [Engineering section](observability.md) |
| [`assessment`](../../services/assessment) | 8010 | Online assessments and take-homes | Question pools, timed attempts with a server deadline and autosave, grading; GitHub or document hand-ins and their review |
| [`interview`](../../services/interview) | 8011 | AI interviews | A plan per candidate, sessions on a server clock, the `interviewer` graph shared by voice and typing, and scoring |
| [`outcome`](../../services/outcome) | 8012 | Outcomes | Scores frozen when a listing closes, drafted messages, manager edits, and one release to everyone |
| [`analytics`](../../services/analytics) | 8013 | Analytics | Read models built only from events: funnels, stage times, and AI and voice cost per candidate. Also keeps the [saved reports](organisation-reports.md) |
| [`template`](../../services/template) | 8002 | The service to copy for a new one | Schema with row-level security, an API, an event it publishes and consumes, Vercel and Docker entry points, tests |

**The voice agent** ([`services/voice-agent`](../../services/voice-agent/README.md)) is separate: a LiveKit Agents
worker that turns speech into text and back, and posts each turn to the interview service. It has its own dependencies
and is deployed to LiveKit Cloud.

**The gateway** ([`gateway`](../../gateway)) gives every service one address: Vercel rewrites in production, a local
proxy on port 8080. It never exposes `/internal/*`.

## Shared Python (`libs/`)

| Library | What it holds |
| --- | --- |
| `hirevine_core` | Settings, database sessions with row-level security claims, auth, errors, idempotency keys, tracing, logging, the migration runner |
| `hirevine_events` | The event envelope and catalog, the outbox, the Inngest bus, and consumers that handle each event exactly once |
| `hirevine_pipeline` | The pipeline definition (five stage types and their rules), typed changes with readable diffs, and the policy scan |
| `hirevine_ai` | The model factory (provider chosen in `.env`, plus a fake model), the tool registry, redaction, injection scanning, chunking and quote checks |
| `hirevine_storage` | File storage: local signed uploads in development, Supabase Storage when deployed |
| `hirevine_testing` | Fresh migrated test databases, the row-level security coverage check, test tokens |

## Web apps and packages

| Path | What it is |
| --- | --- |
| `apps/manager`, `apps/candidate`, `apps/admin` | Vite, React 19 and TanStack Router, on ports 5173, 5174 and 5175 |
| `apps/marketing` | The Next.js marketing site: a landing page, one page for hiring teams, one for jobseekers, a contact form, and the legal pages |
| `apps/design-system` | Storybook for `packages/ui`, with accessibility checks in dark and light |
| `packages/ui` | Components and design tokens |
| `packages/config` | Shared TypeScript and ESLint settings, and the script that sets the theme before the first paint |
| `packages/web-core` | Auth client, fetcher and screens the apps share |
| `packages/api-client` | Typed client generated from the services' OpenAPI |

## Adding a service

1. Copy `services/template` to `services/<name>` and rename the app and its routes.
2. Add it to `gateway/routes.json` with a local port. `pnpm dev:services` and the gateway pick it up from there.
3. Add its event types to `hirevine_events/catalog.py`.
4. Run the migrations. The runner creates its schema and its `svc_<name>` role.
5. For production, follow [Adding a service to production](deployment.md#adding-a-service-to-production).
