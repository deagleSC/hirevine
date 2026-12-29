# Hirevine brand kit

Hirevine helps Indian companies hire for the work, not the résumé: a job description becomes pipeline stages, take-homes, assessments and AI voice interviews. The brand is clear, calm and fair. This kit covers the logo, colour, type, look and motion, voice and India-first conventions; build details are in the companion *Hirevine design system*.

## 1. Logo

- The mark is a white sprout (a stem with two leaves) on an orange (#DF6035, the `brand` colour) rounded square: `logos/hirevine-mark.svg`. A single-colour version (`hirevine-mark-ink.svg`) is for one-colour print.
- The wordmark is "Hirevine", with a capital H, set in Outfit SemiBold and outlined to paths, so it doesn't depend on any installed font. The name is written **Hirevine**, with a capital H, everywhere in text: product UI, marketing, emails and docs. Where it is live text next to the mark, set it in Outfit Bold. Always one word. File names, package names, URLs and code identifiers stay lowercase (`hirevine-mark.svg`, `@hirevine/ui`).
- Lockups: `hirevine-lockup.svg` on light backgrounds, `hirevine-lockup-reversed.svg` on dark. Minimum sizes: mark 16px, lockup 96px wide. Leave clear space of about a quarter of the mark's width.
- Don't recolour, outline, stretch or add effects to the logo.
- This is a first-pass direction; have a designer refine it before printing anything.

### Files

- `hirevine-mark.svg`: app icon and favicon. White sprout on brand orange (#DF6035). The tile is the same orange in both themes, so the mark doesn't shift between light and dark.
- `hirevine-mark-ink.svg`: single-colour version, light sprout on near-black (#1A1A1A).
- `hirevine-sprout.svg`: the sprout alone in orange. For loaders and the AI avatar only, never as the logo.
- `hirevine-lockup.svg`: mark + wordmark with near-black text (#1A1A1A), for light backgrounds.
- `hirevine-lockup-reversed.svg`: same with light text (#FAFAFA), for dark backgrounds.
- `hirevine-wordmark.svg`: wordmark alone in near-black (#1A1A1A).

### App icons

Every app has the same set in its `public` folder, drawn from `hirevine-mark.svg`. After the mark changes, run `pnpm icons`; don't edit them by hand.

- `favicon.svg` and `favicon.ico` (16, 32 and 48px): the browser tab.
- `apple-touch-icon.png` (180px): an iPhone's home screen. The orange fills the square, because the phone rounds the corners.
- `icon-192.png`, `icon-512.png` and `icon-maskable-512.png`: Android and installed apps, through the web manifest. The maskable one has a smaller sprout, so a round cut never touches it.
- The manifest's colours are the dark page background, #1A1A1A.

Fills are fixed (an `<img>` can't inherit `currentColor`), so pick the file that matches the background.

## 2. Brand colour

Hirevine uses the **Astro Vista** theme from tweakcn.

- **Hirevine orange** is #DF6035, in the logo, on main buttons and for progress, with white text, the same in light and dark. Text links use a shade of it that reads as text: darker in light, lighter in dark. #E05D38 is used for focus rings. White on #DF6035 is 3.6:1, so keep it to buttons, badges and other short labels.
- **Navy** #2F4B79 marks what is selected, such as a filter or a period.
- **Neutrals.** Hirevine is **dark first**: near-black #1A1A1A with cards a step lighter and light grey text, with a light theme (cool grey #E8EBED, white cards, charcoal text) one click away: under User preferences, or the button in the header on the marketing site, sign-in screens and public job board. People's own choice always wins.
- **Yellow means your attention is needed**, and only that.
- **The AI gradient** (orange #DF6035, indigo #7C9CFF, sky #38BDF8) marks what AI made or suggests, and nothing else.
- **Notes** have a solid colour by type: blue explains, yellow needs attention, green is good news, red stops progress, indigo is about how AI is used. Hex values are in the design system's colour table.
- Charts use slate blue, orange, red-orange, amber and navy, in that order. The series in focus is orange.

## 3. Typography

- **Outfit** for everything: headlines, body text, buttons, tables and forms. Geometric, friendly and easy to read at small sizes. Bold with tight tracking for big headlines (-0.04em on marketing heroes), semibold for app headings.
- **Fira Code** for code, IDs and assessment answers.
- Both are open-source (SIL OFL).
- Sentence case everywhere. No all-caps labels.

## 4. Look and motion

- **Flat and quiet.** Cards have a thin border and a soft shadow, on a plain page. Not everything is a card.
- **Calm, without losing function.** Remove panels and decoration before removing information. The candidate site should feel like an application: a few pages in a top bar, and the main action always in reach at the foot.
- **Tagline:** "Every applicant assessed. Every decision explained." Sign-in and sign-up have their own two lines for each app.
- **Grounded in known data.** A core message, especially for hiring teams: every AI-driven stage works only from what is already known, the job description and rubric the team wrote and the applicant's own resume, work and answers. No web lookups, no guesses about the person, and every score cites its source. Never used: names, photos, gender, age, college tier, social profiles.
- **Marketing pages.** The home page says what Hirevine does beside a candidate card, its evidence and a "You decide" button. The hiring teams page has an animated diagram of how a listing, its applicants and the evidence connect. Both it and the jobseekers page show real product screenshots in laptop and phone frames with a few lines each. Copy says what the reader gets, in words anyone hiring or applying would use, and never claims what the product doesn't do. Links shared elsewhere show the logo with the product, without words.
- Motion is smooth and has a reason: content rises as it enters, product frames settle into place, score bars fill, the AI interviewer's orb pulses while it speaks. Each person can reduce it or switch it off.
- What is hard to reverse is **held, not clicked**: "Hold to remove member".
- Text links are orange with no underline, anywhere in the product or on the marketing site.

## 5. Iconography

- Lucide (`lucide-react`), shadcn's default, at its default 16px in controls.
- AI-generated things are marked with `Sparkles` and a word ("AI summary", "AI screened"). No emoji in product text.

## 6. Voice and tone

Hirevine sounds like dependable business software: professional, precise, courteous and fair. It respects the reader's time and never oversells.

### Core voice

- **Professional and plain.** Complete, short sentences in standard business English, no contractions in interface text, Indian English spelling ("organise", "programme" is fine but "program" for software). No jargon a candidate wouldn't use ("synergy", "talent acquisition funnel").
- **Courteous, not casual.** Address people by first name, thank candidates for their time, never use exclamation marks in product UI, never use emoji in system text.
- **Specific.** Numbers and evidence over adjectives: "Scored 82/100 on the take-home; strongest on API design" rather than "Great candidate!".
- **Fair.** Describe performance, never the person. AI judgements are suggestions with reasons, and say so.
- **Calm.** Errors explain what happened and what to do next, without blame or alarm.

### Who we talk to

| Audience | Tone | Example |
| --- | --- | --- |
| Recruiters and hiring managers | Efficient and precise | "12 candidates completed the assessment. 4 are at or above the threshold." |
| Candidates | Courteous, reassuring, transparent about what happens next | "Your take-home assignment has been submitted. Acme expects to share a decision by 5 Jan." |
| Candidates in an AI voice interview | Patient, encouraging, clear about being an AI | "I'm Hirevine's interview assistant. Take your time; you can ask me to repeat any question." |

### Writing rules

- **Sentence case** for every heading, button, tab and menu item: "Create listing", not "Create Listing".
- **Buttons start with a verb** and name the outcome: "Send invitation", "Advance to interview", "Submit assessment". Avoid "OK" and "Click here".
- **"You" for the reader, "we" sparingly** for Hirevine as a company. The AI refers to itself as "I" only inside conversations, never in system UI.
- **Name AI work honestly**: "Suggested by AI", "AI summary", "Draft rubric". Never "magic", "instantly", "our AI knows".
- **Numbers**: digits for all counts ("3 candidates"), Indian grouping for money (₹18,50,000), "LPA" for annual CTC in recruiter views, % without a space ("92%").
- **Dates and times**: "12 Dec 2026, 3:30 pm IST". Relative times under a week ("2 days ago"), absolute after.
- **Inclusive language**: "they" for unknown candidates; no age, gender, college-tier or caste proxies in generated text, and the AI must decline to infer them.
- **No filler**: delete "simply", "just", "please note that", "in order to".

### Patterns

**Empty states** say what will appear and offer the one next action.
"No applications yet. Applications appear here as candidates apply. Share the job link to begin." → [Copy link]

**Errors** say what happened, why if known, and what to do.
"The invitation could not be sent because the email address is incomplete. Check the address and try again."

**Destructive confirmations** name the thing and the consequence.
"Stop 6 candidates? Each is notified when outcomes are released. This action cannot be undone." → [Hold to stop 6 candidates]

**AI summaries** lead with the verdict, then evidence, then the uncertainty.
"Strong match for backend depth. Built a rate limiter with clear trade-offs (take-home, Q2). Less evidence on system design at scale; consider probing in the panel."

**AI suggestions** say what will change, in the recruiter's terms, and wait for them. The pipeline builder's card reads "Suggested change" with one line per change, such as "Online assessment: time limit (minutes) 30 → 45", then Apply and Discard. Nothing changes until the recruiter applies it.

**Bias flags** quote the line, name the trait, and ask for a reason rather than forbid.
"“Native English speaker” can screen people out for language. Say why the job needs it. Your reason is kept with the listing."

**Limits** name the limit, keep the work, and offer a way forward.
"The free plan allows 2 listings. Your draft is saved." → [Contact us]

**Candidate notifications** always say what happens next and when.
"Your interview with Acme is on 15 Dec at 11:00 am IST. It takes about 25 minutes and requires a quiet room and a working microphone."

### Words we use / avoid

| Use | Avoid |
| --- | --- |
| candidate | applicant (in UI), resource, profile |
| listing (hiring team), job (candidates) | role, requisition, posting |
| action required, awaiting your decision | needs you, your turn, waiting on you |
| submit | hand in |
| invitation | invite (as a noun) |
| stage | step, bucket |
| take-home | homework, test |
| advance / move to | push, shortlist (as a verb for stages) |
| not moving forward | rejected (in candidate-facing copy) |
| AI interview | bot interview, robo-call |

## 7. India-first details

- Money: ₹ with Indian digit grouping (₹18,50,000); "LPA" for annual CTC in recruiter views.
- Phone defaults to +91. Dates read "12 Dec 2026"; show "IST" when the viewer's time zone differs.
- Notice period, current CTC and expected CTC are standard candidate fields.
