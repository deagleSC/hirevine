# Hirevine design system

Hirevine is **shadcn/ui** (new-york style) with the **Astro Vista** theme from tweakcn at its defaults: an orange primary, neutral greys, navy for what is selected, Outfit for all text, and flat cards with a thin border and a soft shadow. Dark mode is the default. Use shadcn components, shadcn blocks, shadcn charts and Vercel AI Elements as they ship, and change only what this document lists. Anything not covered here follows shadcn defaults.

The design aim is a minimal, clean product that doesn't give up any function: fewer panels, fewer decorations, everything a person needs still one step away.

Every AI-driven stage is grounded in known data: the recruiter's job description and rubric, and the applicant's own resume, submitted work and answers. Nothing else goes in, and every score cites the line it came from. The UI shows this wherever AI output appears.

Brand matters (logo, voice, India-first copy) are in the companion *Hirevine brand kit*.

## 1. What differs from shadcn

1. **Astro Vista colours at their defaults.** `primary` is orange #DF6035 with white text in both themes, `secondary` is navy #2F4B79, `ring` is #E05D38. The page is a cool grey (#E8EBED) in light and near-black (#1A1A1A) in dark, with cards a step lighter. Full values are in `packages/ui/src/styles/globals.css`.
2. **Dark is the default theme** in every app and on the marketing site, whatever the computer prefers. It stays dark until someone chooses otherwise: Light, Dark or System under User preferences, or the light and dark button where nobody is signed in (section 7, Theme options).
3. **Status colours.** Soft pairs for badges: `success` (emerald), `warning` (amber), `info` (sky), `danger` (red), and `quiet` (grey) for finished states. `teal` and `rose` are for charts and marketing only.
4. **Note colours.** Notes have their own solid backgrounds, one for each type (section 7, Note).
5. **The AI gradient** marks what the AI made or suggests: orange to indigo to sky. `ai-edge` is a faint tint with the gradient as its border, for badges, notes and cards; `bg-ai-deep` is the filled version for a button, dark enough for white text.
6. **Links have their own orange** (`link`), darker in light and lighter in dark than `primary`, so they can be read as text.
7. **Fonts are Outfit and Fira Code.** Outfit for headings, body and controls; Fira Code for code, IDs and assessment answers.
8. **Radius is 0.5rem**: 6px on buttons and inputs, 12px on cards.
9. **Pages that are one list fill the screen** and scroll inside their card (section 4).
10. **Logo and voice** are Hirevine's own (see the Hirevine brand kit).

## 2. Colour

- Use the shadcn tokens through Tailwind classes: `bg-background`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `border`, `bg-muted`. Never hard-code colours: ESLint rejects raw colours (`text-red-600`, `bg-[#fff]`) and one-off text sizes (`text-[10px]`) in the apps and shared blocks. The marketing site follows the same rules.
- Orange means "act here": the main button, links, the selected checkbox, focus rings, progress. Keep one `default` (orange) button per screen. Links are orange text with no underline.
- **Navy (`secondary`) means selected:** the chosen filter, period or decision.
- Sidebar nav items stay in `sidebar-foreground`; the active item gets the `sidebar-accent` background, never orange text.
- **Status** goes on badges: `success` for good outcomes, `warning` for what needs attention soon, `info` for scheduled or in progress, `destructive` for errors. Always add a Lucide icon and a word, so colour is never the only signal.
- **What needs attention is yellow**, on notes and on "Awaiting your decision" in tables.
- **The AI gradient means AI** and nothing else. **Finished states** (Stopped, Withdrawn, Closed, Not selected) are grey (`muted` badge), so the people who need attention stand out.
- Put text in `{name}-foreground` on its `{name}` background (4.5:1 or better in both themes).
- **Charts** use `chart-1` to `chart-5`: slate blue, orange, red-orange, amber, navy. The series in focus is orange (`chart-2`); comparison series are slate blue.
- **One contrast exception.** White on `primary` is 3.6:1, under the 4.5:1 that WCAG AA asks of normal-size text. The design keeps Astro Vista's orange, so the accessibility checks (Storybook and `e2e/tests/accessibility.spec.ts`) leave out text on `bg-primary` and nothing else. Darkening `--primary` to #C94C1F (4.6:1) would end the exception.
- Dark mode is the default, and a person's own choice always wins (section 7, Theme options). Check every new screen in dark first, then in light.

### Colour tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--background` | `oklch(0.9383 0.0042 236.4993)` | `oklch(0.2178 0 0)` | Page background. |
| `--foreground` | `oklch(0.3211 0 0)` | `oklch(0.9219 0 0)` | Default text. |
| `--card` | `oklch(1 0 0)` | `oklch(0.2435 0 0)` | Cards, tables, panes. |
| `--popover` | `oklch(1 0 0)` | `oklch(0.2435 0 0)` | Menus, popovers, command palette. |
| `--primary` | `oklch(0.642 0.1691 38.5815)` | `oklch(0.642 0.1691 38.5815)` | Hirevine orange #DF6035: the main button, progress, active states. White text on it is 3.6:1 (see below). |
| `--primary-foreground` | `oklch(1 0 0)` | `oklch(1 0 0)` | White text on primary. |
| `--link` | `oklch(0.51 0.155 38.5)` | `oklch(0.72 0.15 42)` | Orange for text links. |
| `--secondary` | `oklch(0.4138 0.0846 259.8759)` | `oklch(0.3743 0.0726 258.5213)` | Navy #2F4B79: the chosen filter or option, secondary buttons, the reader's own chat bubbles. |
| `--secondary-foreground` | `oklch(1 0 0)` | `oklch(0.9219 0 0)` | Text on secondary. |
| `--muted` | `oklch(0.9846 0.0017 247.8389)` | `oklch(0.285 0 0)` | Quoted evidence, table headings, tracks. |
| `--muted-foreground` | `oklch(0.49 0.0234 264.3637)` | `oklch(0.685 0 0)` | Secondary text. |
| `--accent` | `oklch(0.9119 0.0222 243.8174)` | `oklch(0.338 0.0589 267.5867)` | Hover on ghost buttons, menu items and rows. |
| `--accent-foreground` | `oklch(0.3791 0.1378 265.5222)` | `oklch(0.8823 0.0571 254.1284)` | Text on accent. |
| `--destructive` | `oklch(0.54 0.2078 25.3313)` | `oklch(0.67 0.2 25.3313)` | Destructive buttons, errors, invalid fields. |
| `--border` | `oklch(0.8452 0 0)` | `oklch(0.329 0 0)` | Borders and dividers. |
| `--input` | `oklch(0.85 0.0029 264.542)` | `oklch(0.34 0 0)` | Input borders. |
| `--ring` | `oklch(0.6397 0.172 36.4421)` | `oklch(0.6397 0.172 36.4421)` | Focus ring, used as ring-ring/50 at 3px. |
| `--chart-1` | `oklch(0.6693 0.0706 248.923)` | `oklch(0.7124 0.0606 248.6896)` | Slate blue. Comparison series. |
| `--chart-2` | `oklch(0.6678 0.1546 41.62)` | `oklch(0.6678 0.1546 41.62)` | Orange. The series in focus. |
| `--chart-3` | `oklch(0.5957 0.1807 19.9763)` | `oklch(0.5957 0.1807 19.9763)` | Red-orange. |
| `--chart-4` | `oklch(0.7859 0.1342 83.6986)` | `oklch(0.7859 0.1342 83.6986)` | Amber. |
| `--chart-5` | `oklch(0.4227 0.0732 267.3899)` | `oklch(0.4227 0.0732 267.3899)` | Navy. |
| `--success` | `#d1fae5` | `#022c22` | Good outcomes. |
| `--success-foreground` | `#047857` | `#6ee7b7` | Text on success. |
| `--warning` | `#fef3c7` | `#451a03` | Needs attention soon. |
| `--warning-foreground` | `#b45309` | `#fcd34d` | Text on warning. |
| `--info` | `#e0f2fe` | `#082f49` | Scheduled, in progress, invited. |
| `--info-foreground` | `#0369a1` | `#7dd3fc` | Text on info. |
| `--danger-foreground` | `#a11616` | `#ffb0aa` | Text on danger, which shares the red note's background. |
| `--note-info` | `#E6F2FB` | `#12263A` | Note that explains. |
| `--note-warning` | `#FFF5CC` | `#33290C` | Note that needs attention. |
| `--note-success` | `#E3F6EC` | `#10291F` | Note with good news. |
| `--note-destructive` | `#FDEAEA` | `#371A1C` | Note that stops progress. |
| `--note-ai` | `#EEEFFC` | `#22223B` | Note about how AI is used. |
| `--ai-1` | `#DF6035` | `#DF6035` | AI gradient, start. |
| `--ai-2` | `#7C9CFF` | `#7C9CFF` | AI gradient, middle. |
| `--ai-3` | `#38BDF8` | `#38BDF8` | AI gradient, end. |
| `--teal` | `#ccfbf1` | `#042f2e` | Charts and marketing. |
| `--rose` | `#ffe4e6` | `#4c0519` | Charts and marketing. |
| `--sidebar` | `oklch(0.903 0.0046 258.3257)` | `oklch(0.2393 0 0)` | Sidebar background. |
| `--sidebar-accent` | `oklch(0.845 0.025 250)` | `oklch(0.321 0.045 267.5867)` | Hovered and active nav item. |

