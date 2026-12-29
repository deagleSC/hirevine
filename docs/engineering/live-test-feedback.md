# Live test feedback

The first full run in production (Dec 23, 2026: apply, resume analysis, voice interview, scored notification) worked
end to end and led to 21 changes.

## Manager app and builder

| # | Change | What it is now |
| --- | --- | --- |
| 1 | "Only keep the interview node" in the builder chat | Suggests removing the other optional steps. The guard against unasked-for removals (`unrequested_removal`) now knows "keep only…" requests, and still refuses to remove the step they name. `propose_patch` prompt v3 |
| 2 | "Looks good to me" in the builder chat | Opens the same publish dialog as the **Publish** button, with what's left to fix if anything is. The chat never publishes by itself. If a suggested change is still waiting, it asks to apply or discard that first. The turn streams a `data-publish` part |
| 3 | AI recommendation | A banner at the top of every stage report: "Advance this candidate" or "Don't advance this candidate", how far the score is from the threshold, and that the decision is the manager's. The board's column is **AI recommends**, with the score against the threshold |
| 4 | Audit trail note | Required to advance or stop anyone (5 to 500 characters), in the dialog and in the API |
| 5, 20 | Advance and Stop | Shown only when there's a decision to make: Advance for a scored stage, Stop for a scored, failed or missed one. Neither shows while the candidate has the stage to do or at the outcome, and those rows can't be selected on the board (`apps/manager/src/lib/decisions.ts`) |
| 19 | Live updates | Any notification refreshes whatever is on screen in both apps, at once and again four seconds later (the owning service hears about the event separately). Notifications missed while the stream reconnects count too |
| 21 | "Ask about candidates" | Docked beside a published listing, its candidates and each candidate's page. Open by default, collapsible, one conversation across those pages |

## AI interview

The rules and how they work are in [Phase 6](phase-6-ai-interview.md#changed-after-the-live-test-dec-23-2026).

| # | Change | What it is now |
| --- | --- | --- |
| 6, 8 | The interview screen | A call: both people side by side, the transcript on the right, and who is speaking or thinking in both places |
| 7 | "Am I audible?" | Answered, then the question again. It isn't scored as an answer |
| 9 | Silence | Mentioned after 30 seconds; the interview closes after 30 more |
| 10, 11, 17 | Language, stalling, leaving the page | A spoken warning. The third of the same kind ends the interview, and the hiring team sees them all |
| 12, 14, 16 | Around the call | The interview fills the screen, full screen ends with the interview, and **End interview** is red |
| 13 | Checks before the start | Now include full screen and a camera preview, which only the candidate sees |
| 15 | Typing | Gone for candidates. It remains only on servers without voice |
| 18 | Warnings so far | Listed above the transcript for the whole interview |
