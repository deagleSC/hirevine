# Hirevine MVP product spec

Last updated Dec 29, 2026. Source of truth: [Claude Doc](https://claude.ai/artifact/6AwxjV18T2oXCAJxLUxy8Z); this file is an exported copy. Engineering design: [hirevine-mvp-engineering-design.md](../engineering/hirevine-mvp-engineering-design.md).

## Overview

Hirevine turns a pasted job description into a working hiring pipeline in one chat, runs candidates through it with AI, and leaves every decision to the hiring manager. It is live, and the MVP is under way.

**Phases.** Hirevine is at the demo stage, and two phases follow it. The **demo** is built and live: the full loop from JD to outcome, plus contact support, invites and password resets sent by an admin. The **MVP** is a closed pilot with real managers and candidates. Its product work is built (organisations, reports, observability, site analytics and the new design); trials, compliance basics, alerts and the pilot are left. **Beyond MVP** is everything later, including a domain and every email, the public launch and the move to AWS. Items that belong to the MVP or later are marked; everything else is in the demo. The [roadmap](hirevine-roadmap.md) has the order.

**First market.** Indian startups and SMEs hiring English-language white-collar roles, on a free plan with 2 listings per workspace. Paid plans come later.

**Problem.** Recruiters spend most of a hire on screening work: reading resumes, setting assignments, chasing assessments and running first-round calls. Existing tools automate pieces, but the recruiter still stitches them together by hand.

**Product in one line.** Paste a JD into an agentic chat, get a customisable pipeline (resume analysis, take-home, online assessment, AI interview, outcome), adjust it by talking to it, publish the listing, and receive a ranked, evidence-backed report for every candidate.

**Principles**

- AI recommends, people decide. No candidate is rejected by the AI alone.
- Every AI score cites its evidence (a resume line, an answer, a submission excerpt).
- Candidates never pay and always get an outcome.
- Small teams can run real hiring for free; usage limits keep AI cost bounded.

**MVP success metrics (measured with pilot customers in the MVP)**

| Metric | Target |
| --- | --- |
| JD to published pipeline | under 5 minutes median |
| Pipeline edits by chat applied correctly | 90% or more on the eval set |
| Candidates who start a stage and finish it | 70% or more |
| Manager agreement with AI shortlist (top 5) | 80% or more |
| Bias audit: score change under name or gender swaps | within re-run noise |
| Free-plan managers who publish a listing | 40% or more |

## Market and competition

Every single stage Hirevine offers already has competitors, and at least two products give away a full AI screening suite. Hirevine's gap is the connected pipeline: one chat turns a JD into a multi-stage process where each stage builds on the last, every score cites its evidence, and every candidate gets an outcome. The target is Indian startups and SMEs hiring white-collar roles without a recruiting team.

| Product | Base | Covers | AI interview | Pricing as published |
| --- | --- | --- | --- | --- |
| [Naukri RMS + AI REX](https://www.naukri.com/blog/introducing-ai-rex-naukris-agentic-ai-talent-sourcing-platform/) | India | Sourcing from Naukri's database, JD and pre-screen question drafting, WhatsApp outreach, screening, scheduling | Not stated (scheduling only) | Not published; 50 AI REX CVs per requirement |
| [HackerEarth](https://www.hackerearth.com/recruit/pricing-interview-agent) | India, US | Coding assessments, proctoring, AI interview agent | Yes, technical | Not published |
| [iMocha](https://www.tankhapay.com/blog/best-ai-recruitment-software-india/) | India | Skills assessments, video and coding interviews, proctoring | Video | About ₹6,000 to 30,000 a month (third-party estimate) |
| [HirePro](https://www.tankhapay.com/blog/best-ai-recruitment-software-india/) | India | Phone-based AI screening, video interviews, regional languages | Phone and video | About ₹4,000 to 15,000 a month (third-party estimate) |
| [TheHireHub.AI](https://www.thehirehub.ai/blog/ai-interview-platforms-india) | India | AI video scoring, conversational screening, ATS, Naukri sync, Hindi and 8 regional languages | Video | About ₹8,000 to 50,000 a month (third-party estimate) |
| [Talview](https://www.thehirehub.ai/blog/ai-interview-platforms-india) | India-founded | Proctoring, automated interviews, 100+ ATS integrations | Video | Quote; about $25,000 a year per Capterra |
| [Hyring](https://hyring.com/) | US entity, India-focused | ATS, resume screener, AI video and phone interviewer, coding interviewer, job portal | Video and phone | Free to start |
| [Flowmingo](https://flowmingo.ai/) | Not stated | CV evaluation, AI video interviewer, tests, coding, work showcase, role-play, ATS, job posting | Video | Claims the full suite is free forever |
| [InterviewFlowAI](https://www.metaview.ai/resources/blog/ai-hiring-tools) | Global | Resume screening, AI video and phone interviews, assessments | Video and phone | From $59 a month, credit-based |
| [Ezra](https://www.tankhapay.com/blog/best-ai-recruitment-software-india/) | Global | AI voice interviews, structured questions, cheating detection | Voice | From $250 a month for 50 interviews |

ATS products (Zoho Recruit, Keka, Darwinbox, Manatal) and enterprise suites (HireVue, Eightfold, Mercer Mettl, SHL) sit beside these; they track or assess candidates but don't build a pipeline from a JD.

**Where Hirevine is different**

- **JD to full pipeline in one chat, edited by talking.** The closest anyone gets is drafting a JD and screening questions (AI REX) or one assessment from a JD. None of the products above generates and conversationally edits a multi-stage pipeline.
- **Stages build on each other.** The AI interview asks about this candidate's resume, take-home and OA answers. Elsewhere, each stage is a separate test with its own score.
- **Take-home review.** None of the India platforms above lists AI review of take-home assignments (Flowmingo's work showcase is the closest).
- **Evidence, not just scores.** Each criterion quotes the resume line, submission or answer behind it, and the report gives both an absolute and a relative score.
- **An outcome for every candidate**, with feedback, released together. Candidates get closure rather than silence.
- **Self-serve and free for 2 real listings**, with no sales call. Most India players above are quote-based.

**Where it is not different (risks)**

- **AI interviews and resume screening are commoditised**, and Flowmingo and Hyring are free to start. Free alone is not a moat; the connected pipeline has to be visibly better.
- **Candidate supply belongs to Naukri and LinkedIn.** A new job board starts empty, so share links that managers post on LinkedIn, Naukri and WhatsApp are the main way candidates arrive; the board is secondary at launch.
- **Volume and non-tech hiring in India needs Hindi, regional languages and WhatsApp.** Hirevine starts with English-language white-collar roles at startups (engineering, product, design, operations, sales), where take-homes and deeper interviews matter most.

**Positioning:** the hiring team a 10 to 200 person Indian startup doesn't have. Paste a JD, and Hirevine runs a fair, evidence-backed process to a shortlist, free for your first two roles.

## Users and roles

Three roles exist at MVP, each with its own app. Hiring teams join by invitation, as an organisation with its own admins and members (built Dec 25, 2026). An admin does everything a member does, and also invites and removes people, changes roles and renames the organisation. Candidates sign up themselves. Elsewhere in this spec, a workspace is an organisation.

| Role | Who | Can do | Pays |
| --- | --- | --- | --- |
| Hiring manager | Recruiter or founder hiring for a role | Create listings by chat, edit pipelines, review candidates, override stage results, close listings, send outcome messages, see analytics | Free plan (2 listings) |
| Candidate | Job seeker | Browse public listings, apply with a resume, complete stages they are invited to, see their final outcome and feedback | Never |
| Platform admin | Hirevine staff | Manage users and workspaces, adjust plan limits, moderate listings, watch AI usage and failed jobs, view the audit log | n/a |

One person cannot be both a manager and a candidate on the same login at MVP. A manager who wants to apply elsewhere uses a separate candidate account.

## India launch

The first customers are expected to be Indian startups and SMEs, so the MVP is built for Indian hiring norms first; other markets come later.

- **Customers:** founders, hiring managers and solo recruiters at 10 to 200 person companies, hiring English-language white-collar roles.
- **Application fields Indian recruiters screen on:** current CTC and expected CTC (in ₹ lakhs per annum), notice period (immediate, 15, 30, 60 or 90 days), current city and willingness to relocate. Managers can mark any of these as a knockout, applied by the manager, not the AI.
- **Candidates are mostly on phones.** The candidate app, OA and interview must work on mid-range Android phones over 4G. The interview needs a device and connection check before it starts.
- **Accents.** Speech recognition and scoring are tested on Indian English accents; scoring ignores accent and fluency unless the role requires spoken English.
- **Time and money:** dates and deadlines in IST by default; amounts in ₹.
- **Data stays in India:** database, storage, backend and voice processing hosted in an Indian region (Mumbai) where the provider offers one.
- **Law:** the Digital Personal Data Protection Act applies (see compliance below). US and EU rules matter only when Hirevine serves those markets.
- **Later for India:** WhatsApp notifications, phone-number sign-in, Hindi and regional languages, payments in ₹.

## In scope for MVP

The demo covers the full loop from JD to outcome for one manager, plus the free plan's limits, admin, in-app notifications, contact support and invites. The MVP adds the items under **MVP additions** below.

**Hiring manager app**

- Agentic chat: paste a JD or attach it as a PDF or Word file, get a draft listing (title, location, seniority, summary) and a draft pipeline with the five default nodes.
- Conversational edits: "drop the take-home", "make the OA 45 minutes", "interview should probe system design". Each edit shows a diff of the pipeline before it is applied, and can be undone after.
- Manual edits to the same pipeline in a form view; chat and form stay in sync.
- A listing changes only while it's a draft, by chat or by hand. Publishing opens the listing's details page, read-only, with no chat.
- Publish, pause and close a listing. Once published, the listing and its pipeline don't change, so every candidate goes through the pipeline they applied to. To hire with a different pipeline, the manager starts a new listing.
- Home: what needs the manager first (candidates to decide on, outcomes to release), then every listing with its applicants.
- Candidate board per listing, searchable and sorted with people waiting on the manager first: stage, status, scores, flags, evidence, and actions (advance, reject, override score, add note). Each candidate has their own page with a tab per stage report.
- "Ask about candidates": a read-only chat, available beside the listing, the board and each candidate's page, that answers questions about the listing's pipeline (who is waiting on the manager, who scored highest, a summary). Names and contact details are replaced before the model sees them and linked back in the answer.
- Outcome step: AI-drafted shortlist message and rejection feedback per candidate, edited and approved by the manager, released at once.
- Analytics per listing and across the manager's listings, drawn with shadcn charts.
- Plan page: listings used out of the allowance, and applicants per listing against the cap.
- Team page, for the organisation's admins: invite people, change roles, send password links, remove people, rename the organisation.
- In-app notification centre: the bell shows the latest two, with a notifications page for the rest.

**Candidate app**

- Public job board with search (no filter panel at MVP); listing detail page; shareable listing links.
- Account, profile and resume upload (PDF or DOCX).
- Apply with consent to AI processing, plus the India-standard fields (CTC, notice period, city).
- Stage pages: take-home submission, timed OA, AI interview.
- Application tracker showing the current stage, the time left and how long each step takes, what happens next, and when to expect a decision.
- Final outcome and feedback after release.
- In-app notification centre.
- Data rights: download own data, delete account. Someone who wants to withdraw an application or their consent writes to support; there is no button for it.

**Admin app**

- Users and organisations, enquiries from hiring teams, listing quota overrides, listing moderation, AI usage and cost, failed jobs with retry, audit log.

**Marketing site**

- Landing, a contact form for hiring teams, pricing (the free plan, with paid plans marked as coming), privacy notice, AI use notice, terms.

**Support and onboarding (in the demo since Dec 24, 2026)**

- **Contact support** from the manager and candidate apps and the public site, with an inbox in the admin app for replies, notes and status. Replies show in the app; visitors get one by email, sent by hand until there is a domain.
- **Invites**, the only way to a hiring account. We invite an organisation's first admin, who invites the rest (see Plans and usage limits).
- **Password reset by an admin**, who sends a one-time link to the account's own address.

**MVP additions**

- **Compliance for real candidates:** plain-language privacy notice, AI use notice and consent texts (the closed pilot runs on these; a legal review comes before the public launch, beyond MVP); retention purge with 48 hours’ notice; a named grievance contact with a request queue in the admin app; a breach runbook.
- **Operations:** alerts on top of the Observability page, which already shows each vendor’s usage against its limits; tested backups and runbooks.
- **Pilot feedback:** in-app feedback from managers and a one-question survey for candidates after release; the success metrics above on an admin page.

**Email (beyond MVP)**

Everything that sends email needs a domain, which comes beyond MVP (decided Dec 24, 2026). Until then notifications are in-app only, and an admin sends a reset link to someone who forgot their password.

- **Account recovery:** password reset by an emailed link, and email verification at sign-up, for managers and candidates.
- **Email notifications:** candidates get stage invites with deadlines, 24-hour deadline reminders and outcome releases by email; managers get new applications and results ready for review. In-app notifications stay.

## Hiring pipeline

A pipeline is an ordered list of nodes that every candidate passes through. The chat generates the five defaults; the manager can remove, reorder (outcome stays last, resume analysis stays first) and configure them.

**Advancement rule (all nodes).** The AI scores each candidate and marks them *recommended to advance* or *recommended to stop* against a threshold the manager sets per node. The manager confirms in bulk ("advance all recommended", with each person named and removable) or one by one, moving straight to the next person who waits. Auto-advance can be switched on per node, but auto-reject cannot: stopping a candidate always takes a manager action. Candidates who are stopped still receive feedback at release.

| # | Node | Candidate does | AI does | Manager configures |
| --- | --- | --- | --- | --- |
| 1 | Resume analysis | Uploads resume when applying | Extracts structured profile, scores each JD criterion with quoted resume lines, writes a report with an absolute match score | Criteria and weights (drafted from the JD), threshold |
| 2 | Take-home assignment | Submits a public GitHub repo link or a document (PDF, DOCX, MD) before a deadline | Generates the brief from the JD; reviews the submission against a rubric and quotes it | Brief, rubric, deadline (days from invite), allowed submission types, threshold |
| 3 | Online assessment | Takes a timed test of MCQs and open-ended questions in one sitting | Generates questions from the JD; grades MCQs exactly and open answers against a rubric | Number and mix of questions, time limit, difficulty, window to start, threshold |
| 4 | AI interview | Joins a voice interview of fixed length | Asks questions grounded in the resume, take-home and OA answers plus manager context; scores answers with citations | Duration, focus areas, extra context for the interviewer, threshold |
| 5 | Outcome | Sees final decision and feedback after release | Writes the final report, ranks candidates, drafts shortlist and rejection messages | Who is shortlisted, message wording |

**Node rules**

- **Resume analysis** runs on apply. Contact details and names are redacted before the model sees the resume. Instructions hidden in a resume are flagged and ignored.
- **Take-home**: the deadline is per candidate, counted from the invite. The manager can say about how many hours it takes, and candidates see that beside the deadline. For GitHub links the commit at the deadline is pinned, so later pushes don't change what is graded. Private repos are rejected at submission with a clear message.
- **OA**: the timer runs on the server from the moment the candidate starts; answers autosave and the test submits itself at time-out. Each candidate gets questions drawn from a larger pool. No proctoring at MVP, so the OA weight should stay moderate.
- **AI interview**: the candidate is told it is an AI before starting and consents. It ends at the fixed duration even mid-question. Audio is transcribed and not stored. Manager context is checked for discriminatory instructions before use. It runs as a full-screen call: leaving the page, abusive language or stalling gets a spoken warning, the third of a kind ends the interview, and a minute of silence closes it. Warnings are shown to the hiring team and never change the score. An alternative for candidates who can't use voice, for example because of a disability, comes later as its own feature (decided Dec 23, 2026).
- **Outcome** happens when the manager closes the listing (see edge cases for candidates still mid-pipeline).

## Match scores

Every candidate gets two scores in the final report: an absolute score that measures fit to the role, and a relative score that places them among this listing's candidates.

**Absolute match score (0 to 100).** How well the candidate meets this listing's rubric, independent of other applicants.

- Each node produces a 0 to 100 score from rubric criteria, each criterion backed by cited evidence. Criteria without evidence score 0 and are flagged.
- The final absolute score is the weighted average of the nodes the candidate completed. Default weights: resume 25, take-home 25, OA 20, interview 30; the manager can change them.
- Nodes the candidate never reached are shown as "not reached" and excluded, with a coverage figure beside the score (for example "78, based on 2 of 4 stages").
- It is comparable across candidates of the same listing and pipeline version, not across listings.

**Relative match score.** Where the candidate stands among this listing's comparable candidates.

- The pool is candidates who completed the same set of nodes, so someone stopped at resume is not ranked against finalists.
- Shown as a rank and a percentile ("3 of 12, 83rd percentile"). For pools under 10, only the rank is shown, since a percentile is misleading at that size.
- It changes while the listing is open and is frozen when the listing closes.

**Who sees what.** Managers see both scores and every criterion. Candidates see their decision, feedback and the cited strengths and gaps, but not the relative score or other candidates' data.

## Plans and usage limits

The MVP has one plan, free, which allows 2 job listings per workspace. There are no credits, payments or paid plans; usage limits keep AI cost bounded instead.

**Free plan**

- 2 job listings per workspace, counted when a listing is first published. A closed listing still counts; drafts don't.
- Every node type, analytics and outcome messages are included.
- Up to 200 applicants per listing. When the cap is reached the listing stops taking applications and the manager is told.
- Candidates never pay and have no limits beyond the stages they are invited to.

**Platform guardrails (invisible unless hit)**

- A daily AI spend budget per workspace and for the whole platform. If it is hit, new AI work queues until the next day and candidates see "under review"; nothing already started is cut off.
- Rate limits on the builder chat, applications and interview starts.
- Admins can raise a workspace's listing quota or applicant cap by hand, with a reason, for pilot customers.

**Designed for, not built**

- **Paid plans** with more listings, higher caps and possibly team features. Payment provider to be chosen then (Razorpay is the likely choice for India).

**Invites from the admin panel (built).** An admin names an organisation, sets how many listings it may publish, and makes a single-use link for one email address. That person signs up through it as the organisation's first admin. An invite can start from an enquiry sent through the marketing site.

Listing allowances are recorded as entries in a grants history (free plan, admin override, invite link, later a purchase), so both features add a new source of grants rather than a new system.

## Admin panel, notifications and analytics

**Admin panel.** A separate app for platform staff; every admin action is written to an audit log with actor, target, reason and time.

| Area | Admin can |
| --- | --- |
| Users and organisations | Search, view, suspend and reinstate; see an organisation's people, plan usage and listings |
| Enquiries | Read messages from hiring teams, kept apart from support; add notes, set a status, and invite them |
| Plan limits | Raise a workspace's listing quota or applicant cap with a reason; see its grants history |
| Listings | Unpublish or remove listings that break the content policy (scams, discriminatory requirements) |
| AI usage | Model calls, tokens, voice minutes and cost per day, per workspace and per node type; daily budgets |
| Jobs | See failed or stuck background jobs and retry them |
| Audit log | Read-only list of admin and system actions |
| Support | Read and answer requests from managers, candidates and visitors; add notes, resolve and open again |
| Password reset | Make a one-time link, with a reason, for someone who can't sign in; the admin sends it to the account's own address |
| Invites | Create a single-use link that starts an organisation with a set number of listings; see which were used; cancel one |

Admins cannot read candidates' resumes or answers by default. Opening one requires a stated reason and is logged.

**Notifications.** A bell with an unread count in each app showing the latest two, a notifications page, and a per-event link to the relevant page; opening a notification marks it read. Routine manager events (new applications, withdrawals, hand-ins, stage scores) roll up per listing into one unread notification with a count, so a busy listing doesn't flood the bell. The demo and the MVP are in-app only. Beyond MVP, once there is a domain, every candidate event below is also emailed, as are a manager’s new applications and results ready for review. WhatsApp is out of scope.

| Recipient | Event |
| --- | --- |
| Manager | Pipeline generated; new application; stage results ready for review; candidate submitted take-home; listing reached its applicant cap; AI work delayed by the daily budget; job failed after retries; support replied |
| Candidate | Application received; invited to next stage, with its deadline; deadline in 24 hours; stage submitted; outcome released; support replied |

**Manager analytics.** Per listing and across listings:

- Funnel: applied, then reached and completed each node, then shortlisted.
- Drop-off and completion rate per node; median time in each node.
- Score distributions per node and for the final absolute score.
- Agreement between AI recommendation and the manager's decision.
- Applicants per listing against the cap.
- Fairness view: pass rates per node, for managers to spot a node that filters unevenly (no protected data is collected, so this is a prompt to review, not a demographic report).

**Reports.** For a period of up to a year, for every listing or some: hiring summary, pipeline and speed, assessment quality, AI decision record and usage. Saved with the numbers of that day, exported as CSV or PDF. [What each one counts](../engineering/organisation-reports.md).

## Out of scope

These are deliberately left out of the demo and the MVP, and come beyond MVP; the data model leaves room for each.

| Item | Planned for | What the MVP does instead |
| --- | --- | --- |
| Email: password reset, verification and notifications | With a domain | In-app notifications; an admin sends password reset links |
| Paid plans and payments (likely Razorpay) | Later | Free plan with 2 listings |
| WhatsApp notifications | Later | In-app notifications |
| Phone-number sign-in | Later | Email and password sign-in |
| Google sign-in, MFA and SSO | With the move to AWS (Cognito) | Email and password; a user who forgets their password contacts support and gets a reset link |
| Custom roles, one person in several organisations | Later | Fixed roles; one organisation per person |
| Candidate analytics, preparation, paid candidate plan | Later | Candidates use everything free |
| OA proctoring | Later | Server timer, question pools, moderate weight |
| Other take-home types (live coding, file bundles, private repos) | Later | Public GitHub link or a document |
| ATS and job-board integrations (Naukri, LinkedIn), calendar scheduling | Later | Share links managers post themselves |
| Human interviews inside the product | Later | Manager contacts shortlisted candidates outside the product |
| Hindi and regional languages | Later | English only, tested on Indian English accents |
| Native mobile apps | Later | Responsive web that works on mid-range Android over 4G |
| Job board filter panel (location, seniority, work mode, salary) | Later | Search box only |
| MCP server so managers’ own AI assistants (Claude, ChatGPT and others) can read and draft in Hirevine | Beyond MVP, when pilots ask | Managers use the app; Hirevine’s agent tools are built so they can be exposed over MCP later |
| Company knowledge base: upload question banks, policies, competency frameworks and past briefs so generated pipelines, questions and interview plans are based on them | Later | AI generates content from the JD and the manager's chat instructions; the manager edits drafts by hand |

## Edge cases

Each case lists the expected behaviour; these become acceptance tests.

**Pipeline and listing**

| Case | Behaviour |
| --- | --- |
| Pasted text is not a JD (a resume, a joke, an empty paste) | Chat asks for a JD; nothing is created |
| JD contains discriminatory requirements (age, gender, nationality, "native speaker") | Chat flags the line and suggests neutral wording; publish is blocked until the manager edits or confirms a legitimate requirement |
| Chat edit is ambiguous ("make it harder") | Chat asks which node, or proposes a diff and waits for approval |
| Chat edit would remove every node except outcome | Refused; resume analysis is required |
| Pipeline edited after publish | Refused: a published listing is read-only (409 `listing_published`, or `listing_locked` once candidates have applied); the page shows why and suggests a new listing |
| Manager deletes a node some candidates are inside | Those candidates finish the node; it is removed for everyone else |
| Listing closed while candidates are mid-pipeline | Manager chooses: wait for in-progress stages to finish (default, with a cut-off date) or stop now; stopped candidates are marked "not completed" and still get feedback |
| Listing closed with no applicants | Closes; no outcome step |
| Free manager tries to publish a third listing | Blocked with a message that the free plan allows 2 listings and a contact link; the draft is kept |

**Candidates**

| Case | Behaviour |
| --- | --- |
| Applies twice to the same listing | Second attempt shows the existing application |
| Resume is scanned, image-only, password-protected or over 10 MB | Rejected at upload with the reason; text extraction from images is not attempted at MVP |
| Resume has hidden instructions or keyword stuffing | Lines flagged and ignored as evidence; manager sees the flag |
| Resume not in English | Accepted, analysed as is, flagged as "lower confidence" |
| Withdraws mid-pipeline | Removed from ranking; data kept per retention policy |
| Misses a take-home deadline | Marked "missed"; manager can grant one extension per candidate |
| GitHub link private, missing or not a repo | Rejected at submission with the reason; candidate can resubmit until the deadline |
| Repo contains prompts aimed at the grader | Treated as untrusted content; flagged; does not raise the score |
| Closes the tab or loses connection during the OA | Timer keeps running; answers saved so far count; candidate can rejoin until time is up |
| Loses connection during the AI interview | Can rejoin within the fixed duration; time lost is not refunded; a second drop ends the interview and the manager is told |
| Browser has no microphone permission | Interview cannot start; troubleshooting shown; deadline unchanged |
| Candidate asks the AI interviewer for the answers or tries to steer it | Interviewer declines and moves on; attempt noted in the transcript |
| Requests account deletion during an open listing | Application withdrawn and personal data deleted; manager sees "withdrawn" with no details |
| Connection too weak for a voice interview (device check fails) | Interview not started, so no time is used; tips shown; candidate can try again until the deadline |
| Candidate leaves CTC or notice period blank | Allowed unless the manager made that field required; never used by the AI in scoring |

**Limits and system**

| Case | Behaviour |
| --- | --- |
| Listing reaches 200 applicants | Applications close with a clear message; manager notified; admin can raise the cap |
| Daily AI budget reached | New AI work queues to the next day; stages already started finish; manager notified |
| Model provider down | Jobs retry with backoff, then fall back to the backup model; the interview pauses with "busy, try again" and saves progress |
| AI score lacks evidence | Criterion scores 0 with a visible flag; manager can rescore by hand |
| Manager overrides an AI result | Override stored with the original score and the manager's note; both appear in the audit trail |
| Duplicate background events | Processed once; no duplicate scores or notifications |
| Candidate enters CTC in rupees instead of lakhs | Values above 1,000 are read as rupees and converted, with a confirmation |

**Accounts and email**

Cases that send an email apply once there is a domain, beyond MVP.

| Case | Behaviour |
| --- | --- |
| Password reset link used twice or after 30 minutes (24 hours when an admin sends it) | Refused with a prompt to request a new link |
| Reset requested for an email with no account | Same confirmation message as for a real account, so accounts can’t be discovered |
| Password reset completed | Other sessions are signed out; the user gets an email saying the password changed |
| User doesn’t verify their email | They can sign in and finish what they started; a banner asks them to verify, and publishing a listing or applying waits until they do |
| Notification email bounces | Recorded against the address; the in-app notification still shows, and the user sees a banner to fix their email |
| Invite link opened a second time, after expiry, or by a different email | Refused with the reason; the email can't be changed, and an organisation is started once only |

## Fairness, privacy and compliance

India's Digital Personal Data Protection Act is the law the MVP must meet first; its main obligations apply from about May 2027, and building to them now avoids a retrofit. The fairness rules below go further than Indian law requires, because they are also what US and EU customers will need later. This is product guidance, not legal advice. The closed pilot runs on plain-language notices built to these rules; a freelance lawyer familiar with the DPDP Act should review the notices and consent texts once before the public launch, which is beyond MVP ([roadmap](hirevine-roadmap.md#mvp-to-beyond)).

**Product requirements**

- **Human decision.** No candidate is stopped or rejected without a manager action (see the advancement rule).
- **Notice and consent.** A clear, standalone notice before applying says what data is collected, which stages use AI, the purpose, and how to withdraw consent or complain. Consent is explicit, versioned and stored, with a separate consent for the voice interview. Withdrawing should be as easy as giving it: today it goes through support, and a lawyer reviews that beyond MVP, before the public launch.
- **Disclosure.** The interviewer says it is an AI.
- **Explanation.** Every score shows its cited evidence; stopped candidates get plain-language feedback and a way to ask for human review.
- **Minimisation.** Names, photos, contact details, age, gender, caste, religion and similar signals are redacted before any model call. CTC and notice period are shown to the manager but never sent to scoring models. Interview audio is not stored.
- **Accessibility.** The alternative to a voice interview for candidates who can't use voice is still to be designed (moved out of the MVP on Dec 23, 2026). It has to exist before the public launch, in line with India's Rights of Persons with Disabilities Act.
- **Bias testing.** Each scoring node has name-swap and gender-signal evals (including Indian names across regions and communities) that must stay within re-run noise, rerun on every prompt or model change.
- **Manager inputs.** JDs and interviewer context are checked for discriminatory requirements, such as age limits, gender or "native speaker".
- **Data rights.** Candidates can access, correct, export and delete their data, and withdraw consent, by writing to support. A named grievance contact answers complaints.
- **Breaches.** An incident runbook covers notifying affected people and the Data Protection Board promptly, as the Rules require.

**Laws this design is shaped by**

| Law | Applies when | Key duties for Hirevine | Status |
| --- | --- | --- | --- |
| [DPDP Act 2023 and DPDP Rules 2025](https://www.scconline.com/blog/post/2025/12/26/digital-personal-data-protection-rules-2025-key-highlights/) | All Indian users (launch market) | Notice, consent and withdrawal; erase data once its purpose is served, with 48 hours' notice; keep processing logs at least 1 year; breach reporting; grievance redress | Rules notified 14 Nov 2025; most duties apply 18 months later (about May 2027) |
| Rights of Persons with Disabilities Act 2016 | Indian candidates | Reasonable accommodation, so no candidate is excluded by the voice-only format | In force |
| [EU AI Act](https://www.gibsondunn.com/eu-ai-act-omnibus-agreement) and GDPR | Only if EU candidates or customers | Recruitment AI is high-risk; AI disclosure; no solely automated decisions | High-risk duties from 2 Dec 2027 under the omnibus deal |
| [Colorado ADMT Act](https://www.gtlaw.com/en/insights/2026/5/colorado-repeals-and-replaces-the-colorado-ai-act), NYC Local Law 144 and similar US rules | Only if US candidates | Notice, adverse-outcome explanation, human review, bias audits | Colorado from 1 Jan 2027 |

**Retention.** Candidate personal data is erased 6 months after the listing closes, with 48 hours' notice to the candidate, unless they keep their account active for other applications. Processing logs are kept 1 year. Decision records (scores, evidence references, versions, decision) are kept only in de-identified form after erasure. Candidates can delete earlier at any time.

## Open questions

Each question has a default this spec already assumes; change the default and the spec follows.

| Question | Assumed default |
| --- | --- |
| Free plan: 2 listings ever, or 2 open at a time? | 2 ever, counted on first publish |
| Applicant cap per free listing | 200 |
| Can admins raise a workspace's quota by hand? | Yes, with a reason |
| How do candidates learn of a new stage or deadline? | In-app in the demo and the MVP; email beyond MVP; bring the domain and email forward if completion stays low |
| How many pilot customers at first? | 3 to 5 startups, onboarded by invite |
| Is take-home review done by AI, by the manager, or both? | AI drafts a score with quotes; manager can override |
| Is the AI interview real-time conversation or turn-based? | Real-time voice on LiveKit |
| Interview length options | 15, 20 or 30 minutes |
| Can candidates see their absolute score? | No; they see decision, feedback and cited strengths and gaps |
| Can a listing be reopened after close? | No; duplicate it (which uses a listing) |
| Which roles at launch? | English-language white-collar roles; no volume or blue-collar hiring yet |
| Content policy for public listings | A short policy page, enforced by admin moderation |