## 3. Typography

- Outfit (`--font-heading` and `--font-sans`) for everything: headings, body, buttons, tabs, labels, nav and big numbers. Fira Code (`--font-mono`) for code, IDs and assessment answers. Use `tabular-nums` for columns of numbers.
- **App screens use these roles**, defined in `globals.css`. Pick a role, not a size:

| Role | Size | Use |
| --- | --- | --- |
| `type-page` | 24px semibold | The page's name, at the top of its content. One per page |
| `type-bar` | 14px medium | The page's name in the top bar, beside the breadcrumb |
| `type-section` | 16px semibold | Section and drawer titles |
| `type-body` | 14px, relaxed | Text |
| `type-label` | 12px medium, muted | Labels and captions |
| `type-figure` | 30px bold, tabular | A number that is the point of its card |

  Quoted evidence has its own style (see *EvidenceLine*).
- Marketing and long-form pages use shadcn's typography recipes: `h1` text-4xl bold, `h2` text-3xl semibold, `h3` text-2xl semibold, `h4` text-xl semibold, `lead` text-xl muted, `p` leading-7, `small` text-sm medium. Component text is `text-sm`. Marketing headlines go up to 80px bold with tight tracking.
- Sentence case for titles, buttons, tabs and menu items.

| Style | Font | Size / line | Weight | Tracking | Use |
| --- | --- | --- | --- | --- | --- |
| `h1` | Outfit | 36px / 40px | 700 | -0.025em | shadcn h1: text-4xl font-bold tracking-tight in Outfit (marketing heroes go to 64px). One per page. |
| `h2` | Outfit | 30px / 36px | 600 | -0.025em | shadcn h2: text-3xl font-semibold tracking-tight. Page titles. |
| `h3` | Outfit | 24px / 32px | 600 | -0.025em | shadcn h3: text-2xl font-semibold tracking-tight. Sections. |
| `h4` | Outfit | 20px / 28px | 600 | -0.025em | shadcn h4: text-xl font-semibold tracking-tight. Sub-sections, dialog titles use text-lg. |
| `lead` | Outfit | 20px / 28px | 400 | 0 | shadcn lead: text-xl text-muted-foreground. Intro under a page or hero title. |
| `p` | Outfit | 16px / 28px | 400 | 0 | shadcn p: leading-7. Long-form text and AI responses. |
| `text-sm` | Outfit | 14px / 20px | 400 | 0 | Default component text (buttons, inputs, tables, menus). |
| `small` | Outfit | 14px / 14px | 500 | 0 | shadcn small / Label: text-sm font-medium leading-none. |
| `text-xs` | Outfit | 12px / 16px | 500 | 0 | Badges, timestamps, chart axes. |
| `code` | Fira Code | 14px / 20px | 400 | 0 | shadcn inline code (font-mono text-sm, bg-muted, rounded) and take-home code. |

Font stacks: `--font-heading: "Outfit", ui-sans-serif, system-ui, sans-serif`; `--font-sans: "Outfit", ui-sans-serif, system-ui, sans-serif`; `--font-mono: "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace`.

## 4. Layout, spacing, radius, shadows

- Tailwind spacing scale. Pages have 16px of padding on phones and 24px from `md`.
- **No max-width on recruiter pages.** Content fills the space next to the sidebar.
- **Two shells.** The hiring team and admin apps use the sidebar (`AppShell`). The candidate app has only a few pages, so they are links in a top bar (`TopShell`) and tabs at the foot of a phone. A timed task (`TaskShell`) has no navigation: its name, the time left and the way back.
- **The page's own head** (`PageHead`) is at the top of the content: name, badge, one line of context, and what you can do there.
- **Pages that are one list don't scroll; the list does.** With `full`, the page fits the screen, the card takes the height that is left, the table scrolls under a head that stays, and the pages of the list are under it (`TableCard`, `Table fill`, `TablePager`). `full="tall"` does this from `lg` up only, for pages with two cards side by side.
- **Actions stay in reach.** On a phone the page's main action is in a bar at the foot (`foot`, or `PageHead`'s actions). A candidate's page with one main action has the bar at every size.
- **Three breakpoints.** Desktop: full sidebar. Tablet: the sidebar collapses to its icon rail. Phone (below 768px): the sidebar and every other overlay open as a drawer from the bottom (see *Overlays on phones*).
- **Lists:** search sits on the left of the toolbar, filters and export on the right. Search waits until typing stops. Every list that can grow is paged, 25 rows at most.
- Candidate-facing pages must work at 360px wide on a mid-range Android phone over 4G, and every control there is at least 44px tall (set once in `apps/candidate/src/styles.css`).

| Spacing | Value | Use |
| --- | --- | --- |
| `space-1` | 4px | p-1 / gap-1 |
| `space-2` | 8px | p-2 / gap-2: inside buttons |
| `space-3` | 12px | p-3 / gap-3 |
| `space-4` | 16px | p-4 / gap-4: form fields, page padding on mobile |
| `space-6` | 24px | p-6 / gap-6: card padding and gap (shadcn Card) |
| `space-8` | 32px | p-8 / gap-8: between page sections |
| `space-12` | 48px | p-12: page header spacing |
| `space-16` | 64px | py-16: marketing sections (mobile) |
| `space-24` | 96px | py-24: marketing sections (desktop) |

| Radius | Value | Use |
| --- | --- | --- |
| `radius` | 0.5rem | Base --radius (8px). |
| `radius-sm` | 4px | Checkboxes, menu items. |
| `radius-md` | 6px | Buttons, inputs, badges. |
| `radius-lg` | 8px | Popovers, notes. |
| `radius-xl` | 12px | Cards, dialogs, prompt input. |

### Surfaces

All in `packages/ui/src/styles/globals.css`.

| Class | What it is | Use |
| --- | --- | --- |
| `panel` | A card: 1px border, card background, soft shadow | One thing worth a surface: a chart, a report, a form. `Card` is a panel |
| `rows` | One card divided by hairlines | A list of links or records: applications, notifications, requests |
| `ai-edge` | A faint tint with the AI gradient as its border | Something the AI made or suggests |

