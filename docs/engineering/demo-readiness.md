# Demo readiness

Checked on Dec 23, 2026, and updated on Dec 24: production (public pages, database, logs, Inngest) and the whole flow on a local copy of `main`
with demo data and the offline model.

**Verdict: ready, apart from two checks by hand.** The product holds up end to end and production has demo data. What's
left is a real call on the newest voice agent and a click through the admin app's newest screens.

## Before the demo

| # | To do | Status |
| --- | --- | --- |
| 1 | Do one full voice interview in desktop Chrome, with a spare candidate (Arjun's can only be taken once) | **To do.** The only production interview ran before the current voice agent was deployed. It worked, but every answer was a greeting, so it scored 0 |
| 2 | Click through the support inbox, enquiries, invites and password reset in the admin app | **To do.** Live since Dec 24, 2026 |
| 3 | Seed the demo organisation in production | Done Dec 24, 2026. The take-home closes 5 days after seeding and the interview after 7, so seed again if the demo is later (command below) |
| 4 | Get the production journeys green | Done Dec 23, 2026: all 11 passed twice in a row, with the interview typed |
| 5 | Close the old test listings | Done Dec 24, 2026: the demo job is the only one on the public board |
| 6 | Correct the marketing site's copy | Done in PR 83 |

## Seed production

```bash
ADMIN_EMAIL='you' ADMIN_PASSWORD='yours' DEMO_PASSWORD='choose-one' pnpm seed:demo -- --fresh --gateway https://hirevine-gateway.vercel.app
```

Hiring accounts open only from an invite, so the script signs in as a Hirevine admin to make one.

It makes one organisation with its admin, and 15 made-up candidates through the public API, and prints the sign-ins to use. Every account
gets `DEMO_PASSWORD`; the script refuses the public default on a hosted stack. With the real model expect several
minutes. Open the board afterwards: real scores differ from the offline ones, so check that the people in the script
below still make sense. There is no clean-up command; each `--fresh` run adds an organisation.

## Script (about 15 minutes)

**Set up:** open all four sites five minutes early, because the first request after a quiet spell takes about 3 seconds.
Use three browser profiles (manager, candidate, admin), all signed in.

| Min | Who | Show | Say |
| --- | --- | --- | --- |
| 0 to 1 | Site | The landing page | AI does the screening work; people make the decisions |
| 1 to 4 | Manager | **New listing**, paste a job description with "native English speaker" in it. Ask the chat to "make the assessment 45 minutes". In **Details**, settle the flagged requirement (publishing waits for it) | A pipeline in seconds, edited by talking, with unfair requirements flagged |
| 4 to 5 | Manager, admin | **Publish** is refused: the free plan's 2 listings are used. In admin, open the organisation, **Grant listings** with a reason, then publish | Limits are enforced, and every admin action is logged |
| 5 to 8 | Manager | Senior Backend Engineer: the candidates board, then Vivaan's take-home and Saanvi's assessment. Ask "Who is waiting on me?" Advance one person with a note | Every score quotes the work behind it. Nobody moves without a person and a reason |
| 8 to 12 | Candidate (Arjun) | **Open the interview**, run the checks, start, ask "am I audible?", answer two questions, **End interview** | It talks back, follows up, and keeps no audio |
| 12 to 13 | Manager | Arjun's report arrives without a refresh. Open the transcript | Scored in seconds, with quotes from what he just said |
| 13 to 15 | Manager, candidate (Nisha) | Product Designer: the outcome page, then Nisha's letter. Finish on Analytics | Everyone hears back at once, with feedback and no scores |

**If the voice call fails:** end it, open Meera Pillai's interview report instead, and carry on from minute 12.

## What to avoid on stage

- **Don't leave the interview window.** Switching tab or app, or leaving full screen, earns a spoken warning, and the
  third ends the call. Share the whole screen before you start, and keep notes on another device.
- **Don't go quiet for 30 seconds** in the interview while you explain something. It closes after 30 more.
- **Advance, Stop, Close and Release can't be undone.** Rehearse on a second seeded organisation.
- **Don't promise email or password reset.** Notifications are in the app only.

## Rough edges

| What you'll see | How much it matters |
| --- | --- |
| Seeded interviews say "Typed" and "under 1 of 20 min" | Use Arjun's live one for voice |
| Seeded data all lands on one day, so "Publish to release" is 0 days and the applications chart is one spike | Show the funnel and AI agreement instead |
| Reyansh's assessment hands itself in 30 minutes after seeding, unfinished | Expect a low score by demo day |
| The open chat narrows the candidates table on a laptop | Collapse it when showing the board |
| LiveKit's free plan allows 5 calls at once and 1,000 minutes a month | Fine for demos |
| Vercel Hobby is for non-commercial use | Check the terms before demoing to paying prospects |

## Fixed in this check

- **Marketing site:** copy, numbers and screenshots now match the product. Claims for things that aren't built (automatic
  deletion, data export, email) are gone, and so are links to pages that don't exist.
- **Demo data:** someone is now shortlisted (before, nobody was), the take-home has a brief, job cards have a summary, and
  candidates have readable sign-ins.
- **Apps:** an unknown address shows a page with a way back instead of bare "Not Found"; **Withdraw** goes away once the
  decision is out; the interview is no longer described as "voice or typed".
