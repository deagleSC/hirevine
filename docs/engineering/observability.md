# Observability in the admin app

Where the team sees how the platform is doing: the third-party integrations it depends on, its own services, and its
releases. It is in the main menu of the admin app, for admins only.

| Page | Address | What it shows |
| --- | --- | --- |
| Summary | `/observability` | What needs attention, the main numbers, and one tile for each integration |
| Integrations | `/observability/integrations` | Every integration by category, with its status and all its metrics. Add `#vercel`, or another key, to open one |
| Services | `/observability/services` | Failed jobs with a retry, and how each of our services responds. `/jobs` leads here |
| Releases | `/observability/releases` | Recent deployments, and the latest run of each GitHub workflow on `main` |

The roadmap board and the docs pages that shared an Engineering section with this were removed on Dec 28, 2026. The
[roadmap](../product/hirevine-roadmap.md) and these docs live in the repository. The board's cards are still in the
`admin.roadmap_cards` table, which nothing reads.

## Where it comes from

| Part | Source |
| --- | --- |
| Is an integration up? | Its public status page: `/api/v2/status.json`, or `/config.json` for OpenRouter, whose page is Datadog's. PostHog's page has neither, so it counts as up when it answers our own question |
| Usage against a limit | Read live where we can, and entered by an admin where we can't |
| Activity, without a limit | Our own records, Vercel and GitHub |
| Deployments | Vercel, with a token |
| Checks and workflows | GitHub's public list of workflow runs on `main` |
| Our services | Each one is asked for its failed jobs, and the answer is timed |

**Needs attention** collects a metric at 80% of its limit, an integration that reports trouble, a project whose latest
production deployment failed, and a workflow whose latest run on `main` failed. The number also shows in the menu. The
Summary adds services that don't respond and failed jobs.

Answers are kept for five minutes in `vendor_readings`, so opening the page doesn't ask every vendor again. When a check
fails, the page keeps the last good figure and says so. A monthly figure entered last month counts as out of date and
never warns. Nothing runs in the background: a figure is only as fresh as the last time an admin had the app open. Alerts
that reach us are roadmap item 11.

## Metrics

| Integration | Live | Entered by hand |
| --- | --- | --- |
| Vercel | Deployments in 24 hours (limit 100) and how many failed, with a token | Active CPU (4 hours), function calls (1 million), data transfer (100 GB) |
| Supabase | Database size (500 MB) and open connections, from the database itself | Data sent out (5 GB), file storage (1 GB) |
| Inngest | Executions this month (50,000), with a key | |
| OpenRouter | Spend on the key the services use, through the screening service; requests and their cost in 30 days, from the plan service | |
| LiveKit | Voice minutes this month (1,000), from our own finished interviews | Voice model credit ($2.50) |
| Langfuse | | Units (50,000). The services don't send it anything yet |
| Sentry | Errors in 30 days (5,000), with a token | |
| PostHog | Events this month (1 million), with the key that [Site visits](site-analytics.md) uses | |
| GitHub Actions | The share of recent runs on `main` that passed. No limit for a public repository | |

The limits are the free plans', read on Dec 25, 2026 (PostHog's on Dec 28). After moving to a paid plan, set ours with
the pencil beside a figure.

## Keys

All are optional, belong to the admin service only, and never reach the browser.

| Setting | How to make it |
| --- | --- |
| `ADMIN_VENDOR_VERCEL_TOKEN` | [Vercel tokens](https://vercel.com/account/tokens), scope: our team, all projects. Vercel has no read-only tokens, so give it an expiry |
| `ADMIN_VENDOR_INNGEST_API_KEY` | [Inngest API keys](https://app.inngest.com/settings/api-keys), as an organisation admin |
| `ADMIN_VENDOR_SENTRY_TOKEN` | A Sentry token with only `org:read` |
| `ADMIN_VENDOR_SENTRY_ORG` | The organisation's short name, from Sentry's address |
| `ADMIN_VENDOR_GITHUB_TOKEN` | Only if GitHub says we ask too often. A fine-grained token with public read access |

Add them to the `hirevine-admin` project in Vercel as sensitive variables for Production. Or add them to
`.env.production` and run `node scripts/production-env.mjs --push --only admin`. Then run `deploy-production` by hand for
`hirevine-admin`.

## Adding an integration

Add it to `VENDORS` in `services/admin/app/domain/vendors.py`. For a live figure, add a source to `Vendors` there, and name
it in the figure's `live`. Mark a figure `activity` when it has no limit, so nobody is asked to enter it.