- **Not every part of a page is a card.** A titled part of a page is a `Section` or a `PaneSection` and sits on the page itself. Related figures share one `FigureStrip`.
- Never put a card in a card.

## 5. Icons, look and motion

- Lucide (`lucide-react`), shadcn's default, at its default 16px in controls.
- AI-generated things are marked with `Sparkles` and a word ("AI summary", "AI screened"). No emoji in product text.

- Calm and direct. Remove panels and decoration before removing information.
- **Marketing.** The home page says what Hirevine does ("Every applicant assessed. Every decision explained.") beside a candidate card with its scores, the evidence circling it and a "You decide" button. It is one screen: it follows the height of the window and has a one-line footer, so nothing scrolls until the window is smaller than a small phone. Phones and short tablets leave the card out. The hiring teams page has an animated diagram of how a listing, its applicants and the evidence connect: picking a stage stops it and shows that stage, and with reduced motion it is a still picture. The hiring teams and jobseekers pages show real product screenshots in laptop and phone frames.
- **Charts** are shadcn charts (Recharts): lines and areas for anything over time or spread over a range, a donut for the funnel, a radar for one period against another, a radial for a single percentage. Bars only where neither fits. One idea per chart, legends under the plot, tooltips on hover, and the numbers in a table beside it or for screen readers.
- **App motion has three durations:** 140 ms (hover, press), 240 ms (open, close, arrive), 380 ms (drawers, things that travel), eased with `cubic-bezier(0.2, 0, 0, 1)`; what rises or slides into place uses `--motion-spring`. It only shows what changed. Between pages the browser cross-fades the content while the nav marker slides to its new place (view transitions).
- **One file sets all of it:** `packages/ui/src/styles/motion.css` holds the durations, the easing, the distance, and one line for each transition. Set a transition to `0ms` to switch it off everywhere. A script that draws movement asks `motionDuration()` instead of writing a number.

  | Class | Where | Built into |
  | --- | --- | --- |
  | `motion-page` | A page's content, under a shell that stays | `AppShell`, `AuthLayout`, the public job board |
  | `motion-tab`, `motion-tab-line` | A tab's content; the line under the current page | `Tabs`, `PageTabs`, the phone's tab bar |
  | `motion-list` | Rows and cards, one after another up to the eighth | `Table`, `NeedsYou`; add it to a grid of cards |
  | `motion-panel` | A panel beside or below the page | The pipeline canvas's stage settings |
  | `motion-unfold`, `motion-fold` | A section that opens and closes | `Collapsible` |
  | `motion-change` | A stage or status that changed while you watched | `StageBadge`, `StageStatusBadge`, a stage added to the canvas |

  Pipeline stages also travel to their new places on the canvas. Storybook's Foundations/Motion shows each one.
- **Each person picks how much moves** under User preferences, and starts from their device's setting. **Full** is everything. **Reduced** moves nothing: things fade. **Off** makes every change instant. The choice is `data-motion` on `<html>`, set before the first paint; `motion-full:` in a class list applies only at Full.
- **The first page is simply there.** Pages start to arrive after the first click or key press, so motion never delays what someone came to read.
- Marketing motion uses the same settings file and follows the device. Sections fade in once as they are reached (`apps/marketing/components/arrive.tsx`). Only the hiring teams page's diagram and the home page's evidence repeat. The diagram runs while it is on screen and stops when someone picks a stage.
- Marketing type has its own roles: `type-hero`, `type-display`, `type-headline`, `type-feature`, `type-closing`, `type-lead` and `type-number`. They scale with the window.

## 6. Setup

### Install

```bash
npx shadcn@latest init        # style: new-york, base colour: Neutral
npx ai-elements@latest        # AI Elements into components/ai-elements
```

Put `components/ui`, `components/ai-elements` and `globals.css` in a shared package so the Vite microfrontends and the Next.js marketing site use the same copies.

### globals.css

`packages/ui/src/styles/globals.css` is the source of every token, for both themes; the table in section 2 lists them. It started from the tweakcn **Astro Vista** theme and adds the status, note and AI colours and the surface classes.

Every app wraps itself in `UiProvider` (`packages/ui/src/blocks/theme-provider.tsx`), which sets `defaultTheme="dark"` on next-themes and keeps `enableSystem` on so System works. Every page's head also runs the script in `packages/config/theme.js`, so the right theme is there before the first paint: the Vite apps get it from the `themeBeforePaint()` plugin, the marketing site from its root layout.

### Component edits

The shadcn components keep their props, behaviour and look. Beyond that:

- `button.tsx`: an `ai` variant with the AI gradient, for asking the AI; the `link` variant dims on hover and is never underlined.
- `badge.tsx`: `success`, `warning`, `info`, `muted`, `ai`, `teal`, `rose` variants.
- `alert.tsx`: `info`, `warning`, `success`, `destructive` and `ai` variants for notes, with the icon inside `AlertTitle`.
- `table.tsx`: `fill` makes the rows scroll under a head that stays.
- `hold-button.tsx` is Hirevine's own (section 7, HoldButton).

### Fonts

- Next.js: `next/font/google` with `Outfit` (variables `--font-sans` and `--font-heading`) and `Fira_Code` (variable `--font-mono`).
- Vite: `npm i @fontsource-variable/outfit @fontsource-variable/fira-code` and import them once in the shell, or use the copies in the design system's `fonts/` with the `@font-face` rules in `tokens.css`.

### Components and blocks

Install stock components and don't restyle them. If a component needs a change, change its props or composition, not its classes.

| Surface | Start from |
| --- | --- |
| App shell | `sidebar-07` |
| Recruiter home | "Your listings" and "Needs your attention" side by side, both the height of the screen and scrolling inside |
| A listing's pages | `PageTabs` under the top bar: Listing, Candidates, Analytics, Outcome, in that order on every page, with the status badge at the end |
| Sign-in / sign-up | `login-02` (full screen: logo panel left, form right; form only on tablet and mobile). Email and password only: remove the block's social sign-in buttons and the "Forgot your password?" link, since password reset waits for a sending domain. "Can't sign in? Contact support" sits under the form instead |
| Marketing landing | What Hirevine does, two ways in (hiring teams, jobseekers), and a candidate card with its evidence |
| Hiring teams and jobseekers pages | Hero, then product screenshots in laptop and phone frames with a few lines each, FAQ, closing line |
| Pipeline editor | React Flow (`@xyflow/react`) canvas with shadcn `Card` nodes |
| New listing | A centred composer under "Create a listing", with file attachment and three examples. Sending moves the composer to the bottom left, and the pipeline takes shape on the right while it's drafted |
| Listing editor | Chat on the left (2fr), `Tabs` for Pipeline, Details, Question pool and History on the right (3fr), Publish in the top bar. Below `lg` the chat fills the screen and "Pipeline and details" opens the tabs over it (a drawer on phones). The app sidebar folds to icons when any page of a listing opens; reopened, it stays open across that listing's pages. Once published, the chat goes away and the page shows the listing's tabs alone, read-only: no Add stage, no Remove or Apply, details as text, and a stage's settings open beside the canvas instead of below |
| Pagination | `TablePager`: "1 to 25 of 48" on the left, page number and two arrow buttons on the right. It stays when everything fits, so the total is always there |
| Candidate list | `table` with filter buttons above, then search and a sort select (see *Candidate board*) |
| Candidate screens | `TopShell`, with the main action in a bar at the foot (see *TopShell*) |
| Candidate home (Applications) | What needs the candidate first, then every application as rows |
| Cards that open something (jobs, applications) | The whole `Card` is the link: wrap it in one `Link` with a focus ring and a hover lift (background tint, larger shadow and a 2px rise, off under reduced motion). No separate "View" button or linked title inside it. Table rows that open a page work the same way |
| Apply: resume | `Upload resume` (outline, upload icon) and, when a resume is on file, `Use <file> (<date>)` (secondary, file icon) side by side, so both read as buttons |
| Callouts | `alert` with the note variants (see *Note*) |
| Empty states | `empty` with an `align` option (see *Empty*) |
| Analytics | shadcn charts (`chart`): area, radial, radar, line, pie (donut) |
| Forms and settings | `form`, `input`, `select`, `textarea`, `switch` |
| Confirmations | `alert-dialog` |
| Notifications | `sonner` |
| Pipeline board | `card` + `@dnd-kit/core` (check the registry directory for a kanban block first) |

