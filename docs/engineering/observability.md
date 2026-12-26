# The Engineering section of the admin app

Three pages for the team that builds Hirevine: a roadmap board, these docs, and observability. Built on Dec 25, 2026
(roadmap item 5). Only admins can open them.

## Roadmap board

Cards in four columns: Later, Next, Doing and Done. Drag a card, or use its menu from the keyboard or a phone. A card has
a title, a track (Polish, Run, Prove, Beyond MVP), notes and a link to its issue or pull request. Adding, editing, moving
and removing a card each write to the audit log.

The board started with the roadmap's items, from migration `0004_engineering.sql`. From then on it is edited in the app.
The [roadmap](../product/hirevine-roadmap.md) says why and in what order; the board says where each item stands.

## Docs

Every Markdown file in `docs/` is built into the admin app, with the voice agent's README, and so is the design
system's Storybook, at `/storybook/`. Merging a change to any of them deploys the admin app. The list follows the tables in
[the docs index](../README.md): add a row there for a new document. Pictures load from GitHub. Diagrams show as text, and
"On GitHub" shows them drawn. ⌘K or Ctrl+K searches the text of every document.

The links to Claude Docs and design screens are in `apps/admin/src/lib/docs.ts`.

**What is public.** The app asks for an admin sign-in, but its files don't. That is fine for these documents, because the
repository is public. Never put anything private in `docs/`.

## Observability

| Part | Where it comes from |
| --- | --- |
| Is a vendor up? | Its public status page: `/api/v2/status.json`, or `/config.json` for OpenRouter, whose page is Datadog's |
| Usage against a limit | Read live where we can, and typed in by an admin where we can't |
| Recent deployments | Vercel, with a token |
| Checks and releases | GitHub's public list of workflow runs on `main` |
| Our services | Each one is asked for its failed jobs, and the answer is timed |

**What needs a look** collects a figure at 80% of its limit, a vendor that says it has trouble, a project whose latest
production deployment failed, and a workflow whose latest run on `main` failed. The number also shows in the sidebar.

Answers are kept for five minutes in `vendor_readings`, so opening the page doesn't ask every vendor again. When a check
fails, the page keeps the last good figure and says so. A monthly figure typed in last month counts as out of date and
never warns. Nothing runs in the background: a figure is only as fresh as the last time an admin had the app open. Alerts
that reach us are roadmap item 11.

### Figures

| Vendor | Live | Typed in |
| --- | --- | --- |
| Vercel | Deployments in 24 hours (limit 100), with a token | Active CPU (4 hours), function calls (1 million), data transfer (100 GB) |
| Supabase | Database size (500 MB), from the database itself | Data sent out (5 GB), file storage (1 GB) |
| Inngest | Executions this month (50,000), with a key | |
| OpenRouter | Spend on the key the services use, through the screening service | |
| LiveKit | Voice minutes this month (1,000), from our own finished interviews | Voice model credit ($2.50) |
| Langfuse | | Units (50,000). The services don't send it anything yet |
| Sentry | Errors in 30 days (5,000), with a token | |
| GitHub Actions | No limit for a public repository | |

The limits are the free plans', read on Dec 25, 2026. After moving to a paid plan, set ours with the pencil beside a figure.

### Keys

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

### Adding a vendor

Add it to `VENDORS` in `services/admin/app/domain/vendors.py`. For a live figure, add a source to `Vendors` there, and name
it in the figure's `live`.
