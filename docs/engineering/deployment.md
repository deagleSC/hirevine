# Deployment

Production is live. This page covers how it's laid out, how to ship a change, and how to set it up from scratch.

## What runs where

| Part | Where |
| --- | --- |
| Each service | Its own Vercel project, `hirevine-<service>`, in Mumbai (`bom1`) |
| The gateway | `hirevine-gateway` on Vercel |
| The web apps | `hirevine-manager`, `hirevine-candidate` and `hirevine-admin-app` on Vercel |
| The marketing site | `hirevine` on Vercel |
| Database and files | One Supabase project in Mumbai, with the private `hirevine-files` bucket |
| Events and jobs | Inngest Cloud |
| Voice agent | LiveKit Cloud. Not deployed yet, so interviews are typed in production |

**Production branch.** Production deploys from `refactor/mvp` until the [move to `main`](#moving-production-to-main).

**Sign-in cookies.** Browsers never call the gateway directly. Each app's `vercel.json` rewrites `/v1/*` to it, so the
refresh cookie stays on the app's own address. Leave `VITE_API_URL` unset in production.

## Shipping a change

Merge to the production branch. The rest is automatic:

1. Vercel deploys the projects the change touches.
2. `migrate-production.yml` applies database migrations, if any changed.
3. `inngest-sync.yml` waits for each deploy, then registers the service's functions with Inngest.

Migrations and deploys start at the same time, so write migrations that the old code can run with. You can run either
workflow by hand from the repository's Actions tab.

## Turning on voice interviews

You need a LiveKit Cloud project and its three `LIVEKIT_*` values in `.env` or `.env.production`.

1. Deploy the agent first: follow [the voice agent's README](../../services/voice-agent/README.md#deploy-to-livekit-cloud).
2. Run `scripts/enable-voice.sh`, which sets the LiveKit values on `hirevine-interview`.
3. Redeploy `hirevine-interview`.
4. Run the [real-device checks](phase-6-ai-interview.md#real-device-voice-checks).

## Moving production to `main`

`main` holds v1 until this is done.

1. `scripts/cutover.sh` rehearses the move on a throwaway copy and pushes nothing.
2. `scripts/cutover.sh --execute` tags v1 as `v1-final` and moves `main` to the rebuild. This also redeploys the
   marketing site.
3. `scripts/set-production-branch.sh` points the Vercel projects at `main`.

## Setting up production from scratch

### 1. Environment variables

`scripts/production-env.mjs` works out every project's variables, so you only supply the outside accounts.

1. Run `node scripts/production-env.mjs`. It writes a `.env.production` template, which git ignores.
2. Fill in the Supabase project ref, the Transaction pooler host, the service role key and the OpenRouter key.
3. Run it again. It generates the database passwords and signing keys, and writes the public keys to
   `infra/production/public-keys.json`, which is committed.
4. Push the variables: `VERCEL_TOKEN=... node scripts/production-env.mjs --push`. Add `--only identity,listing` to
   update some projects.

**Keep `.env.production` safe.** It holds the only copy of the generated keys. If it's lost, the script makes new ones,
and you have to push them all together and run the migrations again with the new passwords.

### 2. Database

Add these repository secrets, then run `migrate-production.yml`:

| Secret | Value | Needed |
| --- | --- | --- |
| `MIGRATE_DATABASE_URL` | Supabase's Session pooler string with the postgres password. The direct host is IPv6 only, and GitHub can't reach it | Always |
| `DB_ROLE_PASSWORDS` | The `DB_PASSWORD_*` lines from `.env.production` | First run, and when adding a service |
| `HIREVINE_ADMIN_EMAIL`, `HIREVINE_ADMIN_PASSWORD` | The first admin account, created once | Optional |

### 3. Events

Install the Inngest integration for Vercel on every `hirevine-<service>` project. It sets `INNGEST_EVENT_KEY` and
`INNGEST_SIGNING_KEY`; put them in `.env.production` only if you don't use it. Then deploy.

## Adding a service to production

1. Create the Vercel project `hirevine-<name>` with `services/<name>` as its root directory. Its `vercel.json` points
   `outputDirectory` at an empty `public/`, so every request reaches the function.
2. Add the service to `scripts/production-env.mjs`: the service list, who it calls (`CALLS`), who may call it
   (`TRUSTS`), and whether it uses AI, storage or plan limits. Keep `TRUSTS` in step with `scripts/setup-env.mjs`.
3. Run the script with `--push`. The gateway and every service that trusts the new one need the update too.
4. Update the `DB_ROLE_PASSWORDS` secret, so the migration can create the new database role.
5. Add the service to the lists in `inngest-sync.yml` and `ci.yml`.
6. Merge. Check that the migration ran and that Inngest shows the functions.

## Environment variables

You shouldn't need to set these by hand; this is for checking what a project should have. The full, current list is in
`scripts/production-env.mjs`.

**Every service** has `APP_ENV`, `<SERVICE>_DATABASE_URL` (Transaction pooler, port 6543), `JWKS_URL`, `CORS_ORIGINS`,
`EVENT_DISPATCHER`, `INNGEST_*`, its own `<SERVICE>_SERVICE_SIGNING_KEY`, and `<SERVICE>_SERVICE_TRUSTED_KEYS` with the
public keys of the services allowed to call it.

| Service | Calls (`<SERVICE>_<OTHER>_URL`) | Also needs |
| --- | --- | --- |
| identity | | `IDENTITY_JWT_PRIVATE_KEY`, `IDENTITY_JWT_KID` |
| listing | builder, identity, plan | |
| builder | listing, application, plan | Model settings |
| application | listing, screening, identity, plan | |
| screening | listing, identity, plan | Model and storage settings |
| notification | listing | |
| plan | | Optional `PLAN_AI_BUDGET_*`, `PLAN_MODEL_PRICES`, `PLAN_MODEL_PRICE_DEFAULT` |
| admin | identity, listing, plan | `ADMIN_JOB_SERVICES`: `name=url` pairs for the Jobs page |
| assessment | listing, plan | Model and storage settings; optional `ASSESSMENT_GITHUB_TOKEN` for GitHub's higher rate limit |
| interview | listing, screening, plan | Model settings, `INTERVIEW_AGENT_API_URL` (the public gateway), `INTERVIEW_AGENT_TOKEN_SECRET`; `LIVEKIT_*` for voice |
| outcome | listing, application, screening, assessment, interview, plan | Model settings |
| analytics | listing, outcome | `ANALYTICS_MODEL_PRICES` and `ANALYTICS_MODEL_PRICE_DEFAULT`, equal to plan's; optional `ANALYTICS_VOICE_PRICE_INR_PER_MINUTE` |

- **Model settings:** `MODEL_PROVIDER`, `MODEL_DEFAULT` and the provider's key. `MODEL_PROVIDER=fake` is refused in
  production.
- **Storage settings:** `STORAGE_BACKEND=supabase`, `STORAGE_BUCKET`, `STORAGE_SIGNING_SECRET`, `SUPABASE_URL` and
  `SUPABASE_SERVICE_ROLE_KEY`.
- **Without a plan URL** a service applies no limits.
- **The gateway** needs one `<SERVICE>_URL` for each line of `gateway/routes.json`.
- **The web apps** need `VITE_MANAGER_URL`, `VITE_CANDIDATE_URL`, `VITE_ADMIN_URL` and `VITE_MARKETING_URL`.