### AI Elements

| Hirevine surface | Components |
| --- | --- |
| JD-to-pipeline assistant, "Ask about candidates" | `conversation`, `message`, `prompt-input`, with Hirevine's chat parts (see *Chat*) |
| Why a score was given | `reasoning`, `inline-citation`, `sources` |
| Generating stages, rubrics, questions | `tool`, `task`, `plan` |
| Approving AI actions before anything goes to a candidate | `confirmation` |
| Take-home code | `code-block` |
| Voice interview transcript | `conversation` + `message` |

Use the components' default styles. Install only what each surface needs: `npx ai-elements@latest add conversation message prompt-input`.


## 7. Components

### Button

shadcn `Button` with one extra variant, `ai`.

**Install:** `npx shadcn@latest add button`

- `default` (orange) for the one main action on a screen. Use `outline` or `secondary` for the rest, `ghost` for toolbar and icon buttons, `link` for inline navigation, `destructive` for reject or delete (always behind a confirmation dialog, and held: see *HoldButton*).
- **Text links are never underlined**, at rest or on hover: "How we use your data", "See how it works" and every other inline link. They are `text-primary` and dim slightly on hover. In `button.tsx`, remove `underline-offset-4 hover:underline` from the `link` variant and use `hover:opacity-80`; style plain `<a>` the same way (`text-link hover:opacity-80`). In `field.tsx`, links in a description follow the same rule. ESLint refuses an underline class.
- Sizes `default` (36px), `sm` (32px) in tables and toolbars, `icon` for icon-only buttons (add `aria-label`).
- Labels start with a verb, in sentence case: "Advance to interview", "Send invite". Bulk actions include the count.
- Consumer provides: `variant`, `size`, `children`, `asChild` for links, `disabled`.

### HoldButton

The last step of anything that is hard to reverse: remove a member, hide a listing, withdraw, stop candidates, end an interview (`packages/ui/src/components/hold-button.tsx`).

- Reads "Hold to remove member" and fills while it is held, for 0.9 seconds by pointer, Space or Enter. Letting go early does nothing. Assistive technology that sends a plain click acts at once.
- User preferences offers "Single press" instead, for people who find holding hard; the button then reads "Remove member".
- It sits in the confirmation dialog, after what will happen has been said. `ReasonDialog` uses it when `destructive`.

### User preferences

`/preferences` in every app, from the user menu (`PreferencesPanel`): theme, motion and how destructive actions are confirmed, each with a small live sample. The choices stay on the device.

### Badge

shadcn `Badge` with its own variants plus Hirevine's status and AI variants.

**Install:** `npx shadcn@latest add badge`, then add `success`, `warning`, `info`, `teal`, `rose` to `badgeVariants` as `bg-{name} text-{name}-foreground`, `muted` on `quiet`, and `ai` on `ai-edge`.

- **Status:** `success` (Advanced, Offer accepted), `warning` (Due soon, SLA at risk), `info` (Scheduled, Invited), `destructive` (errors, final rejection). Always with an icon and a word, so colour is never the only signal.
- `ai` marks AI. `muted` (grey) is for finished states.
- `default` (orange) only for "New" and counts that need attention; `outline` and `secondary` for plain labels.
- Candidate-facing copy says "Not moving forward", never "Rejected".
- Consumer provides: `variant`, optional icon, 1–3 words.

### Input

Stock shadcn `Input` + `Label`, composed with shadcn `Form` (react-hook-form + zod).

**Install:** `npx shadcn@latest add input label form`

- Always a visible label; placeholders show the format only ("18,50,000", "name@company.com").
- `FormDescription` for helper text, `FormMessage` for errors (shadcn turns the border `destructive` through `aria-invalid`). Validate on blur.
- India defaults: ₹ with Indian digit grouping for CTC, +91 for phone, notice period as a `Select` (Immediate, 15, 30, 60, 90 days).
- Consumer provides: field name, label, validation schema.

### Card

Stock shadcn `Card` (`CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent`, `CardFooter`).

**Install:** `npx shadcn@latest add card`

- It is a `panel`. Status goes in `CardAction` as a `Badge`; actions in `CardFooter`, main action last.
- AI-generated content uses the same card with an `ai` badge and a "Show evidence" action.
- Don't nest cards.
- Consumer provides: title, description, content, optional footer actions.

### Tabs

Stock shadcn `Tabs`.

**Install:** `npx shadcn@latest add tabs`

- Candidate profile sections (Overview, Take-home, Interview, Notes) and view toggles (Board / Table).
- One or two words per tab, sentence case. Put counts in the page, not the tab.
- Consumer provides: `value`/`onValueChange`, triggers, content panels.

### DataTable

The shadcn Data Table recipe (`Table` + TanStack Table), unchanged.

**Install:** `npx shadcn@latest add table checkbox dropdown-menu` and `@tanstack/react-table`.

- Candidate lists, submissions and roles. Toolbar above with search and faceted filters; pagination below at 25 rows, with arrow buttons only.
- On tablet and mobile, hide the least important columns rather than scrolling sideways.
- Numbers right-aligned with `tabular-nums`. CTC shows as LPA in tables.
- Row selection with checkboxes; a bulk-action bar shows the count ("2 selected").
- Consumer provides: column defs, data, selection state, empty state.

### SidebarShell

The app shell for every platform microfrontend: the shadcn `sidebar-07` block, unchanged.

**Install:** `npx shadcn@latest add sidebar-07`

- Header: workspace switcher with the Hirevine mark, then the New listing button. Groups: Hiring (Home, Listings, Candidates, Analytics) and Workspace (Notifications, Plan and usage, Settings). Footer: plan meter and the user menu (User preferences, Contact support, Sign out).
- Nav items use `sidebar-foreground`; the active one gets the `sidebar-accent` background. On tablet the sidebar is an icon rail; on a phone it is a drawer from the bottom.
- **One page name.** The top bar holds the breadcrumb and the page's place in it; the page's own head (`PageHead`, the only `h1`) is at the top of the content with its badge, a line of context and its actions. On phones the breadcrumb is a back arrow to the page above, and the actions move to a bar at the foot. The browser tab is named after the page (`title`, or `tabTitle` when the title alone is too general).
- Each MFE renders inside `SidebarInset`. For the recruiter home page, start from `dashboard-01`.
- Screens whose panels scroll on their own (New listing, the listing editor) pass `fill`: the inset becomes a full-height flex column with no page padding or page scroll.
- Consumer provides: nav items with Lucide icons and routes, active route, user, workspace, `fill`.

### ScoreCard

Rubric score for one stage: resume analysis now, then take-home, assessment and AI interview. Built from shadcn `Card`, `Progress` and `Badge` (`packages/ui/src/blocks/score-card.tsx`).

