# Local development

The [README](../../README.md#quick-start) has the shortest way to a running stack. This page covers the other ways to
run it, real models, demo data and what to check when something doesn't start.

## Two ways to run the backend

Install once with `pnpm install`, `uv sync --all-packages` and `pnpm setup:env`.

| | Everything in Docker | Services on your machine |
| --- | --- | --- |
| Use it when | You work on the web apps, or just want it running | You work on a service and want hot reload or a debugger |
| Start | `pnpm backend:up` | `pnpm infra:up`, then `pnpm dev:services` |
| What runs | Postgres, Inngest, migrations, every service, the gateway | Postgres and Inngest in Docker; migrations, services and gateway on your machine |
| Stop | `pnpm backend:down` | Ctrl+C |

Then run `pnpm dev` for the web apps. VS Code debug configurations are in `.vscode/`.

`pnpm setup:env` is safe to run again: it keeps the values in `.env` and adds only what's missing. Run it after pulling
a change that adds a service.

## Addresses

| What | Address |
| --- | --- |
| Manager, candidate, admin apps | http://localhost:5173, http://localhost:5174, http://localhost:5175 |
| Public job board | http://localhost:5174/jobs |
| Gateway | http://localhost:8080 |
| Services | Ports 8001 to 8013, listed in [Services and packages](services.md#services) |
| Inngest dev UI (events and jobs) | http://localhost:8288 |
| Postgres | `localhost:5432` |
| Storybook | http://localhost:6006, after `pnpm --filter @hirevine/design-system dev` |

## Test accounts and demo data

- `pnpm seed` makes `manager@example.com` (admin of the organisation "Acme"), `candidate@example.com` and `admin@example.com`, all with
  the password `Hirevine!234`. It's safe to run again, and refuses to run unless `APP_ENV` is `local` or `test`.
- `pnpm seed:demo` makes the "Northwind Pay" organisation with candidates at every stage and prints its sign-in. Run
  `pnpm seed` first: hiring accounts open only from an invite, and the script makes one as `admin@example.com`. Add
  `-- --fresh` for a new account. For a hosted stack, see [Demo readiness](demo-readiness.md#seed-production).
- `pnpm create-admin` makes an admin account of your own.

## Screens on the marketing site

The product screens in `apps/marketing/public/screens` are taken from the running apps. Retake them after a change that
shows: start the backend, the web apps and Storybook, then run `pnpm screens:marketing`. It seeds a new demo
organisation (run `pnpm seed` first) and takes each screen in both themes. Add a group name (`seeded`, `interview` or `share`) to retake one part.

`share` takes the pictures that shared links show (`apps/marketing/public/share`) and needs only the marketing site.
Retake them after a change to a page's heading or its product screen.

## AI models

`MODEL_PROVIDER=fake` is the default. It works offline: it drafts from the job description's text and understands simple
edits such as "make the assessment 45 minutes" or "drop the take-home".

For real models, set these in `.env` and restart the backend:

```bash
MODEL_PROVIDER=openrouter
OPENROUTER_API_KEY=...
MODEL_DEFAULT=openai/gpt-oss-120b,openai/gpt-oss-20b   # primary,fallback
```

Other providers need no code change. The [provider table](phase-1-pipeline-builder.md#model-configuration) lists their
settings.

## Voice interviews

Interviews need a LiveKit project. Without one the interview page says they can't start, and tests answer through the API.
The [voice agent's README](../../services/voice-agent/README.md) has the steps.

## When something doesn't work

| What you see | What to do |
| --- | --- |
| `migrations failed: is Postgres up?` | Run `pnpm infra:up` first |
| A service says it could not register with Inngest | Check that `pnpm infra:up` is running. If you run the Inngest binary directly instead of in Docker, set `INNGEST_CALLBACK_HOST=localhost` |
| A new service has no settings | Run `pnpm setup:env` again |
| CI says the API client is stale | Run `pnpm gen:api` and commit `packages/api-client` |
