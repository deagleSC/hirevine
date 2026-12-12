# hirevine brand kit

hirevine helps Indian companies hire for the work, not the résumé: a job description becomes pipeline stages, take-homes, assessments and AI voice interviews. The brand is clear, calm and fair. This kit covers the logo, colour, type, voice and India-first conventions; build details are in the companion *hirevine design system*.

## 1. Logo

- The mark is a white sprout (a stem with two leaves) on a blue (`primary`, #2563EB) rounded square: `logos/hirevine-mark.svg`. A single-colour version (`hirevine-mark-ink.svg`) is for one-colour print.
- The wordmark is "hirevine" in lowercase Geist SemiBold with tight tracking, outlined to paths. Always lowercase, one word.
- Lockups: `hirevine-lockup.svg` on light backgrounds, `hirevine-lockup-reversed.svg` on dark. Minimum sizes: mark 16px, lockup 96px wide. Leave clear space of about a quarter of the mark's width.
- Don't recolour, outline, stretch or add effects to the logo.
- This is a first-pass direction; have a designer refine it before printing anything.

### Files

First-pass direction: a sprout in a blue rounded square, with "hirevine" in lowercase Geist SemiBold outlined to paths. Have a designer refine it before print.

- `hirevine-mark.svg`: app icon and favicon. White sprout on blue (#2563EB, `primary`).
- `hirevine-mark-ink.svg`: single-colour version, light sprout on near-black (#0A0A0A).
- `hirevine-sprout.svg`: the sprout alone in blue. For loaders and the AI avatar only, never as the logo.
- `hirevine-lockup.svg`: mark + wordmark with near-black text (#0A0A0A), for light backgrounds.
- `hirevine-lockup-reversed.svg`: same with light text (#FAFAFA), for dark backgrounds.
- `hirevine-wordmark.svg`: wordmark alone in near-black (#0A0A0A).

Fills are fixed (an `<img>` can't inherit `currentColor`), so pick the file that matches the background.

## 2. Brand colour

- **hirevine blue** #2563EB (Tailwind blue-600) is the primary colour: logo tile, main buttons, links. #3B82F6 (blue-500) is its lighter partner for focus rings, charts and illustration.
- **Neutrals** are shadcn's Neutral greys: white #FFFFFF and near-black #0A0A0A for backgrounds and text, #737373 for secondary text.
- **Secondary palette** (soft background + darker text pairs): success emerald, warning amber, info sky, violet for AI-generated items, teal for take-homes, rose for interviews. Hex values are in the design system's colour table.
- Charts and illustration use blue, teal, violet, amber and rose, in that order.

## 3. Typography

- **Geist** for all text, from headlines to labels; **Geist Mono** for code, scores and IDs. Both are open-source (SIL OFL).
- Headlines are semibold to extrabold with tight tracking (-0.025em); body text is regular.
- Sentence case everywhere. No all-caps labels.

## 4. Iconography

- Lucide (`lucide-react`), shadcn's default, at its default 16px in controls.
- AI-generated things are marked with `Sparkles` and a word ("AI summary", "AI screened"). No emoji in product text.

## 5. Voice and tone

hirevine sounds like a thoughtful senior recruiter who also understands engineering: plain, warm, specific and fair. It respects the reader's time and never oversells.

### Core voice

- **Plain.** Short sentences, everyday words, Indian English spelling ("organise", "programme" is fine but "program" for software). No jargon a candidate wouldn't use ("synergy", "talent acquisition funnel").
- **Warm, not chummy.** Address people by first name, thank candidates for their time, never use exclamation marks in product UI, never use emoji in system text.
- **Specific.** Numbers and evidence over adjectives: "Scored 82/100 on the take-home; strongest on API design" rather than "Great candidate!".
- **Fair.** Describe performance, never the person. AI judgements are suggestions with reasons, and say so.
- **Calm.** Errors explain what happened and what to do next, without blame or alarm.

### Who we talk to

| Audience | Tone | Example |
| --- | --- | --- |
| Recruiters and hiring managers | Efficient, confident, a little dry | "12 candidates finished the assessment. 4 are above your bar." |
| Candidates | Warm, reassuring, transparent about what happens next | "Thanks, Ananya. Your take-home is in. You'll hear from Acme within 5 working days." |
| Candidates in an AI voice interview | Patient, encouraging, clear about being an AI | "I'm hirevine's interview assistant. Take your time; you can ask me to repeat any question." |

### Writing rules

- **Sentence case** for every heading, button, tab and menu item: "Create role", not "Create Role".
- **Buttons start with a verb** and name the outcome: "Send invite", "Advance to interview", "Generate assessment". Avoid "Submit", "OK", "Click here".
- **"You" for the reader, "we" sparingly** for hirevine as a company. The AI refers to itself as "I" only inside conversations, never in system UI.
- **Name AI work honestly**: "Suggested by AI", "AI summary", "Draft rubric". Never "magic", "instantly", "our AI knows".
- **Numbers**: digits for all counts ("3 candidates"), Indian grouping for money (₹18,50,000), "LPA" for annual CTC in recruiter views, % without a space ("92%").
- **Dates and times**: "12 Dec 2026, 3:30 pm IST". Relative times under a week ("2 days ago"), absolute after.
- **Inclusive language**: "they" for unknown candidates; no age, gender, college-tier or caste proxies in generated text, and the AI must decline to infer them.
- **No filler**: delete "simply", "just", "please note that", "in order to".

### Patterns

**Empty states** say what will appear and offer the one next action.
"No candidates yet. Share the role link or import from Naukri to get started." → [Share role link]

**Errors** say what happened, why if known, and what to do.
"We couldn't send the invite because the email address looks incomplete. Check it and try again."

**Destructive confirmations** name the thing and the consequence.
"Reject 6 candidates? They'll each get your rejection email. You can't undo this."

**AI summaries** lead with the verdict, then evidence, then the uncertainty.
"Strong match for backend depth. Built a rate limiter with clear trade-offs (take-home, Q2). Less evidence on system design at scale; consider probing in the panel."

**Candidate notifications** always say what happens next and when.
"Your interview with Acme is on 15 Dec at 11:00 am IST. It takes about 25 minutes and you'll need a quiet room and a working mic."

### Words we use / avoid

| Use | Avoid |
| --- | --- |
| candidate | applicant (in UI), resource, profile |
| role | requisition, req, opening |
| stage | step, bucket |
| take-home | homework, test |
| advance / move to | push, shortlist (as a verb for stages) |
| not moving forward | rejected (in candidate-facing copy) |
| AI interview | bot interview, robo-call |

## 6. India-first details

- Money: ₹ with Indian digit grouping (₹18,50,000); "LPA" for annual CTC in recruiter views.
- Phone defaults to +91. Dates read "12 Dec 2026"; show "IST" when the viewer's time zone differs.
- Notice period, current CTC and expected CTC are standard candidate fields.
