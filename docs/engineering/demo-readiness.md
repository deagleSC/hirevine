# Demo readiness

Last updated Dec 29, 2026. Source of truth: [Claude Doc](https://claude.ai/artifact/NFuvayaKnvh5r1HmHR537o); this file is an exported copy.

**Verdict: ready.** The product holds up end to end, and the last checks by hand were marked done on Dec 29, 2026: signing in
to each app on production, and one live voice interview on the new design.

## Before each demo

| # | To do | Why |
| --- | --- | --- |
| 1 | Seed the demo organisation again (command below) | The take-home closes 5 days after seeding and the interview after 7. The last seeding was on Dec 24, 2026 |
| 2 | Rehearse the voice interview with a spare candidate | Each candidate can take it only once |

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
| 0 to 1 | Site | The landing page | Every applicant assessed. Every decision explained. |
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
| Seeded interviews weren't spoken, so they show under 1 of 20 minutes | Use Arjun's live one for voice |
| Seeded data all lands on one day, so "Publish to release" is 0 days and the applications chart is one spike | Show the funnel and AI agreement instead |
| Reyansh's assessment hands itself in 30 minutes after seeding, unfinished | Expect a low score by demo day |
| The open chat narrows the candidates table on a laptop | Collapse it when showing the board |
| LiveKit's free plan allows 5 calls at once and 1,000 minutes a month | Fine for demos |
| Vercel Hobby is for non-commercial use | Check the terms before demoing to paying prospects |