- Overall score out of 100 at the top, the stage's threshold under it.
- The `Recommendation` banner comes first (`packages/ui/src/blocks/recommendation.tsx`, in all four stage reports): "Advance this candidate" on `success` or "Do not advance this candidate" on `warning`, how far the score is from the threshold, and "The decision is yours" (or what was decided).
- One row per criterion: a check or open circle, the name, a "Must-have" badge where it applies, `score / max`, a thin `Progress` bar, then the verified quote as an `EvidenceLine` with its location ("Line 12"). No verified quote reads "No evidence found". The model's one-line rationale sits below in small muted text.
- AI scores carry an `ai` "AI scored" badge. When a person changes the score the badge becomes "Adjusted by your team" and the AI's score and the reason stay visible on the card.
- Flags (possible prompt injection, a missing must-have, a non-English resume) are `warning` badges with an icon above the criteria.
- Choosing a criterion calls `onSelectCriterion`, which the manager's candidate page uses to scroll the redacted resume to the quoted line and highlight it.
- Consumer provides: title, score (or null while scoring), threshold, recommendation, criteria, flags, override, an optional footer (the "Change score" button).

### StageBadge and StageStatusBadge

The stage a candidate is at and where it stands, wherever stages appear (job page, tracker, board, history). `packages/ui/src/blocks/stage-badge.tsx`.

- **Stage:** the stage's Lucide icon (`FileText`, `NotebookPen`, `Clock`, `MessagesSquare`, `Flag`) and its name. `short` gives "Resume", "Take-home", "Assessment", "Interview".
- **Status:** Invited and In progress (`info`), Scoring and Scored (`outline`), Scoring failed and Missed (`warning`), Advanced (`success`), Stopped and Withdrawn (`muted`), each with an icon.
- Candidates never see "Stopped": their tracker uses its own wording ("Action required", "Under review", "Completed", "Not started"), because a stop stays private until outcomes are released.

### EvidenceLine

The one memorable element: a quoted line from someone's real work, tied to the claim it supports (`packages/ui/src/blocks/evidence-line.tsx`).

- Orange rule on the left, muted surface, the quote, then its source ("Line 5"). With `href` or `onOpen` the source is a link to that line.
- It looks the same wherever a claim is made.

### Overlays on phones

Below 768px everything that opens over the page is a drawer from the bottom: dialogs, sheets, the sidebar, menus, pickers and popovers. `Dialog`, `Sheet`, `DropdownMenu`, `Popover` and `Select` do this themselves, so screens need nothing extra. The look is the `[data-drawer]` rules in `globals.css`; the behaviour is `packages/ui/src/components/drawer.tsx`.

- A grab bar, a 44px close button, and the dialog's main action pinned at the foot. Menu items and options are 44px tall.
- Closes by swiping the grab bar, tapping outside, Escape or the close button. The Android Back button closes it in browsers with `CloseWatcher`; elsewhere Back leaves the page.
- Dialogs and sheets ask "Discard your changes?" before closing on typed text, at every size. Cancel doesn't ask.
- Tooltips and hover cards are not overlays in this sense and stay as they are.

### Dates and times

One formatter, `@hirevine/ui/lib/format`, always in Indian time.

- Deadlines and records: `dateTime`, "23 Dec, 7:21 pm IST". Lists: `shortDate`, "23 Dec", with the year when it isn't this one. Public dates: `fullDate`.
- Recent events: `<TimeAgo>`, "5 min ago" to "6 days ago", then the date, with the exact time on hover.

### Feedback

- **Toast** (`sonner`) for something done. **Note** for something to know. **Field error** for something to fix. **Dialog** only for what can't be undone.

### Words

One name for one thing, from button to toast.

| Say | Not |
| --- | --- |
| Online assessment ("Assessment" when short) | OA, test, quiz |
| Threshold | Pass mark, cutoff, "against 60" |
| Advance / Stop | Pass, progress / reject, fail |
| Not selected (to the hiring team), "Your application was not successful" (to candidates) | Rejected |
| Listing (hiring team), job (candidates) | Posting, role |

### NotificationBell

The in-app notification centre in the top bar of the manager and candidate apps. Built on shadcn `Popover` (`packages/ui/src/blocks/notification-bell.tsx`); the data comes from `useNotifications` in `@hirevine/web-core/notifications`.

- A ghost icon button; unread count in a small primary badge (9+ above nine). Its label says the count ("Notifications, 2 unread").
- The popover is named by its "Notifications" heading and shows the latest two items, then "View all notifications", which opens the notifications page (`NotificationsScreen` in web-core: Mark all as read, Load more, an empty state). Each item is a link to where it happened (the candidate's page, the board, or the candidate's application), with title, one line of body and "12 min ago"; unread items are bold with an orange dot, and a rolled-up item shows its count in a secondary badge.
- Opening an item marks it read and closes the popover; "Mark all as read" marks the rest. When the live stream is down the header says "Updates every 30 seconds".
- Consumer provides: items, unread count, `onMarkAllRead`, `onOpen`, `Link`, `live`, `allHref`.

### Candidate board

The manager's table of everyone who applied to a listing (`apps/manager/src/routes/candidates.tsx`).

- Filters as ghost buttons with counts: All, Awaiting your decision, then each stage. Below them, search (name, email, city) and a sort select. The default order is "Awaiting your decision first": furthest stage first, then the highest score at that stage. 25 rows a page. Search, filter and sort live in the address, so going back keeps them.
- The primary action in the top bar is "Advance N recommended"; it goes away while rows are selected, so there is one orange button.
- The whole row is clickable and opens the candidate's page; the checkbox cell doesn't. Rows have a trailing chevron. No hover underlines in tables anywhere, and no Actions column: a row does one thing, open.
- Columns: checkbox, candidate (name, email below), stage, status, resume score, AI suggestion (`ai` with `Sparkles`), CTC in LPA (current → expected), notice period, applied date. A row that waits says "Awaiting your decision" and since when, in amber, under its status. CTC, notice and date hide on smaller screens; on phones the stage moves under the name.
- Selecting rows shows a toolbar with Stop (outline) and Advance (primary). Both confirm in a dialog that names everyone (see *Reviewing people*), says it can't be undone and requires a note for the audit trail. A toast then says who moved, where to and what they were told. Only candidates waiting on a decision can be selected: Advance shows for scored stages, Stop for scored, failed or missed ones, and neither at the outcome. Candidates who can't be moved are listed in a `warning` note with the reason.
- The candidate page (`/listings/$listingId/candidates/$applicationId?tab=`): a tab per stage the candidate reached plus "Answers and history", Advance and Stop in the header, and "2 of 5 awaiting your decision" with Previous and Next under it. A decision opens the next person who waits. The resume tab puts the score card beside the line-numbered resume as the AI saw it, with "N emails hidden" badges.
- "Ask about candidates" sits on the left of a published listing, its candidates and each candidate's page, with a draggable border like the listing editor's (28% to start, 24% to 45%). Closed, it leaves a slim strip on that edge with a `Sparkles` button. Whether it's open and how wide it is are remembered; it starts open from 1400px. Below 1280px a button in the bottom right corner (an icon on phones) opens it over the page, and it closes when a link in it is followed. It is one conversation across those pages.
- People in an answer are rows, not bullets: name (a link), current score and threshold, stage, status, "Awaiting your decision", and "View resume score details", which opens the strongest and the two weakest reasons with their evidence lines. Five rows show first. "Select these N in the table" picks everyone who is waiting on a decision; advancing or stopping them stays in the table.

### Reviewing people

The parts that take a manager from "someone is waiting" to a decision and on to the next person, in `packages/ui/src/blocks`. Stories: *Blocks/Reviewing people*.

