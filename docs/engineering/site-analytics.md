# Site analytics

Google Analytics counts visits to the marketing site, and the admin app shows them beside enquiries and sign-ups.

## On the marketing site

- **Asking first.** `components/site-analytics.tsx` asks each visitor once. Until they accept, nothing is fetched from
  Google and no cookie is set. "Cookie choices" in the footer asks again, and declining there stops the counting and
  removes the cookies.
- **What is counted.** Visits, their source, pages, and two events: `contact_us_click` and `sign_in_click`. Moves between
  pages are counted by the property's own setting, "Page changes based on browser history events", which is on by default.
- **Never sent:** anything typed in a form. Advertising features are turned off.
- **The ID** is `GA_ID` in `lib/site.ts`, for production builds. Local development has none, so it asks nothing and counts
  nobody; `NEXT_PUBLIC_GA_ID` sets another. The e2e tests use a made-up ID and replace Google's script.

The privacy page describes all of this, so change it in the same pull request.

## In the admin app

**Site visits** shows one week, Monday to Sunday in India. Visits come from Google; enquiries and sign-ups are our own.

The admin service reads Google's reporting API when an admin opens the page and our copy is over six hours old. It keeps
the counts by day in `site_counts`. Each read starts three days before the last one, because Google corrects recent days.
The first read goes back 90 days. When a read fails, the page keeps our copy and says why.

Real visits are higher than the page shows, because visitors who decline aren't counted. To compare with Google
Analytics, look at **sessions** for the same dates.

## Connecting it

1. In [Google Analytics](https://analytics.google.com), create a property with its time zone set to India, and a web
   stream for `hirevine.vercel.app`. Put the stream's measurement ID (`G-…`) in `lib/site.ts`.
2. In [Google Cloud](https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com), turn on the Google
   Analytics Data API in a project. Create a [service account](https://console.cloud.google.com/iam-admin/serviceaccounts)
   there with no roles, and add a JSON key to it.
3. In Google Analytics, open Admin, then Property access management, and add the service account's email as a **Viewer**.
4. Add two sensitive Production variables to the `hirevine-admin` project in Vercel, then run `deploy-production` by hand
   for `hirevine-admin`.

| Setting | Value |
| --- | --- |
| `ADMIN_GA_PROPERTY_ID` | The property's number, from Admin, then Property details |
| `ADMIN_GA_CREDENTIALS` | Everything in the service account's JSON key file |

To see searches too, link [Search Console](https://search.google.com/search-console) to the property.
