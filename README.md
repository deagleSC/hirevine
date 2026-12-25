<p align="center">
  <img src="docs/design-system/logos/hirevine-mark.svg" width="72" alt="Hirevine logo">
</p>

# Hirevine

**AI does the screening work; people make the decisions.**

Paste a job description and Hirevine builds a hiring pipeline: resume analysis, a take-home, an online assessment, an
AI interview and an outcome for every candidate. Every score quotes the evidence behind it, and nobody is rejected
without a person deciding.

![A published five-step pipeline in the manager app](docs/screenshots/phase-8/03-demo-candidates-board-dark.png)

## How it works

1. **Build.** A manager pastes a job description. The AI drafts the listing and pipeline, and the manager edits them by
   chat or in a form, then publishes.
2. **Apply.** Candidates find the job on the public board and apply with a resume.
3. **Screen.** Each stage is scored by AI with quotes from the candidate's own work. The manager advances or stops
   people.
4. **Release.** The manager closes the listing, edits the drafted messages and releases every outcome at once.

## Status

| | |
| --- | --- |
| Now | The demo: the full loop from job description to outcome, with contact support and invite links |
| Live | In production on Vercel, Supabase (Mumbai) and Inngest |
| Still open | Voice interviews are live and checked on desktop; Android over 4G and mobile Safari are still to check |
| Next | MVP: motion and marketing polish, an internal admin section, site analytics, speed work, then a closed pilot with real managers and candidates |
| Later | Beyond MVP: a domain and email, public launch, paid plans, AWS |

The [roadmap](docs/product/hirevine-roadmap.md) has the full plan.

## Quick start

You need Node 22 with pnpm 9 (`corepack enable`), [uv](https://docs.astral.sh/uv/) 0.11 and Docker Desktop.

```bash
pnpm install
uv sync --all-packages
pnpm setup:env      # writes .env with fresh keys; never commit it
pnpm backend:up     # Postgres, Inngest, migrations, every service and the gateway, in Docker
pnpm seed           # test accounts
pnpm dev            # the web apps; keep it running
```

| Open | Sign in as |
| --- | --- |
| Manager app: http://localhost:5173 | `manager@example.com` |
| Candidate app: http://localhost:5174 (job board at `/jobs`) | `candidate@example.com` |
| Admin app: http://localhost:5175 | `admin@example.com` |

The password for all three is `Hirevine!234`. No AI key is needed: a fake model answers offline by default.

For hot reload, real models, demo data and troubleshooting, see [Local development](docs/engineering/local-development.md).

## What's in the repo

```
apps/        manager, candidate and admin (Vite + React), marketing (Next.js), design-system (Storybook)
services/    twelve FastAPI services, a template to copy, and the LiveKit voice agent
gateway/     one address for every service
libs/        shared Python: database, events, AI, pipeline rules, storage, test helpers
packages/    shared web code: components, auth and screens, the generated API client
evals/       checks on AI quality, fairness and prompt injection
e2e/         Playwright journeys across the three apps
infra/       Docker Compose and production public keys
scripts/     setup, seeding, deployment
docs/        product, engineering and design docs
```

Each service owns its data and API. Services tell each other what happened through events: a transactional outbox,
delivered by Inngest. [Services and packages](docs/engineering/services.md) says what each one does.

## Common commands

| Command | What it does |
| --- | --- |
| `pnpm test:py` | Python tests (needs `pnpm infra:up` or `pnpm backend:up`) |
| `pnpm test` | Web, gateway and accessibility tests |
| `pnpm test:e2e` | The browser journeys, against the running stack |
| `pnpm typecheck` and `pnpm lint` | Static checks for the web code |
| `pnpm gen:api` | Regenerates the API client; commit the result after changing a service's API |
| `pnpm test:e2e:production` | The same kind of journey against the live apps, with its own test accounts |
| `pnpm seed:demo` | A demo workspace with candidates at every stage |

[Testing and evals](docs/engineering/testing.md) covers the rest, including the AI evals.

## Read next

| If you want to | Read |
| --- | --- |
| Understand the product | [Product spec](docs/product/hirevine-mvp-product-spec.md) |
| Understand the system | [Engineering design](docs/engineering/hirevine-mvp-engineering-design.md) |
| Work on the code | [Local development](docs/engineering/local-development.md) and [Testing and evals](docs/engineering/testing.md) |
| Deploy it | [Deployment](docs/engineering/deployment.md) |
| Build UI | [Design system](docs/design-system/hirevine-design-system.md) |
| Find anything else | [Docs index](docs/README.md) |
