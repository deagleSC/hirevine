# Site analytics

PostHog counts visits to the marketing site, and the admin app shows them beside enquiries and sign-ups.

## On the marketing site

- **Asking first.** `components/site-analytics.tsx` asks each visitor once. Until they accept, PostHog's code isn't
  fetched, nothing is sent and nothing is stored. "Cookie choices" in the footer asks again. Declining there stops the
  counting and removes the cookie and the ID that PostHog stored.
- **What is counted.** Each page, how the visitor found the site, and two events: `contact_us_click` and `sign_in_click`.
- **Never sent:** anything typed in a form. PostHog's recordings, surveys and automatic click tracking are turned off, and
  it can't load more scripts. Its code is bundled with the site (`posthog-js`, the slim build), and only fetched after a yes.
- **The key** is `POSTHOG_KEY` in `lib/site.ts`, for production builds. Local development has none, so it asks nothing and
  counts nobody; `NEXT_PUBLIC_POSTHOG_KEY` sets one. The e2e tests use a made-up key and answer for PostHog.

The privacy page describes all of this, so change it in the same pull request.

## In the admin app

**Site visits** shows one week, Monday to Sunday in India. Visits come from PostHog; enquiries and sign-ups are our own. A
visit is a PostHog session.

The admin service asks PostHog when an admin opens the page and our copy is over six hours old. It keeps the counts by day
in `site_counts`. Each read starts three days before the last one, because late visits still arrive. The first read goes
back 90 days. When a read fails, the page keeps our copy and says why.

Real visits are higher than the page shows, because visitors who decline aren't counted.

## Connecting it

1. [Sign up to PostHog](https://eu.posthog.com/signup) in the **EU** region, and create a project for the marketing site. In
   the project's settings, set the time zone to Asia/Kolkata, so PostHog's own pages show the same days.
2. Put the project's key (`phc_…`) in `apps/marketing/lib/site.ts`. It is public.
3. Create a [personal API key](https://eu.posthog.com/settings/user-api-keys) for this project only, with one scope:
   **Query, Read**. This one is secret.
4. Add two sensitive Production variables to the `hirevine-admin` project in Vercel, then run `deploy-production` by hand
   for `hirevine-admin`.

| Setting | Value |
| --- | --- |
| `ADMIN_POSTHOG_PROJECT_ID` | The project's number, from its settings |
| `ADMIN_POSTHOG_API_KEY` | The personal API key (`phx_…`) |
