# Organisation reports

Built Dec 28, 2026. **Reports** in the manager app turns a period of hiring into a report a team can keep, send on or
file. Anyone in the organisation can generate one, for every listing or for some of them.

## The reports

| Report | What it answers | Counts |
| --- | --- | --- |
| Hiring summary | How did hiring go, against the period before? Applications, decisions, outcomes, shortlists, time to first decision and to outcome, the funnel, activity by listing | What happened in the period; the funnel follows the people who applied in it |
| Pipeline and speed | Where do candidates drop off, how long does each stage take, and who is waiting on the team? | The people who applied in the period, where they were when it was generated |
| Assessment quality | Do scores separate the people who are advanced from the people who are stopped? How often does the AI hand scoring to a person, and does the team agree with it? | Stages scored in the period |
| AI decision record | Who decided what: a person or a rule, with or against the AI? | Decisions made in the period |
| Usage | How much of the plan and of AI screening was used? | What happened in the period; plan limits as they were when it was generated |

Days are Indian days. A period is at most a year, and "the period before" has as many days and ends the day before.

**Export.** CSV holds the whole report with plain numbers. **Print or save PDF** uses the browser's own printing, in
the light theme, on white paper, without the app's menus or shadows. The AI decision record also has a **decision log**: one row per decision,
with the score, the AI's recommendation, the decision, whether a person or a rule made it, and when.

## What they can't say yet

| Common in hiring reports | Why it isn't here |
| --- | --- |
| Hires, offers accepted, cost per hire | Hirevine's part ends at the shortlist, so reports count shortlists |
| Source of candidates | Applications don't record where someone came from |
| Pass rates by gender, age or other groups | Hirevine doesn't collect protected characteristics |
| Which team member decided | The decision events say "manager", not who. The application service's stage history has the person |
| AI cost in rupees | For Hirevine's own staff, in the admin app |
| Emailed or scheduled reports | There is no email yet |

## How it works

- **The analytics service owns them**, because its read models already hold every fact they need
  ([ADR 0013](../adr/0013-analytics-read-models-and-shadcn-charts.md)). `app/domain/reports.py` works each report out in
  pure functions.
- **A saved report doesn't change.** `analytics.reports` keeps its content as JSON. Generate another to see new numbers.
- **One shape for every kind:** figures, charts, tables and notes. The screen, the print-out and the CSV draw that shape,
  so a new kind needs a function in `reports.py`, its name in the database check, and a title in the app.
- **No candidate is in a saved report,** only totals and listing IDs, so it can outlive a deleted account. The decision
  log has application IDs, so it's read fresh each time and never stored.
- **Row-level security** keeps reports inside the organisation, like the rest of analytics.

| Route | What it does |
| --- | --- |
| `POST /v1/analytics/reports` | Generates and saves one: `kind`, `start`, `end`, and `listing_ids` for some listings only |
| `GET /v1/analytics/reports` | Saved reports, newest first, a page at a time |
| `GET` or `DELETE /v1/analytics/reports/{id}` | One report |
| `GET /v1/analytics/reports/{id}/decisions` | The decision log for its period and listings, a page at a time |

## When something fails

| Failure | What happens |
| --- | --- |
| The outcome service is down | A hiring summary that needs shortlists is refused with "Outcomes can't be read right now", because a saved 0 would be wrong for good |
| The plan service is down, or doesn't trust analytics yet | The usage report leaves the limits out and says so |
| A listing isn't the organisation's, or was never published | 404, and nothing is saved |
| Another organisation's report | 404 |

## Deploying it

The migration runs on merge. The usage report's plan limits need two production settings, `ANALYTICS_PLAN_URL` and
analytics' public key in `PLAN_SERVICE_TRUSTED_KEYS`. Both have been live since Dec 29, 2026. If either changes, run
`node scripts/production-env.mjs --push --only analytics,plan` and deploy the two services again.