- **`NeedsYou`** (home): what only the manager can move on, longest wait first: candidates to decide on, then finished listings to release. Rows in a card called "Needs your attention", each with a yellow icon and one button.
- **`PageTabs`** (`AppShell`'s `subheader`): links between the pages of one thing. They have addresses, so they are links with `aria-current`, not ARIA tabs. A count is always people waiting.
- **`QueueNav`** (`subheader`): where you are in a list of people, and who is before and after, by name.
- **`PeopleList`**: everyone an action touches, by name, with their stage and score. In a bulk decision each has a checkbox to leave them out; when closing or releasing a listing it is read-only. Never confirm an irreversible action with a number alone.
- **`ReasonPicker`**: the note for the audit trail, with reasons to tap above it. Reasons are facts from the evidence ("Scored 82, at or above the threshold of 60", "Strong evidence of PostgreSQL"), true of everyone in the decision, and none is chosen in advance. The text stays editable.

### Candidate tasks

Every state of an application answers "what now, and by when?". Parts in `packages/ui/src/blocks/task.tsx`; the words in `apps/candidate/src/lib/next.ts`. Stories: *Blocks/Candidate tasks*.

- **`TaskTime`:** the time left, then how long the work takes, then the exact time: "3 days left · about 4 hours of work, Due 26 Dec, 7:21 pm IST". Timed work says "30 minutes, timed", and its date is "Start by". Time left rounds down. The clock icon turns amber in the last 24 hours. A stage with no known length shows no length: never guess one.
- **`TaskSteps`:** what happens in a task before it starts, in three steps. Rules that can end the task go in one `warning` *Note* below them.
- **`StepBar`:** how far along an application is ("Step 2 of 5"). Gone once the decision is out.
- **Applications** opens with a yellow note for each task waiting on the candidate, nearest deadline first, then every application with a filter and pages.
- **An application** says whose turn it is, what happens next, and when to expect a decision: the date the hiring team set, that it is running late once the date passes, or plainly that they haven't given one. Its steps go away once the application is closed. Candidates can't withdraw from the app; someone who wants out writes to support.
- **The decision date** is set by the manager above the candidate table ("Set date"). It shows to everyone who applied until outcomes are released.
- **The take-home** reads top to bottom: when it is due (a yellow note), the brief, how it is scored, your work. "Send take-home" stays at the foot; pressed too early it goes to the missing link or file and says what is needed.

### StatCard and UsageMeter

A dashboard figure, from the section cards in shadcn's dashboard block (`packages/ui/src/blocks/stat-card.tsx`). Related figures go in one `FigureStrip`.

- `CardDescription` with a 16px icon and the label; the value in `font-heading` 3xl, tabular figures; an optional `CardAction` (a plan badge); a footer with the meter and one muted line of context.
- **UsageMeter:** a 2px-high bar on `muted` with the figures in words under it ("1 of 2 listings", "₹0.82 of ₹2,000.00"). The bar is `primary` with room left, `warning-foreground` from 80% and `destructive` when nothing is left, and the text adds "Approaching limit" or "Limit reached" in `foreground`, so colour is never the only signal. It is a `meter` with a name ("Listings used") and `aria-valuetext`.
- Money meters pass a `format` (rupees, two decimals) instead of a unit.
- Consumer provides: label, value, icon, meter (`used`, `limit`, `unit`, optional `format` and `label`), hint, action.

### ReasonDialog

The confirm dialog for every admin action that is written to the audit log: suspend, reinstate, grant listings, change a cap or a budget, hide, restore (`packages/ui/src/blocks/reason-dialog.tsx`). Built from shadcn `Dialog`, `Field` and `Textarea`.

- Title names the action and the record ("Hide Senior Backend Engineer?"); the description says what happens and who is told.
- Extra fields (listings to grant, the new cap) sit above the **Reason** textarea, whose description reads "Recorded in the audit log with your name." Confirm stays disabled until the reason has three characters and the extra fields are valid.
- Destructive actions (suspend, hide) use a *HoldButton*. A refused action keeps the dialog open with the service's message as a `FieldError`.
- Opens as a bottom drawer on phones, like every dialog.
- Consumer provides: trigger, title, description, confirm label, destructive, extra fields, `disabled`, `onConfirm(reason)`.

### Admin app

Operations for Hirevine staff (`apps/admin`), in the sidebar shell: Overview, Support, Enquiries, Site visits, Users, Organisations, Invites, Listings, AI usage, Observability and Audit log.

- Lists fill the screen: a search above the card, the table scrolling inside it, pages under it. The rows stay while a new search loads, so an open dialog isn't lost. Nothing found is an `Empty`.
- An organisation page: figures (listings, applicant cap, AI spend today), the actions in the page's head, its quota history, its people with their roles, and its listings with applicants against the cap and Hide or Restore.
- **Integrations** are a grid of cards, one for each service. Opening one slides a panel in from the right with its metrics, its links and a way to correct a figure. The address holds which one is open.
- **A support request** is a conversation the height of the screen: messages scroll, the reply stays at the foot, and who wrote is beside it (a sheet on smaller screens). New messages arrive without a refresh.
- The audit log is read-only: when, action, by (an email, or "System"), on what, and the reason.

### Support

One set of parts for asking and answering (`packages/ui/src/blocks/support.tsx`).

- **`SupportForm`**: topic and message; `withContact` adds name and email on the public site. What was typed stays when sending fails.
- **`SupportStatusBadge`**: Open (`info`, or `warning` on Hirevine's own side, where it is work waiting), Answered (`success`), Resolved (`secondary`), each with an icon.
- **`SupportConversation`** is the thread and the composer in one card, for a page the height of the screen.
- **`SupportThread`**: the reader's side sits right; an admin's note is dashed and labelled "Internal note". **`SupportComposer`** sits under it.
- **Where:** `AppShell`'s `support` puts "Contact support" at the foot of the sidebar and in the phone's Account tab. The sidebar counts what waits.

### One-time links

**`LinkDialog`** (`packages/ui/src/blocks/link-dialog.tsx`) shows an invite or reset link the only time it can be shown: a read-only field with Copy, "Open in email application", and a hint saying how long it works. Clicking outside doesn't close it. The pages the links open use the sign-in layout; an invite's address is filled in and read-only.

### Enquiries

**`EnquiryForm`** (`packages/ui/src/blocks/enquiry-form.tsx`) is the hiring teams' contact form on the marketing site: two columns on a desktop, one on a phone, and what was typed stays when sending fails. In the admin app an enquiry reads like a support request, with notes only: New (`info`), Contacted (`warning`), Invited (`success`), Closed (`secondary`).

### Team

The organisation's people (`/team`, for its admins): a table of people with a role badge (`info` Admin, `outline` Member) and a menu of actions, then who is invited. Each action opens a small dialog that says what will change.

### Plan page

The manager's view of their plan (`/plan`, in the sidebar under Listings).

- Two *StatCard*s: listings used of the quota with the plan badge and a meter, and applicants per listing (saying when Hirevine raised it).
- When every listing is used, an `info` note "Need additional listings?" with a contact link. The publish refusal links here.
- Applicants by listing: a *UsageMeter* per published listing, "Limit reached: not accepting applications" when capped.
- History: every grant and cap change, newest first; Hirevine's changes carry an `info` "Added by Hirevine" badge and the admin's reason.

### Online assessment

The candidate's timed assessment (`/applications/:id/assessment`) and the manager's view of it. Blocks in `packages/ui/src/blocks/assessment.tsx` and `assessment-report.tsx`.

- **AssessmentTimer:** `mm:ss` (or `h:mm:ss`) in `font-heading` tabular figures with a clock icon, from the server's deadline and clock offset, never the device clock alone. `info` with time to spare, `warning` from 5 minutes, `danger` from 1 minute. It is a `timer` named "Time remaining: 12 minutes remaining", and a polite live region announces only "5 minutes remaining" and "Less than one minute remaining", so screen readers aren't read every second.
- **SaveStatus:** a `status` line: "Saved", "Saving…" (spinning icon), and, as a `warning` pill, "Offline: answers are kept on this device and saved when you reconnect" or "Unable to save. Retrying…". The words carry the state, not the colour.
- **QuestionGrid:** a `nav` named "Questions" with one numbered button per question: answered ones tinted, the open one ringed with `aria-current="step"`, a flag on the ones to come back to, each named "Question 6, not answered". Beside the question on desktop, in a drawer on phones.
- **The page:** a `TaskShell` with the save status and timer, the question and its answer (a radio group of bordered rows for multiple choice; a monospaced `Textarea` with a character count for open answers), Flag, Previous and Next under it, and Finish assessment beside the question grid. Finishing asks first and counts the blank and flagged answers. Before starting: the time (`TaskTime`) and three steps (`TaskSteps`); after: a `success` note, or a `warning` note when time ran out. Works at 360px.
- **AssessmentReport:** a `Card` with the score of 100, threshold and recommendation, an `ai` "AI graded" badge (or "Adjusted by your team" after an override), how it was handed in ("Submitted after 12 min of 30 min" or a `warning` "Time limit reached: saved answers submitted"), "Reconnected N times", `warning` flag badges in words, answered / multiple choice / open points figures, a `Progress` per skill, then every question in a collapsible row: multiple choice shows the key and the candidate's choice; open answers show the answer, each rubric point with its 0 to 2 and the quote that earned it.
- **Question pool:** a "Question pool" tab on listings with an assessment: notes for writing, waiting for budget or failed, counts by kind, questions dropped by the checks, attempt stats, then each question with skill, difficulty and kind badges and its key (check icon named "Answer key") or rubric.

### InterviewCall

The candidate's AI interview, laid out like a video call that fills the screen (`packages/ui/src/blocks/interview-call.tsx`).

- **Before the call:** the setup, one row for each thing to have ready (browser, microphone, speakers, connection, camera, full screen), what to expect, a yellow note on what ends the interview early, consent, and a foot that names what is still missing before Start.
- Two tiles: the AI interviewer (always labelled as AI) and the candidate (their camera, seen only by them, or their initials). Whoever is speaking has the orange edge.
- **The transcript** is a panel beside the tiles that can be closed, and a drawer on phones. Each turn shows how far into the interview it came. It says who will see it, and that audio and video aren't stored.
- Warnings and their count ("Off topic 1 of 3") stay above the tiles for the whole interview.
- The call bar holds mute, camera, transcript and End interview (which asks first). The header shows the time left.
- **Voice only.** When voice is unavailable the page says so and Start stays off; nothing is lost, and the candidate can come back. The service still accepts written answers through its API, which the end-to-end tests use.
- With reduced motion the bars stay still.

### PipelineCanvas

The pipeline editor and the canvas panel in New listing. React Flow (`@xyflow/react`) with stage nodes drawn as shadcn `Card`s.

- Vertical flow from "Applications open" through each stage to the outcome branches (shortlist message, not-selected message). Default React Flow `Controls` and `MiniMap`.
- Selecting a node centres it, shrinks the canvas to the top half and opens that stage's config in the bottom half (not an overlay). The config footer (Remove stage or Discard, then Apply) stays pinned while fields scroll.
- Nodes the AI changed carry an `ai` "Changed" badge until the recruiter applies or discards them.
- Consumer provides: stages, selected stage, change set, apply and discard handlers.

### Chat

Every Hirevine chat is AI Elements' `Conversation`, `Message` and `PromptInput` plus the parts in `packages/ui/src/blocks/chat.tsx`. Use these instead of building your own.

- **Long messages** (`ReadMore`): what someone sent is cut to four lines, with "Read more". The assistant's own replies are never cut.
- **Files** (`FileChip`): a PDF, Word or text file (4 MB) attached, dropped or pasted on the new listing screen is read straight away, and shows its name and word count before it is sent.
- **Stop:** Send becomes Stop while a reply is on its way. Typing stays possible, and Enter keeps the text until the reply has finished.
- **Copy** (`CopyMessage`) under every finished reply.
- **Follow-ups** (`FollowUps`): up to three, worked out from the listing or its candidates as they are now, never one already asked, and none while a change waits for a decision.
- **Streaming is silent for screen readers**; `ReplyAnnouncer` reads the reply once, when it's finished. The conversation has `aria-live="off"`.
- Sending a message always scrolls to it. Reading further up is never interrupted; a button goes to the latest message.

### SuggestedChange

The card an AI edit arrives in, inside the assistant's message (`ChangeCard`). Nothing changes until the recruiter presses Apply.

- Heading: `Sparkles` (16px) and "Suggested change". Body: one group per stage, each line with the old value struck through beside the new one ("Time limit ~~30 min~~ 45 min").
- Pointing at a stage in the card rings it on the canvas; pressing its name selects it there.
- While pending: `Apply`, or `Apply 3 changes`, and `Discard` (ghost). Apply shows a spinner while it runs.
- Once decided, a badge sits on the right of the heading: "Applied" (`success`), "Undone", "Discarded" or "Replaced by a newer suggestion" (`outline`), "Couldn't apply" (`warning`).
- `Undo` stays on an applied change until something else changes the pipeline. It saves the earlier pipeline as a new version, so History keeps both.
- The nodes it touches carry the `ai` "Changed" badge on the canvas (see *PipelineCanvas*).

### AssistantSteps

What the assistant is doing during a turn (`ChatProgress`): one live line with a spinner ("Building the five-step pipeline"), folded to "5 checks done" above the finished reply. Opening it lists the steps with `Check`, or `CircleAlert` in `destructive` for one that failed.

### ListingEditor

The two-pane screen for one listing (`/listings/$id`), inside `SidebarShell` with `fill`.

- Left: the assistant (`Conversation` + `PromptInput`), with a right border. Follow-ups suggest the next edit.
- Right: `Tabs` for Pipeline (*PipelineCanvas*), Details (the listing fields and policy flags) and History (one row per version with what changed). The Details tab shows a `warning` count badge while flags are open.
- Top bar action: Publish (`Send` icon), or a `success` "Published v3" badge once live.
- A listing that was just drafted draws its stages one after another, once.
- Loading: two `Skeleton` blocks in the same 2:3 split. Errors: a `destructive` *Note* at the top of the pane they belong to.

### PolicyFlag

A JD line that can screen people out on a protected trait (age, gender, nationality, language, religion, caste, marital status, disability, appearance), shown in the chat under the draft and in the Details tab (`FlaggedLine`).

- Each flag is a bordered row: a `warning` badge with the category, the line struck through beside the suggested wording, why it matters, then "Use suggestion" and "Keep with a reason".
- Use suggestion changes the text in one step. A toast offers Undo.
- Keep with a reason opens a `Dialog`: the quote, a `Textarea` (10 to 500 characters) and "Keep it". The reason is stored with the listing and shown under "Kept with a reason".
- Editing the description and saving clears a flag too. Publish is blocked while any flag is open.

### Publish dialog

Publishing works from the top bar (a `Dialog`) and from the chat (a card, when the recruiter says "looks good"). Both show the same `Checklist`: title, description, flagged lines and pipeline, with a button on each open item that goes to its fix.

- Title "Publish this listing?" or "Not ready to publish"; in the chat, "Ready to publish" or "Before you publish".
- At the plan limit: a `destructive` *Note* "Your plan allows 2 listings" with links to the plan and to contact us. The draft is saved. Success: a `success` *Note* "Listing published" and "Candidates can apply now."

### Chat errors

Failures in the assistant never change the pipeline, never lose what was typed, and always say what to do next (`TryAgain`, under the message they belong to).

- A send that fails: "That message didn't go through" with Try again, which sends the same words. The server doesn't store the message twice.
- A reply that was stopped, or a message left without a reply: "You stopped this reply" or "This message has no reply yet", with Try again. This survives a reload.
- At the daily AI limit there is no Try again: the text says when the assistant is back.
- A failed turn comes back as assistant text: "Something went wrong while working on that. Try again." or "We couldn't reach the listing service. Try again in a moment."
- A change the model can't make valid: "I couldn't turn that into a change the pipeline allows. Try naming the step and the value…", with no SuggestedChange card.
- Apply after the pipeline moved on: a `warning` *Note* "The pipeline changed since this was suggested" with "Ask again and I'll suggest it against the latest version."

### Theme options

Dark until someone chooses otherwise, the same way in the manager, candidate and admin apps, on the marketing site and in Storybook.

| Where | Control |
| --- | --- |
| Signed in | Light, Dark and System under User preferences (`/preferences`), opened from the user menu or the phone's Account tab. Dark is selected by default |
| Marketing site, sign-in and sign-up, password reset, invite, public job board | `ThemeToggle` (`packages/ui/src/blocks/theme-toggle.tsx`): one 44px ghost button at the right of the header, a moon in dark and a sun in light |

- **The choice is kept** in the browser under `theme`. It wins over the default and over the computer's setting; only System follows the computer.
- **No flash.** The page has its theme before anything is drawn, and the browser's own bars match it (`theme-color`).
- **It goes along.** Each app has its own address and so its own storage. Following a link from one Hirevine site to another carries the choice in `?theme=`, which is removed from the address on arrival. An app where the person already chose keeps that choice.
- A new app or page outside `AppShell` and `AuthLayout` needs `UiProvider` with its `sites`, the head script and one of the two controls. `e2e/tests/theme.spec.ts` checks all of this.
- Consumer provides: `sites` (the addresses of the other apps), and a place in the header for `ThemeToggle`.

### Message

AI Elements `Conversation`, `Message`, `MessageResponse`, `MessageActions` and `InlineCitation`, with their default styles.

**Install:** `npx ai-elements@latest add conversation message inline-citation`

- Used for the JD-to-pipeline assistant and "Ask about candidates".
- Keep the defaults: user messages in a `secondary` bubble on the right, assistant messages as plain text.
- Every claim about a candidate cites its source (take-home question, transcript timestamp, résumé section).
- The assistant must never infer age, gender, caste, religion or college tier.
- Consumer provides: `messages` and `status` from the AI SDK's `useChat`, citation targets.

### PromptInput

AI Elements `PromptInput` with its default styles: the one composer for Hirevine's AI.

**Install:** `npx ai-elements@latest add prompt-input`

- Footer tools: add attachments (JDs, résumés), a `PromptInputSelect` for the role or candidate being discussed, then `PromptInputSubmit`.
- Placeholder: "Paste a job description or ask about a candidate…". Enter sends, Shift+Enter adds a new line.
- The pipeline builder (Phase 1) has no footer tools yet: its placeholder is "Paste a job description or ask for a change…", and the submit button is disabled while a reply is running.
- Consumer provides: `onSubmit`, `status`, context options, accepted file types.

### ReasoningAndTools

AI Elements `Reasoning` and `Tool` (plus `Task` for step lists), with their default styles.

**Install:** `npx ai-elements@latest add reasoning tool task`

- Recruiters can open the reasoning behind a suggestion; candidates never see it.
- Tool status uses the component's built-in badges (pending, running, completed, error).
- When generation finishes, the result (stages, rubric, questions) appears in a `Card` with Accept and Edit actions. Nothing is applied without the recruiter.
- Consumer provides: reasoning text and streaming state, tool parts from the AI SDK message.

### Note

A callout on a solid background in its type's colour (`packages/ui/src/blocks/note.tsx`, on shadcn `Alert`).

| Tone | Colour | Use |
| --- | --- | --- |
| `info` | Blue | Explains something |
| `warning` | Yellow | Needs attention, or is due |
| `success` | Green | Good news |
| `destructive` | Red | Stops progress |
| `ai` | Indigo | How AI is used |

- **The colour says what kind of note it is.** Never pick a colour for decoration, and use yellow whenever the reader has to do something.
- **The icon is part of the heading,** on the same line as the title.
- One optional action on the right, as an outline button. On a phone it goes under the text.
- Use a note instead of a side card for things like due dates, at the top of the page it belongs to. Say only what is known.
- Consumer provides: tone, title, optional text and action.

### Empty

What a screen or region shows when it has nothing in it yet. Built on shadcn `Empty` with Hirevine's own animated drawings (`EmptyArt`).

- **A small animated drawing** says what will appear: a list, a chart, a conversation, a search. It is still for someone who asked for less motion.
- **It is centred** in the space the content would fill.
- **Words:** a title that says what is missing ("No applications yet"), then one sentence on what will appear and how.
- **Actions:** at most one primary action and one ghost action, and none when there is nothing useful to do. Filtered views get an outline "Clear filters".
- Not for errors (use a `destructive` `Note`) or loading (use `Skeleton`).
- Consumer provides: drawing, title, description, optional actions.

### TopShell

The candidate app's shell (`packages/ui/src/blocks/top-shell.tsx`): the mark, the pages as links in the top bar, notifications and the account.

- `head` is the page's name and a line of context; `back` puts the page above it over the name, in a band of its own.
- `foot` is a bar at the foot with the page's main action, which stays while the page scrolls. A page with a bar has no tabs on phones.
- **`TaskShell`** is for a task with a clock, such as the online assessment: the task's name, what it is for, the time left and the way back, and nothing else to wander off to.
- Parts of a page are `PaneSection`s: a heading, a line, and content on the page itself.

### Charts

shadcn charts (`chart`, built on Recharts 3) with the `chart-1` to `chart-5` colours, in `packages/ui/src/blocks/analytics.tsx`.
Each sits in a `ChartCard` (title, one-line description, an optional action such as the period toggle), and its numbers
are in a table beside it or for screen readers.

- **`VolumeChart`** (area): applications a day, with a Daily/Weekly `Toggle`.
- **`FunnelChart`** (donut): the furthest step each applicant reached, beside a table of how many are there now and how many reached it.
- **`ScoreLine`** (line): how scores spread in 10-point bands, blue below the threshold and orange from it.
- **`AgreementRadial`** (radial): AI agreement, with how many decisions followed the recommendation and how many didn't.
- **`StageTimeChart`** (lines): median days in each stage, and the candidates' own time to submit.
- **`SpreadRadar`** (radar): what each feature cost, this period against the one before. The table beside it has the numbers.
- **`DayLine`** (line): a daily figure, such as AI spend, with its limit dashed.
- **`FairnessTable`** (a table, not a chart): pass rates per stage, marking a stage "Review suggested" when its rate is under half the others'.

### Toggle

A small `ButtonGroup` of outline buttons with `aria-pressed`, for switching a view in place (7, 30 or 90 days;
daily or weekly). Use it instead of `Tabs` when nothing below is a tab panel: tabs need `aria-controls` targets,
and axe flags them otherwise.

### Reports

`packages/ui/src/blocks/report.tsx`: `ReportBody` draws a saved report as one page, so it prints as it reads: figures,
then charts, tables and notes under section headings. Manager sidebar: **Reports** (`FileText`) after Analytics. Print
styles are in the manager app's `styles.css`.

**One candidate's report** exports as a PDF from their page: choose the sections (scores and evidence, answers, notes)
and whether to leave the name out. Each export is written to the history.

### Analytics pages

Manager sidebar: **Analytics** (`ChartColumn` icon). The overview has figures (applicants, in progress, shortlisted,
listings), applications per day, a funnel across listings and a listings table; each listing's page has its cap meter,
the funnel and AI agreement side by side, then applications per day and time in each stage, score spreads per stage, the
final score spread after release, and the fairness table. The admin app's **AI usage** has cost by feature as a radar,
spend a day against the limit as a line, and cost per candidate by listing.

