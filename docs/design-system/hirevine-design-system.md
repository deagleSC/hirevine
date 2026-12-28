# Hirevine design system

Hirevine is **shadcn/ui** (new-york style) with the **Astro Vista** theme from tweakcn: an orange primary, neutral greys, navy for what is selected, Outfit for all text, borderless cards and a small secondary palette. Dark mode is the default. Use shadcn components, shadcn blocks, shadcn charts and Vercel AI Elements as they ship, and change only what this document lists. Anything not covered here follows shadcn defaults.

The design aim is a minimal, clean product that doesn't give up any function: fewer panels, fewer decorations, everything a person needs still one step away.

Every AI-driven stage is grounded in known data: the recruiter's job description and rubric, and the applicant's own resume, submitted work and answers. Nothing else goes in, and every score cites the line it came from. The UI shows this wherever AI output appears.

Brand matters (logo, voice, India-first copy) are in the companion *Hirevine brand kit*.

## 1. What differs from shadcn

1. **Astro Vista colours.** `primary` is orange #C94C1F (`oklch(0.5794 0.1687 38.5023)`) with white text in both themes, a darkened Astro Vista orange so white text passes WCAG AA (4.6:1); the original Astro Vista orange #DF6035 stays as `brand` for the logo and charts; `selected` is navy #2F4B79 and `secondary` is a neutral grey; `ring` is #E05D38. Light mode is a cool grey page (#E8EBED) with white cards; dark mode is near-black (#1A1A1A) with slightly lifted cards. Full values for both themes are in `tokens.css`.
2. **Dark is the default theme** in every app and on the marketing site, whatever the computer prefers. It stays dark until someone chooses otherwise: Light, Dark or System in the user menu, or the light and dark button where nobody is signed in (section 7, Theme options).
3. **Secondary palette.** Soft colour pairs: `success` (emerald), `warning` (amber), `info` (sky) for live status, and `violet` for AI. `teal` and `rose` remain for charts and marketing only. Each is a background token plus a `-foreground` token for text on it.
4. **Cards have no border.** `Card` drops `border shadow-sm` for `shadow-card`, Astro Vista's soft shadow.
5. **Fonts are Outfit and Fira Code.** Outfit for headings, body and controls; Fira Code for code, IDs and assessment answers.
6. **Radius is 0.5rem** (Astro Vista), so buttons and inputs are 6px, cards and panes 12px.
7. **Note cards** for callouts, colour-coded by meaning (section 7, Note), and **full-height app panes** for candidate screens (section 7, AppPane). **Empty states** sit where the content would start, left-aligned, never floating mid-page (section 7, Empty).
8. **Logo and voice** are Hirevine's own (see the Hirevine brand kit).

## 2. Colour

- Use the shadcn tokens through Tailwind classes: `bg-background`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `border`, `bg-muted`. Never hard-code colours: ESLint rejects raw colours (`text-red-600`, `bg-[#fff]`) and one-off text sizes (`text-[10px]`) in the apps and shared blocks. The marketing site follows the same rules.
- **Navy (`selected`) means selected, and nothing else:** the chosen filter, period or decision. Quiet buttons, finished states and your own chat messages are neutral (`secondary`).
- Orange means "act here": the main button, links, the selected checkbox, focus rings, progress. Keep one `default` (orange) button per screen. Links are orange text with no underline.
- Sidebar nav items stay in `sidebar-foreground`; the active item gets the `sidebar-accent` background, never orange text.
- **Status** uses the secondary palette on badges: `success` for good outcomes, `warning` for things that need attention soon, `info` for scheduled or in-progress, `destructive` for errors and final rejections. Always add a Lucide icon and a word, so colour is never the only signal.
- **Notes follow the same colours.** A note that warns is amber, good news is green, an explanation is blue, an AI notice is violet, a blocker is red. The icon sits in the note's heading.
- **Violet means AI** and nothing else. **Stages have no colour:** an icon and a word. **Finished states** (Stopped, Withdrawn, Closed, Not selected) are grey `secondary`, so the people who need attention stand out.
- Put text in `{name}-foreground` on its `{name}` background (4.5:1 or better in both themes). Don't use the palette for large areas or buttons.
- **Charts** use `chart-1` to `chart-5`: slate blue, orange, red-orange, amber, navy. The series in focus is orange (`chart-2`); comparison series are slate blue.
- Contrast: white on `primary` (#C94C1F) is 4.6:1, which passes WCAG AA for normal-size text, so buttons, badges and filled chips can carry white labels. Never put text on `brand` (#DF6035): white on it is only 3.6:1. Use `brand` for the logo tile and illustration, `ring` (#E05D38) for focus, and `chart-2` for the orange chart series.
- Dark mode is the default, and a person's own choice always wins (section 7, Theme options). Check every new screen in dark first, then in light.

### Colour tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--background` | `oklch(0.9383 0.0042 236.4993)` | `oklch(0.2178 0 0)` | Page background. Astro Vista: cool grey #E8EBED in light, near-black #1A1A1A in dark. |
| `--foreground` | `oklch(0.3211 0 0)` | `oklch(0.9219 0 0)` | Default text on background, card and popover. |
| `--card` | `oklch(1 0 0)` | `oklch(0.2435 0 0)` | Card and app pane surface (white on grey in light). |
| `--card-foreground` | `oklch(0.3211 0 0)` | `oklch(0.9219 0 0)` | Text on card. |
| `--popover` | `oklch(1 0 0)` | `oklch(0.2435 0 0)` | Menus, popovers, command palette. |
| `--popover-foreground` | `oklch(0.3211 0 0)` | `oklch(0.9219 0 0)` | Text on popover. |
| `--primary` | `oklch(0.5794 0.1687 38.5023)` | `oklch(0.5794 0.1687 38.5023)` | Hirevine orange #C94C1F. Default buttons, badges and fills with white text, links, active states, progress. White on it is 4.6:1, which passes WCAG AA for normal text. Darker than the Astro Vista #DF6035, which stays for the logo, focus ring and charts. |
| `--brand` | `oklch(0.642 0.1691 38.5815)` | `oklch(0.642 0.1691 38.5815)` | Brand orange #DF6035 (Astro Vista). Logo tile and illustration only. Never behind text: white on it is only 3.6:1. |
| `--primary-foreground` | `oklch(1 0 0)` | `oklch(1 0 0)` | White text on primary (4.6:1, WCAG AA). |
| `--secondary` | `oklch(0.9 0.004 247.8389)` | `oklch(0.32 0 0)` | Neutral. Quiet buttons, finished states, user chat bubbles, loading placeholders (`Skeleton`). |
| `--secondary-foreground` | `oklch(0.3211 0 0)` | `oklch(0.9219 0 0)` | Text on secondary. |
| `--selected` | `oklch(0.4138 0.0846 259.8759)` | `oklch(0.3743 0.0726 258.5213)` | Navy #2F4B79. The selected filter or option only. |
| `--selected-foreground` | `oklch(1 0 0)` | `oklch(0.9219 0 0)` | Text on selected. |
| `--muted` | `oklch(0.9846 0.0017 247.8389)` | `oklch(0.285 0 0)` | Muted backgrounds: tabs list, code, empty progress. |
| `--muted-foreground` | `oklch(0.49 0.0234 264.3637)` | `oklch(0.66 0 0)` | Secondary text. |
| `--accent` | `oklch(0.9119 0.0222 243.8174)` | `oklch(0.338 0.0589 267.5867)` | Hover state of ghost buttons, menu items, rows (blue-grey). |
| `--accent-foreground` | `oklch(0.3791 0.1378 265.5222)` | `oklch(0.8823 0.0571 254.1284)` | Text on accent. |
| `--destructive` | `oklch(0.54 0.2078 25.3313)` | `oklch(0.65 0.2078 25.3313)` | Destructive buttons, errors, invalid fields. |
| `--border` | `oklch(0.8452 0 0)` | `oklch(0.329 0 0)` | Borders and dividers. |
| `--input` | `oklch(0.85 0.0029 264.542)` | `oklch(0.34 0 0)` | Input borders. |
| `--ring` | `oklch(0.6397 0.172 36.4421)` | `oklch(0.6397 0.172 36.4421)` | Focus ring #E05D38, used as ring-ring/50 at 3px. |
| `--chart-1` | `oklch(0.6693 0.0706 248.923)` | `oklch(0.7124 0.0606 248.6896)` | Chart series 1: slate blue. Comparison or baseline series. |
| `--chart-2` | `oklch(0.6678 0.1546 41.62)` | `oklch(0.6678 0.1546 41.62)` | Chart series 2: orange. The series in focus. |
| `--chart-3` | `oklch(0.5957 0.1807 19.9763)` | `oklch(0.5957 0.1807 19.9763)` | Chart series 3: red-orange. |
| `--chart-4` | `oklch(0.7859 0.1342 83.6986)` | `oklch(0.7859 0.1342 83.6986)` | Chart series 4: amber. |
| `--chart-5` | `oklch(0.4227 0.0732 267.3899)` | `oklch(0.4227 0.0732 267.3899)` | Chart series 5: navy. |
| `--success` | `#d1fae5` | `#022c22` | Positive status: Advanced, Offer accepted, Passed. Background of the badge, chip or avatar (emerald-100 light, emerald-950 dark). |
| `--success-foreground` | `#047857` | `#6ee7b7` | Text and icons on success (emerald-700 light, emerald-300 dark; 4.5:1 or better). |
| `--warning` | `#fef3c7` | `#451a03` | Needs attention: Due soon, SLA at risk, Low confidence. Background of the badge, chip or avatar (amber-100 light, amber-950 dark). |
| `--warning-foreground` | `#b45309` | `#fcd34d` | Text and icons on warning (amber-700 light, amber-300 dark; 4.5:1 or better). |
| `--info` | `#e0f2fe` | `#082f49` | Neutral information: Scheduled, In progress, Invited. Background of the badge, chip or avatar (sky-100 light, sky-950 dark). |
| `--info-foreground` | `#0369a1` | `#7dd3fc` | Text and icons on info (sky-700 light, sky-300 dark; 4.5:1 or better). |
| `--violet` | `#ede9fe` | `#2e1065` | AI-generated items (AI scored, AI summary) only. Background of the badge, chip or avatar (violet-100 light, violet-950 dark). |
| `--violet-foreground` | `#6d28d9` | `#c4b5fd` | Text and icons on violet (violet-700 light, violet-300 dark; 4.5:1 or better). |
| `--teal` | `#ccfbf1` | `#042f2e` | Charts and marketing. Background of the badge, chip or avatar (teal-100 light, teal-950 dark). |
| `--teal-foreground` | `#0f766e` | `#5eead4` | Text and icons on teal (teal-700 light, teal-300 dark; 4.5:1 or better). |
| `--rose` | `#ffe4e6` | `#4c0519` | Charts and marketing. Not for errors (use destructive). Background of the badge, chip or avatar (rose-100 light, rose-950 dark). |
| `--rose-foreground` | `#be123c` | `#fda4af` | Text and icons on rose (rose-700 light, rose-300 dark; 4.5:1 or better). |
| `--sidebar` | `oklch(0.903 0.0046 258.3257)` | `oklch(0.2393 0 0)` | Sidebar background. |
| `--sidebar-foreground` | `oklch(0.3211 0 0)` | `oklch(0.9219 0 0)` | Sidebar text, including nav items. Active item uses sidebar-accent, never orange text. |
| `--sidebar-primary` | `oklch(0.5794 0.1687 38.5023)` | `oklch(0.5794 0.1687 38.5023)` | New listing button and plan meter in the sidebar (#C94C1F, same as primary). |
| `--sidebar-primary-foreground` | `oklch(1 0 0)` | `oklch(1 0 0)` | Text on sidebar-primary. |
| `--sidebar-accent` | `oklch(0.845 0.025 250)` | `oklch(0.321 0.045 267.5867)` | Hovered and active nav item. |
| `--sidebar-accent-foreground` | `oklch(0.3791 0.1378 265.5222)` | `oklch(0.8823 0.0571 254.1284)` | Text on sidebar-accent. |
| `--sidebar-border` | `oklch(0.9276 0.0058 264.5313)` | `oklch(0.329 0 0)` | Sidebar border. |
| `--sidebar-ring` | `oklch(0.6397 0.172 36.4421)` | `oklch(0.6397 0.172 36.4421)` | Focus ring in the sidebar. |

## 3. Typography

- Outfit (`--font-heading` and `--font-sans`) for everything: headings, body, buttons, tabs, labels, nav and big numbers. Fira Code (`--font-mono`) for code, IDs and assessment answers. Use `tabular-nums` for columns of numbers.
- **App screens use five roles**, defined in `globals.css`. Pick a role, not a size:

| Role | Size | Use |
| --- | --- | --- |
| `type-page` | 18px, 20px from `md`; semibold | The page's title, in the top bar. One per page |
| `type-section` | 16px semibold | Section and drawer titles |
| `type-body` | 14px, relaxed | Text |
| `type-label` | 12px medium, muted | Labels and captions |
| `type-figure` | 30px bold, tabular | A number that is the point of its card |

  Quoted evidence has its own style (see *EvidenceLine*). New and changed screens use these; older screens move over as they are rebuilt.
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

- Tailwind spacing scale; borderless cards (`shadow-card`) use shadcn's `p-6`/`gap-6`.
- **No max-width on recruiter pages.** Content fills the space next to the sidebar, with `p-8` (32px) on desktop and tablet and `p-4` (16px) on mobile.
- **The page never scrolls; sections do.** App screens are a fixed viewport (`h-svh`): the sidebar and the top bar stay put and only the main area, a table, a chat or a config panel scrolls. Footers with the main action stay pinned.
- **Candidate screens are full-height panes.** Listing, apply, take-home, assessment, interview check and outcome screens each use one `AppPane` that fills the whole area under the top bar, edge to edge with no horizontal padding around it: head, scrolling body and pinned footer with the main action. Content uses the full width with 32px gutters (24px on tablet, 16px on mobile), with no centred column. No side cards; the time left and the time a task takes go at the top (see *Candidate tasks*). The online assessment keeps its question grid as a second pane on desktop.
- **Three breakpoints.** Desktop (1100px and up): full `sidebar-07`. Tablet (641 to 1099px): the sidebar collapses to its icon rail. Phone (below 768px): the sidebar and every other overlay open as a drawer from the bottom (see *Overlays on phones*), candidate pages get a bottom tab bar (`AppShell`'s `phoneNav="tabs"`; `"none"` on a task, which keeps only the way back), panes go edge to edge, and toolbar buttons with an icon drop their label.
- **Lists:** search sits on the left of the toolbar, filters and export on the right; stage tabs above a list stretch to full width.
- The candidate job board has no filter side panel in the MVP (it is out of scope for now): search, location and sort only.
- Start every screen from a shadcn block: `sidebar-07` for the app shell, `dashboard-01` for the recruiter home, `login-02` for sign-in. See section 6, Setup.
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
| `radius` | 0.5rem | Astro Vista base --radius (8px). |
| `radius-sm` | 4px | calc(var(--radius) - 4px): badges, checkboxes. |
| `radius-md` | 6px | calc(var(--radius) - 2px): buttons, inputs, menu items. |
| `radius-lg` | 8px | var(--radius): tabs list, popovers, note cards. |
| `radius-xl` | 12px | calc(var(--radius) + 4px): cards, app panes, dialogs, prompt input. |

| Shadow | Light | Dark | Use |
| --- | --- | --- | --- |
| `shadow-xs` | `0 1px 2px 0 rgba(0,0,0,0.05)` | `0 1px 2px 0 rgba(0,0,0,0.05)` | Inputs, outline buttons (Tailwind default). |
| `shadow-sm` | `0 1px 3px 0 rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)` | `0 1px 3px 0 rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)` | Cards (Tailwind default). |
| `shadow-card` | `0px 1px 3px 0px hsl(0 0% 10.2% / 0.1), 0px 1px 2px -1px hsl(0 0% 10.2% / 0.1)` | `0px 1px 3px 0px hsl(0 0% 0% / 0.35), 0px 1px 2px -1px hsl(0 0% 0% / 0.3)` | Borderless cards (Hirevine replaces Card's border + shadow-sm with this). |
| `shadow-md` | `0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1)` | `0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1)` | Popovers, dropdowns (Tailwind default). |
| `shadow-lg` | `0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)` | `0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)` | Dialogs, sheets (Tailwind default). |

## 5. Icons, look and motion

- Lucide (`lucide-react`), shadcn's default, at its default 16px in controls.
- AI-generated things are marked with `Sparkles` and a word ("AI summary", "AI screened"). No emoji in product text.

- Minimal and clean, without losing function. Remove panels and decoration before removing information.
- **Marketing.** The landing page is a two-column hero: the tagline "Hiring that shows its work." with two row links on the left, and an animated product moment on the right (a candidate card whose scores fill in, quoted evidence chips, a "You decide" button). It fits the window without scrolling on a desktop. The hiring teams page opens with the headline beside a job description that turns into a five-stage pipeline (`apps/marketing/components/pipeline-scene.tsx`), then the product screenshot. It leads, right after that, with a "Grounded in known data" section that follows one resume line through six steps, from application to outcome, plus a violet note listing what is removed before a model reads a resume. The hiring teams and jobseekers pages use real product screenshots in device frames, alternating text-and-image feature rows, still chips and phone mockups.
- **Charts** are shadcn charts (Recharts): area with a tooltip for volume over time, radial for a single percentage, horizontal bars for a funnel, a histogram with a reference line for score distributions, radar for rubric averages, line for time in stage, donut for sources. One idea per chart, legends under the plot, tooltips on hover.
- **App motion has three durations and one easing:** 120 ms (hover, press), 200 ms (open, close, arrive), 320 ms (drawers, things that travel), all `cubic-bezier(0.2, 0, 0, 1)`. It only shows what changed.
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
- **Each person picks how much moves** in the user menu, and starts from their device's setting. **Full** is everything. **Reduced** moves nothing: things fade. **Off** makes every change instant. The choice is `data-motion` on `<html>`, set before the first paint; `motion-full:` in a class list applies only at Full.
- **The first page is simply there.** Pages start to arrive after the first click or key press, so motion never delays what someone came to read.
- Marketing motion plays once or follows the scroll, and nothing loops. It uses the same settings file and follows the device. On load, headlines, words and pictures rise into place without starting hidden (`arrive`, `arrive-each`); sections further down fade in as they are reached (`apps/marketing/components/arrive.tsx`). The landing card fills its scores and rests, the hiring teams scene draws its pipeline once, eval charts draw once, and each audience page has one scroll scene: a resume line travelling from application to outcome, and a phone that changes with the four steps. On phones, with reduced motion, or in a browser without scroll-driven animation, every step is a still panel (`apps/marketing/app/globals.css`).
- Marketing type has its own roles: `type-tagline`, `type-display`, `type-headline`, `type-feature`, `type-closing`, `type-lead` and `type-number`. They scale with the window.
- Cards have no borders; use space and the card shadow to group things.

## 6. Setup

### Install

```bash
npx shadcn@latest init        # style: new-york, base colour: Neutral
npx ai-elements@latest        # AI Elements into components/ai-elements
```

Put `components/ui`, `components/ai-elements` and `globals.css` in a shared package so the Vite microfrontends and the Next.js marketing site use the same copies.

### globals.css

Start from the tweakcn **Astro Vista** theme: open it on tweakcn.com and copy its `:root` and `.dark` blocks over the ones `shadcn init` generated. The values Hirevine uses are below (the full set for both themes is in `project/tokens.css`).

```css
:root {
  --background: oklch(0.9383 0.0042 236.4993);   /* #E8EBED */
  --foreground: oklch(0.3211 0 0);
  --card: oklch(1 0 0);
  --primary: oklch(0.5794 0.1687 38.5023);        /* #C94C1F, white text 4.6:1 */
  --brand: oklch(0.642 0.1691 38.5815);           /* #DF6035, logo and illustration only */
  --primary-foreground: oklch(1 0 0);
  --secondary: oklch(0.9 0.004 247.8389);         /* neutral grey */
  --secondary-foreground: oklch(0.3211 0 0);
  --selected: oklch(0.4138 0.0846 259.8759);      /* #2F4B79, what is selected */
  --selected-foreground: oklch(1 0 0);
  --accent: oklch(0.9119 0.0222 243.8174);
  --ring: oklch(0.6397 0.172 36.4421);            /* #E05D38 */
  --chart-1: oklch(0.6693 0.0706 248.923);
  --chart-2: oklch(0.6678 0.1546 41.62);
  --chart-3: oklch(0.5957 0.1807 19.9763);
  --chart-4: oklch(0.7859 0.1342 83.6986);
  --chart-5: oklch(0.4227 0.0732 267.3899);
  --font-sans: "Outfit", ui-sans-serif, system-ui, sans-serif;
  --font-heading: "Outfit", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "Fira Code", ui-monospace, monospace;
  --radius: 0.5rem;
}
.dark {
  --background: oklch(0.2178 0 0);               /* #1A1A1A */
  --foreground: oklch(0.9219 0 0);
  --card: oklch(0.2435 0 0);
  --primary: oklch(0.5794 0.1687 38.5023);
  --brand: oklch(0.642 0.1691 38.5815);
  --primary-foreground: oklch(1 0 0);
  --secondary: oklch(0.32 0 0);
  --selected: oklch(0.3743 0.0726 258.5213);
  --accent: oklch(0.338 0.0589 267.5867);
  --border: oklch(0.329 0 0);
  --ring: oklch(0.6397 0.172 36.4421);
}
@theme inline {
  --font-heading: var(--font-heading);
  --color-brand: var(--brand);   /* bg-brand for the logo tile only */
}
```

Every app wraps itself in `UiProvider` (`packages/ui/src/blocks/theme-provider.tsx`), which sets `defaultTheme="dark"` on next-themes and keeps `enableSystem` on so System works. Every page's head also runs the script in `packages/config/theme.js`, so the right theme is there before the first paint: the Vite apps get it from the `themeBeforePaint()` plugin, the marketing site from its root layout.

Then add Hirevine's secondary palette (used by badges and notes) and the card shadow:

```css
:root {
  --success: #d1fae5; --success-foreground: #047857;
  --warning: #fef3c7; --warning-foreground: #b45309;
  --info:    #e0f2fe; --info-foreground:    #0369a1;
  --violet:  #ede9fe; --violet-foreground:  #6d28d9;
  --teal:    #ccfbf1; --teal-foreground:    #0f766e;
  --rose:    #ffe4e6; --rose-foreground:    #be123c;
  --shadow-card: 0px 1px 3px 0px hsl(0 0% 10.2% / 0.1), 0px 1px 2px -1px hsl(0 0% 10.2% / 0.1);
}
.dark {
  --success: #022c22; --success-foreground: #6ee7b7;
  --warning: #451a03; --warning-foreground: #fcd34d;
  --info:    #082f49; --info-foreground:    #7dd3fc;
  --violet:  #2e1065; --violet-foreground:  #c4b5fd;
  --teal:    #042f2e; --teal-foreground:    #5eead4;
  --rose:    #4c0519; --rose-foreground:    #fda4af;
  --shadow-card: 0px 1px 3px 0px hsl(0 0% 0% / 0.35), 0px 1px 2px -1px hsl(0 0% 0% / 0.3);
}
@theme inline {
  --color-success: var(--success); --color-success-foreground: var(--success-foreground);
  /* …same for warning, info, violet, teal, rose */
  --shadow-card: var(--shadow-card);
}
```

### Four component edits

- `card.tsx`: replace `border shadow-sm` with `shadow-card` in the `Card` root.
- `badge.tsx`: add `success`, `warning`, `info`, `violet`, `teal`, `rose` variants, each `bg-{name} text-{name}-foreground`.
- `button.tsx`: in the `link` variant, replace `underline-offset-4 hover:underline` with `hover:opacity-80`, so text links are never underlined.
- `alert.tsx`: add `warning`, `success`, `info`, `violet` and `danger` variants for notes (`bg-{name} text-{name}-foreground border-current/20`), and render the icon inside `AlertTitle` instead of in the grid column.

(Applying `font-heading` to headings and buttons is a class on the element, not a restyle.)

### Fonts

- Next.js: `next/font/google` with `Outfit` (variables `--font-sans` and `--font-heading`) and `Fira_Code` (variable `--font-mono`).
- Vite: `npm i @fontsource-variable/outfit @fontsource-variable/fira-code` and import them once in the shell, or use the copies in the design system's `fonts/` with the `@font-face` rules in `tokens.css`.

### Components and blocks

Install stock components and don't restyle them beyond the four edits above. If a component needs a change, change its props or composition, not its classes.

| Surface | Start from |
| --- | --- |
| App shell | `sidebar-07` |
| Recruiter home | "Needs you" (see *Reviewing people*) above the listings table: applicants against the cap, and how many wait on a decision |
| A listing's pages | `PageTabs` under the top bar: Listing, Candidates, Analytics, Outcome, in that order on every page, with the status badge at the end |
| Sign-in / sign-up | `login-02` (full screen: logo panel left, form right; form only on tablet and mobile). Email and password only at MVP: remove the block's social sign-in buttons and the "Forgot your password?" link, since password reset waits for a sending domain. "Can't sign in? Contact support" sits under the form instead |
| Marketing landing | Two-column hero: tagline and two row links on the left, an animated product moment on the right |
| Hiring teams and jobseekers pages | Hero with an animated scene (hiring teams) and a product screenshot or phone mockups, alternating feature rows with screenshots, labelled rows (how it works, results, pricing, FAQ), closing line |
| Pipeline editor | React Flow (`@xyflow/react`) canvas with shadcn `Card` nodes |
| New listing | A centred composer under "Who are you hiring?", with file attachment and three examples. Sending moves the composer to the bottom left, and the pipeline takes shape on the right while it's drafted |
| Listing editor | Chat on the left (2fr), `Tabs` for Pipeline, Details, Question pool and History on the right (3fr), Publish in the top bar. Below `lg` the chat fills the screen and "Pipeline and details" opens the tabs over it (a drawer on phones). The app sidebar folds to icons when any page of a listing opens; reopened, it stays open across that listing's pages. Once published, the chat goes away and the page shows the listing's tabs alone, read-only: no Add stage, no Remove or Apply, details as text, and a stage's settings open beside the canvas instead of below |
| Pagination | `TablePager`: "1 to 25 of 48" on the left, page number and two arrow buttons on the right; hidden when everything fits |
| Candidate list | `table` with filter buttons above, then search and a sort select (see *Candidate board*) |
| Candidate screens | One full-height pane per screen (`Card` parts, see *AppPane*) with a pinned footer |
| Candidate home (My applications) | One application `Card` per row at full width, never a multi-column grid |
| Cards that open something (jobs, applications) | The whole `Card` is the link: wrap it in one `Link` with a focus ring and a hover lift (background tint, larger shadow and a 2px rise, off under reduced motion). No separate "View" button or linked title inside it. Table rows that open a page work the same way |
| Apply: resume | `Upload resume` (outline, upload icon) and, when a resume is on file, `Use <file> (<date>)` (secondary, file icon) side by side, so both read as buttons |
| Callouts | `alert` with the note variants (see *Note*) |
| Empty states | `empty` with an `align` option (see *Empty*) |
| Analytics | shadcn charts (`chart`): area, radial, bar (horizontal and histogram with a reference line), radar, line, pie (donut) |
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

Stock shadcn `Button`; no custom variants.

**Install:** `npx shadcn@latest add button`

- `default` (orange) for the one main action on a screen. Use `outline` or `secondary` for the rest, `ghost` for toolbar and icon buttons, `link` for inline navigation, `destructive` for reject or delete (always behind a confirmation dialog).
- **Text links are never underlined**, at rest or on hover: "How we use your data", "Use the typed interview instead", "See how it works" and every other inline link. They are `text-primary` and dim slightly on hover. In `button.tsx`, remove `underline-offset-4 hover:underline` from the `link` variant and use `hover:opacity-80`; style plain `<a>` the same way (`text-link hover:opacity-80`). In `field.tsx`, links in a description follow the same rule. ESLint refuses an underline class.
- Sizes `default` (36px), `sm` (32px) in tables and toolbars, `icon` for icon-only buttons (add `aria-label`).
- Labels start with a verb, in sentence case: "Advance to interview", "Send invite". Bulk actions include the count.
- Consumer provides: `variant`, `size`, `children`, `asChild` for links, `disabled`.

### Badge

shadcn `Badge` with its four variants plus six Hirevine colour variants from the secondary palette.

**Install:** `npx shadcn@latest add badge`, then add `success`, `warning`, `info`, `violet`, `teal`, `rose` to `badgeVariants` as `bg-{name} text-{name}-foreground`.

- **Status:** `success` (Advanced, Offer accepted), `warning` (Due soon, SLA at risk), `info` (Scheduled, Invited), `destructive` (errors, final rejection). Always with an icon and a word, so colour is never the only signal.
- `violet` marks AI. `secondary` (grey) is for finished states. Stages and skills carry no colour.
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

- No border: Hirevine's `card.tsx` replaces `border shadow-sm` with `shadow-card` (a soft two-layer shadow). Otherwise as shipped: `rounded-xl`, 24px padding. Status goes in `CardAction` as a `Badge`; actions in `CardFooter`, main action last.
- AI-generated content uses the same card with a `violet` "AI" badge and a "Show evidence" action. No special colours or backgrounds.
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

- Header: workspace switcher with the Hirevine mark, then the New listing button. Groups: Hiring (Home, Listings, Candidates, Analytics) and Workspace (Notifications, Plan and usage, Settings). Footer: plan meter and the user menu with the theme options.
- Nav items use `sidebar-foreground`; the active one gets the `sidebar-accent` background. On tablet the sidebar is an icon rail; on a phone it is a drawer from the bottom.
- **One page header.** The top bar holds the breadcrumb (`crumbs`), the title (the page's only `h1`) and its actions. The page doesn't print its title again; it opens with a line of context if it needs one. On phones the breadcrumb is a back arrow to the page above, and long action rows move to a bar at the foot. The browser tab is named after the page (`title`, or `tabTitle` when the title alone is too general).
- Each MFE renders inside `SidebarInset`. For the recruiter home page, start from `dashboard-01`.
- Screens whose panels scroll on their own (New listing, the listing editor) pass `fill`: the inset becomes a full-height flex column with no page padding or page scroll.
- Consumer provides: nav items with Lucide icons and routes, active route, user, workspace, `fill`.

### PipelineBoard

The role pipeline as a kanban board. Built only from shadcn parts (`Card`, `Badge`, `ScrollArea`, `DropdownMenu`) and `@dnd-kit/core`; check the shadcn registry directory for a kanban block before building it yourself.

- Columns on `muted`, each headed by a dot in its stage colour (`violet` AI screen, `teal` take-home, `rose` interview). Borderless cards with `shadow-card`: name, city · notice period, score, and at most one badge.
- A dragged card lifts to `shadow-lg`. Moving a card into a stage that emails the candidate opens a confirmation dialog first.
- Keyboard support through dnd-kit's keyboard sensor, with moves announced in a live region.
- Consumer provides: stages, candidates per stage, `onMove(candidateId, toStage)`.

### ScoreCard

Rubric score for one stage: resume analysis now, then take-home, assessment and AI interview. Built from shadcn `Card`, `Progress` and `Badge` (`packages/ui/src/blocks/score-card.tsx`).

- Overall score out of 100 at the top, the stage's threshold under it.
- The `Recommendation` banner comes first (`packages/ui/src/blocks/recommendation.tsx`, in all four stage reports): "Advance this candidate" on `success` or "Don't advance this candidate" on `warning`, how far the score is from the threshold, and "The decision is yours" (or what was decided).
- One row per criterion: a check or open circle, the name, a "Must-have" badge where it applies, `score / max`, a thin `Progress` bar, then the verified quote as an `EvidenceLine` with its location ("Line 12"). No verified quote reads "No evidence found". The model's one-line rationale sits below in small muted text.
- AI scores carry a `violet` "AI scored" badge. When a person changes the score the badge becomes "Changed by you" and the AI's score and the reason stay visible on the card.
- Flags (possible prompt injection, a missing must-have, a non-English resume) are `warning` badges with an icon above the criteria.
- Choosing a criterion calls `onSelectCriterion`, which the manager's candidate page uses to scroll the redacted resume to the quoted line and highlight it in violet.
- Consumer provides: title, score (or null while scoring), threshold, recommendation, criteria, flags, override, an optional footer (the "Change score" button).

### StageBadge and StageStatusBadge

The stage a candidate is at and where it stands, wherever stages appear (job page, tracker, board, history). `packages/ui/src/blocks/stage-badge.tsx`.

- **Stages have no colour:** the stage's Lucide icon (`FileText`, `NotebookPen`, `Clock`, `MessagesSquare`, `Flag`) and its name. `short` gives "Resume", "Take-home", "Assessment", "Interview".
- **Status:** Invited and In progress (`info`), Scoring and Scored (`outline`), Couldn't score and Missed (`warning`), Advanced (`success`), Stopped and Withdrawn (`secondary`), each with an icon.
- Candidates never see "Stopped": their tracker uses its own wording ("Your turn", "Under review", "Completed", "Not started"), because a stop stays private until outcomes are released.

### EvidenceLine

The one memorable element: a quoted line from someone's real work, tied to the claim it supports (`packages/ui/src/blocks/evidence-line.tsx`).

- Orange rule on the left, muted surface, the quote, then its source ("Line 5"). With `href` or `onOpen` the source is a link to that line.
- It looks the same wherever a claim is made. Score cards and chat answers use it now; the outcome letter and the marketing site follow as they are rebuilt.

### Overlays on phones

Below 768px everything that opens over the page is a drawer from the bottom: dialogs, sheets, the sidebar, menus, pickers and popovers. `Dialog`, `Sheet`, `DropdownMenu`, `Popover` and `Select` do this themselves, so screens need nothing extra. The look is the `[data-drawer]` rules in `globals.css`; the behaviour is `packages/ui/src/components/drawer.tsx`.

- A grab bar, a 44px close button, and the dialog's main action pinned at the foot. Menu items and options are 44px tall.
- Closes by swiping the grab bar, tapping outside, Escape or the close button. The Android Back button closes it in browsers with `CloseWatcher`; elsewhere Back leaves the page.
- Dialogs and sheets ask "Discard what you typed?" before closing on typed text, at every size. Cancel doesn't ask.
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
| Not selected (to the hiring team), "Your application has ended" (to candidates) | Rejected |
| Listing (hiring team), job (candidates) | Posting, role |

### NotificationBell

The in-app notification centre in the top bar of the manager and candidate apps. Built on shadcn `Popover` (`packages/ui/src/blocks/notification-bell.tsx`); the data comes from `useNotifications` in `@hirevine/web-core/notifications`.

- A ghost icon button; unread count in a small primary badge (9+ above nine). Its label says the count ("Notifications, 2 unread").
- The popover is named by its "Notifications" heading and shows the latest two items, then "View all notifications", which opens the notifications page (`NotificationsScreen` in web-core: Mark all read, Show more, an empty state). Each item is a link to where it happened (the candidate's page, the board, or the candidate's application), with title, one line of body and "12 min ago"; unread items have a faint primary tint, and a rolled-up item shows its count in a secondary badge.
- Opening an item marks it read and closes the popover; "Mark all read" marks the rest. When the live stream is down the header says "Updates every 30 seconds".
- Consumer provides: items, unread count, `onMarkAllRead`, `onOpen`, `Link`, `live`, `allHref`.

### Candidate board

The manager's table of everyone who applied to a listing (`apps/manager/src/routes/candidates.tsx`).

- Filters as ghost buttons with counts: All, Waiting on you, then each stage. Below them, search (name, email, city) and a sort select. The default order is "Waiting on you first": furthest stage first, then the highest score at that stage. 25 rows a page. Search, filter and sort live in the address, so going back keeps them.
- The primary action in the top bar is "Advance N recommended"; it goes away while rows are selected, so there is one orange button.
- The whole row is clickable and opens the candidate's page; the checkbox cell doesn't. Rows have a trailing chevron. No hover underlines in tables anywhere, and no Actions column: a row does one thing, open.
- Columns: checkbox, candidate (name, email below), stage, status, resume score, AI suggestion (`violet` with `Sparkles`), CTC in LPA (current → expected), notice period, applied date. A row that waits says "Waiting on you" and since when, under its status. CTC, notice and date hide on smaller screens; on phones the stage moves under the name.
- Selecting rows shows a toolbar with Stop (outline) and Advance (primary). Both confirm in a dialog that names everyone (see *Reviewing people*), says it can't be undone and requires a note for the audit trail. A toast then says who moved, where to and what they were told. Only candidates waiting on a decision can be selected: Advance shows for scored stages, Stop for scored, failed or missed ones, and neither at the outcome. Candidates who can't be moved are listed in a `warning` note with the reason.
- The candidate page (`/listings/$listingId/candidates/$applicationId?tab=`): a tab per stage the candidate reached plus "Answers and history", Advance and Stop in the header, and "2 of 5 waiting on you" with Previous and Next under it. A decision opens the next person who waits. The resume tab puts the score card beside the line-numbered resume as the AI saw it, with "N emails hidden" badges.
- "Ask about candidates" sits on the left of a published listing, its candidates and each candidate's page, with a draggable border like the listing editor's (28% to start, 24% to 45%). Closed, it leaves a slim strip on that edge with a `Sparkles` button. Whether it's open and how wide it is are remembered; it starts open from 1400px. Below 1280px a button in the bottom right corner (an icon on phones) opens it over the page, and it closes when a link in it is followed. It is one conversation across those pages.
- People in an answer are rows, not bullets: name (a link), current score and threshold, stage, status, "Waiting on you", and "Why this resume score", which opens the strongest and the two weakest reasons with their evidence lines. Five rows show first. "Select these N in the table" picks everyone who is waiting on a decision; advancing or stopping them stays in the table.

### Reviewing people

The parts that take a manager from "someone is waiting" to a decision and on to the next person, in `packages/ui/src/blocks`. Stories: *Blocks/Reviewing people*.

- **`NeedsYou`** (home): what only the manager can move on, longest wait first: candidates to decide on, then finished listings to release. Only the first row's button is orange. Empty, it says nothing is waiting.
- **`PageTabs`** (`AppShell`'s `subheader`): links between the pages of one thing. They have addresses, so they are links with `aria-current`, not ARIA tabs. A count is always people waiting.
- **`QueueNav`** (`subheader`): where you are in a list of people, and who is before and after, by name.
- **`PeopleList`**: everyone an action touches, by name, with their stage and score. In a bulk decision each has a checkbox to leave them out; when closing or releasing a listing it is read-only. Never confirm an irreversible action with a number alone.
- **`ReasonPicker`**: the note for the audit trail, with reasons to tap above it. Reasons are facts from the evidence ("Scored 82, at or above the threshold of 60", "Strong on PostgreSQL"), true of everyone in the decision, and none is chosen in advance. The text stays editable.

### Candidate tasks

Every state of an application answers "what now, and by when?". Parts in `packages/ui/src/blocks/task.tsx`; the words in `apps/candidate/src/lib/next.ts`. Stories: *Blocks/Candidate tasks*.

- **`TaskTime`:** the time left, then how long the work takes, then the exact time: "3 days left · about 4 hours of work, Due 26 Dec, 7:21 pm IST". Timed work says "30 minutes, timed", and its date is "Start by". Time left rounds down. The clock icon turns amber in the last 24 hours. A stage with no known length shows no length: never guess one.
- **`TaskSteps`:** what happens in a task before it starts, in three steps. Rules that can end the task go in one `warning` *Note* below them, never inside the steps.
- **`StepBar`:** how far along an application is ("Step 2 of 5"). Gone once the decision is out.
- **My applications** opens with *NeedsYou*: the tasks waiting on the candidate, nearest deadline first, then "In progress" and "Finished".
- **An application** says whose turn it is, what happens next, and when to expect a decision: the date the hiring team set, that it is running late once the date passes, or plainly that they haven't given one. Withdraw sits under the steps, away from the main action.
- **The decision date** is set by the manager above the candidate table ("Set a date"). It shows to everyone who applied until outcomes are released.
- **The take-home** reads top to bottom: time, brief, how it's reviewed, hand in. "Hand in" stays at the foot; pressed too early it goes to the missing link or file and says what is needed.

### StatCard and UsageMeter

A dashboard figure, from the section cards in shadcn's dashboard block (`packages/ui/src/blocks/stat-card.tsx`). Used on the admin overview, workspace and AI usage pages and the manager's plan page.

- `CardDescription` with a 16px icon and the label; the value in `font-heading` 3xl, tabular figures; an optional `CardAction` (a plan badge); a footer with the meter and one muted line of context.
- **UsageMeter:** a 2px-high bar on `muted` with the figures in words under it ("1 of 2 listings", "₹0.82 of ₹2,000.00"). The bar is `primary` with room left, `warning-foreground` from 80% and `danger-foreground` when nothing is left, and the text adds "Nearly used" or "All used" in `foreground`, so colour is never the only signal. It is a `meter` with a name ("Listings used") and `aria-valuetext`.
- Money meters pass a `format` (rupees, two decimals) instead of a unit.
- Consumer provides: label, value, icon, meter (`used`, `limit`, `unit`, optional `format` and `label`), hint, action.

### ReasonDialog

The confirm dialog for every admin action that is written to the audit log: suspend, reinstate, grant listings, change a cap or a budget, hide, restore (`packages/ui/src/blocks/reason-dialog.tsx`). Built from shadcn `Dialog`, `Field` and `Textarea`.

- Title names the action and the record ("Hide Senior Backend Engineer?"); the description says what happens and who is told.
- Extra fields (listings to grant, the new cap) sit above the **Reason** textarea, whose description reads "Kept in the audit log with your name." Confirm stays disabled until the reason has three characters and the extra fields are valid.
- Destructive actions (suspend, hide) use the `destructive` button. A refused action keeps the dialog open with the service's message as a `FieldError`.
- Opens as a bottom drawer on phones, like every dialog.
- Consumer provides: trigger, title, description, confirm label, destructive, extra fields, `disabled`, `onConfirm(reason)`.

### Admin app

Operations for Hirevine staff (`apps/admin`), inside `SidebarShell` with Overview, Support, Enquiries, Users, Organisations, Invites, Listings, AI usage, Jobs and Audit log.

- Lists are shadcn tables with a search `InputGroup` above them (debounced; the rows stay while a new search loads, so an open dialog isn't lost). Loading is three `Skeleton` rows; nothing found is an `Empty` with an icon.
- An organisation page: three *StatCard*s (listings, applicant cap, AI spend today), the actions as buttons on the right of the heading, a quota history table (`info` "Admin grant" badges) its people with their roles, and the organisation's listings with applicants against the cap and Hide or Restore.
- Hidden listings carry a `warning` "Hidden" badge with the reason under the title. Jobs show one card per service: `success` "Healthy", `warning` "Needs a look" or `destructive` "Down", failures in a table with Retry, whose result shows beside the button.
- **Docs** start from shadcn's `sidebar-05`: a tree of documents (`Sidebar` with `Collapsible` groups) beside the page, on `background` rather than `sidebar` so the app's own sidebar stays the stronger one. Below `xl` the tree opens in a `Sheet`. ⌘K or Ctrl+K opens the search, a `Dialog` with a `Command` list over every document's text. The library is outline `Item`s with an icon for each group. A document has its headings beside it (folded above it when narrow), with the one being read marked by a `primary` line, and the documents before and after it at its foot.
- The audit log is read-only: when, action, by (an email, or a `secondary` "System" badge), on what, and the reason.

### Support

One set of parts for asking and answering (`packages/ui/src/blocks/support.tsx`).

- **`SupportForm`**: topic and message; `withContact` adds name and email on the public site. What was typed stays when sending fails.
- **`SupportStatusBadge`**: Open (`info`), Answered (`success`), Resolved (`secondary`), each with an icon.
- **`SupportThread`**: the reader's side is neutral and sits right; an admin's note is dashed and labelled "Note, only admins see it". **`SupportComposer`** sits under it.
- **Where:** `AppShell`'s `support` puts "Contact support" at the foot of the sidebar and in the phone's Account tab. The admin inbox uses `selected` filter buttons, and the sidebar counts what waits.

### One-time links

**`LinkDialog`** (`packages/ui/src/blocks/link-dialog.tsx`) shows an invite or reset link the only time it can be shown: a read-only field with Copy, "Open in email app", and a hint saying how long it works. Clicking outside doesn't close it. The pages the links open use the sign-in layout; an invite's address is filled in and read-only.

### Enquiries

**`EnquiryForm`** (`packages/ui/src/blocks/enquiry-form.tsx`) is the hiring teams' contact form on the marketing site: two columns on a desktop, one on a phone, and what was typed stays when sending fails. In the admin app an enquiry reads like a support request, with notes only: New (`info`), Contacted (`warning`), Invited (`success`), Closed (`secondary`).

### Team

The organisation's people (`/team`, for its admins): a table of people with a role badge (`info` Admin, `outline` Member) and a menu of actions, then who is invited. Each action opens a small dialog that says what will change.

### Plan page

The manager's view of their plan (`/plan`, in the sidebar under Listings).

- Two *StatCard*s: listings used of the quota with the plan badge and a meter, and applicants per listing (saying when Hirevine raised it).
- When every listing is used, an `info` note "Need more listings?" with a contact link. The publish refusal links here.
- Applicants by listing: a *UsageMeter* per published listing, "Full: not taking applications" when capped.
- History: every grant and cap change, newest first; Hirevine's changes carry an `info` "Added by Hirevine" badge and the admin's reason.

### Online assessment

The candidate's timed assessment (`/applications/:id/assessment`) and the manager's view of it. Blocks in `packages/ui/src/blocks/assessment.tsx` and `assessment-report.tsx`.

- **AssessmentTimer:** `mm:ss` (or `h:mm:ss`) in `font-heading` tabular figures with a clock icon, from the server's deadline and clock offset, never the device clock alone. `info` with time to spare, `warning` from 5 minutes, `danger` from 1 minute. It is a `timer` named "Time left: 12 minutes left", and a polite live region announces only "5 minutes left" and "Less than a minute left", so screen readers aren't read every second.
- **SaveStatus:** a `status` line: "All answers saved", "Saving…" (spinning icon), and, as a `warning` pill, "Offline: answers are kept on this device and saved when you reconnect" or "Couldn't save just now. Retrying…". The words carry the state, not the colour.
- **QuestionGrid:** a `nav` named "Questions" with "N of M answered" and one numbered button per question: answered ones filled `primary`-tinted, the open one ringed with `aria-current="step"`, each named "Question 6, not answered". Beside the question on desktop, above it on mobile.
- **The page:** a fixed head (save status, timer; the way back is in the top bar), the question and its answer (a radio group of bordered rows for multiple choice; a monospaced `Textarea` with a character count for open answers), and a foot with Previous, Next, "6 of 20" and Submit assessment. Submitting asks first and counts the blank answers. Before starting: the time (`TaskTime`) and three steps (`TaskSteps`); after: a `success` note, or a `warning` note when time ran out. Works at 360px.
- **AssessmentReport:** a `Card` with the score of 100, threshold and recommendation, a `violet` "AI graded" badge (or "Changed by you" after an override), how it was handed in ("Handed in after 12 min of 30 min" or a `warning` "Time ran out: saved answers submitted"), "Reconnected N times", `warning` flag badges in words, answered / multiple choice / open points figures, a `Progress` per skill, then every question in a collapsible row: multiple choice shows the key and the candidate's choice; open answers show the answer, each rubric point with its 0 to 2 and the quote that earned it.
- **Question pool:** a "Question pool" tab on listings with an assessment: notes for writing, waiting for budget or failed, counts by kind, questions dropped by the checks, attempt stats, then each question with skill, difficulty and kind badges and its key (check icon named "Answer key") or rubric.

### InterviewCall

The candidate's AI interview, laid out like a web call (`packages/ui/src/blocks/interview-call.tsx`).

- Before the call: three steps, a `warning` note "What can end the interview early", the device check, consent, and a foot that names what is still missing before Start.
- Two tiles: the AI interviewer (a `violet` orb, always labelled as AI) and the candidate (their camera, seen only by them, or their initials). Whoever is speaking gets a ring and moving level bars.
- The transcript runs beside the tiles on desktop and below them on smaller screens, with warnings and their count ("Off topic 1 of 3") above it. Where there's no voice, the answer box sits under the transcript.
- The call bar holds mute, camera and End interview (which asks first). The header shows the time left. A note says audio and video aren't stored.
- Before starting: device check, the rules, consent.
- Works at 360px wide on a 4G connection. With reduced motion the orb and bars stay still.
- Consumer provides: title, `secondsLeft`, interviewer and candidate state, `transcript`, `warnings`, and slots for `notice`, `controls` and `composer`.

### PipelineCanvas

The pipeline editor and the canvas panel in New listing. React Flow (`@xyflow/react`) with stage nodes drawn as shadcn `Card`s.

- Vertical flow from "Applications open" through each stage to the outcome branches (shortlist message, not-selected message). Default React Flow `Controls` and `MiniMap`.
- Selecting a node centres it, shrinks the canvas to the top half and opens that stage's config in the bottom half (not an overlay). The config footer (Remove stage or Discard, then Apply) stays pinned while fields scroll.
- Nodes the AI changed carry a `violet` "Changed" badge until the recruiter applies or discards them.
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

- Heading: `Sparkles` (16px, `violet` foreground) and "Suggested change". Body: one group per stage, each line with the old value struck through beside the new one ("Time limit ~~30 min~~ 45 min").
- Pointing at a stage in the card rings it in `violet` on the canvas; pressing its name selects it there.
- While pending: `Apply`, or `Apply 3 changes`, and `Discard` (ghost). Apply shows a spinner while it runs.
- Once decided, a badge sits on the right of the heading: "Applied" (`success`), "Undone", "Discarded" or "Replaced by a newer suggestion" (`outline`), "Couldn't apply" (`warning`).
- `Undo` stays on an applied change until something else changes the pipeline. It saves the earlier pipeline as a new version, so History keeps both.
- The nodes it touches carry the `violet` "Changed" badge on the canvas (see *PipelineCanvas*).

### AssistantSteps

What the assistant is doing during a turn (`ChatProgress`): one live line with a spinner ("Building the five-step pipeline"), folded to "5 checks done" above the finished reply. Opening it lists the steps with `Check`, or `CircleAlert` in `destructive` for one that failed.

### ListingEditor

The two-pane screen for one listing (`/listings/$id`), inside `SidebarShell` with `fill`.

- Left: the assistant (`Conversation` + `PromptInput`), with a right border. Follow-ups suggest the next edit.
- Right: `Tabs` for Pipeline (*PipelineCanvas*), Details (the listing fields and policy flags) and History (one row per version with what changed). The Details tab shows a `warning` count badge while flags are open.
- Top bar action: Publish (`Send` icon), or a `success` "Published v3" badge once live.
- A listing that was just drafted draws its stages one after another, once.
- Loading: two `Skeleton` blocks in the same 2:3 split. Errors: a `danger` *Note* at the top of the pane they belong to.

### PolicyFlag

A JD line that can screen people out on a protected trait (age, gender, nationality, language, religion, caste, marital status, disability, appearance), shown in the chat under the draft and in the Details tab (`FlaggedLine`).

- Each flag is a bordered row: a `warning` badge with the category, the line struck through beside the suggested wording, why it matters, then "Use suggestion" and "Keep with a reason".
- Use suggestion changes the text in one step. A toast offers Undo.
- Keep with a reason opens a `Dialog`: the quote, a `Textarea` (10 to 500 characters) and "Keep it". The reason is stored with the listing and shown under "Kept with a reason".
- Editing the description and saving clears a flag too. Publish is blocked while any flag is open.

### Publish dialog

Publishing works from the top bar (a `Dialog`) and from the chat (a card, when the recruiter says "looks good"). Both show the same `Checklist`: title, description, flagged lines and pipeline, with a button on each open item that goes to its fix.

- Title "Publish this listing?" or "Not ready to publish"; in the chat, "Ready to publish" or "Before you publish".
- At the plan limit: a `danger` *Note* "Your plan allows 2 listings" with links to the plan and to contact us. The draft is saved. Success: a `success` *Note* "Listing published" and "Candidates can apply now."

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
| Signed in | Light, Dark and System as a radio group in the user menu (`DropdownMenuRadioGroup`): at the foot of the sidebar, or the phone's Account tab. Dark is selected by default |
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

A colour-coded callout for information that sits above or inside a screen: deadlines, warnings, confirmations, AI notices. Built on shadcn `Alert` (`AlertTitle`, `AlertDescription`) with Hirevine's status colours.

**Install:** `npx shadcn@latest add alert`, then add `warning`, `success`, `info`, `violet` and `danger` variants (`bg-{name} text-{name}-foreground border-current/20`).

- **The colour says what kind of note it is.** `warning` (amber) for anything that needs attention or is due, `success` (emerald) for good news, `info` (sky) for neutral explanations, `violet` for AI notices, `danger` for something that blocks progress. Never pick a colour for decoration.
- **The icon is part of the heading,** on the same line as the title, not in a separate column. Lucide at 16px: `TriangleAlert`, `Check`, `Info`, `Sparkles`, `CircleX`.
- One optional action on the right, as an outline button in the note's own colour. On mobile the action wraps below the text.
- Use a note instead of a side card for things like due dates and next steps: put it at the top of the screen it belongs to.
- Consumer provides: variant, icon, title, optional description, optional action.

### Empty

What a screen or region shows when it has nothing in it yet. Built on shadcn `Empty` (`EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`, `EmptyContent`) with an `align` option.

**Install:** `npx shadcn@latest add empty`, then add `align` (`start` by default, or `center`) to `Empty`.

- **An empty state starts where the content would start.** On a page or a section, use the default `start` layout: a borderless card panel that fills the width of the content column, sits right under the heading, and is left-aligned. It never floats in the middle of a page.
- **Centre only inside edges.** Use `align="center"` only inside a region that already has edges of its own: a table body, a board column, a pane, a dialog or a popover.
- **Order:** an icon in a 40px muted tile (Lucide at 20px, in muted text colour), a title that says what is missing ("No applications yet"), one or two sentences on what will appear and how, then actions.
- **Actions:** at most one primary action that fills the space (Copy link, Create listing) and one ghost action. With no useful action, leave it out; don't add a button for the sake of it. Filtered views get an outline "Clear filters".
- Not for errors (use a `danger` `Note`) or loading (use `Skeleton`).
- Consumer provides: icon, title, description, optional actions, align.

### AppPane

The full-height screen frame for the candidate app, so the site feels like an application rather than a page. Composed from shadcn `Card` parts; no new component.

- **Head:** back link, title and one line of meta, plus any step indicator.
- **Body:** scrolls on its own. Content spans the full width with 32px gutters (24px tablet, 16px mobile); no centred max-width column.
- **Foot:** pinned at the bottom with the main action last (Apply, Submit, Start interview), and a short hint on the left.
- The pane fills the height and width below the top bar on every screen size, edge to edge with no outer padding, radius or shadow. The content inside spans the full width too, with only the standard gutters.
- No side cards next to the pane. Supporting information goes in a `Note` at the top of the body. The one exception is the online assessment, which keeps a question grid beside the question pane on desktop, separated by a border instead of a gap.
- Used by: listing detail, apply, take-home, online assessment, interview check, outcomes and notifications.

### Charts

shadcn charts (`chart`, built on Recharts 3) with their default styles and the `chart-1` to `chart-5` colours, in
`packages/ui/blocks/analytics.tsx` (Phase 8). Each sits in a `ChartCard` (title, one-line description, an optional
action such as the period toggle) and has a screen-reader table with the same numbers.

- **`VolumeChart`** (area) for volume over time: applications per day, with a Daily/Weekly `Toggle`.
- **`AgreementRadial`** (radial) for a single percentage (AI agreement), with "N of M decisions matched" below.
- **`FunnelChart`** (horizontal bar) for the pipeline funnel: applied, then reached and completed each stage, then shortlisted.
- **`ScoreHistogram`** (bar) for score spreads, with the threshold as a reference line; bars at or above it in orange (`chart-2`), below in slate blue (`chart-1`).
- **`StageTimeChart`** (bar) for median days in each stage and to hand in.
- **`FairnessTable`** (a table, not a chart) for pass rates per stage, marking a stage "Worth a review" when its rate is under half the others'.
- Radar (rubric averages) and donut (applicant sources) are specified but not built: no source tracking yet, and rubric averages live on the candidate report.
- One idea per chart. Legends under the plot, tooltips on hover.

### Toggle

A small `ButtonGroup` of outline buttons with `aria-pressed`, for switching a view in place (7, 30 or 90 days;
daily or weekly). Use it instead of `Tabs` when nothing below is a tab panel: tabs need `aria-controls` targets,
and axe flags them otherwise.

### Reports

`packages/ui/blocks/report.tsx`: `ReportBody` draws a saved report as one page without cards, so it prints as it reads:
figures under a hairline, then charts, tables and notes under section headings. Manager sidebar: **Reports**
(`FileText`) after Analytics. Print styles are in the manager app's `styles.css`.

### Analytics pages

Manager sidebar: **Analytics** (`ChartColumn` icon) between Listings and Plan. The overview has stat cards
(applicants, in progress, shortlisted, listings), applications per day, a workspace funnel and a listings table;
each listing's page (from **Analytics** on the candidates board) has stat cards with the cap meter, the funnel and
AI agreement side by side, then applications per day and time in each stage, score spreads per stage, the final
score spread after release, and the fairness table. The admin app's **AI usage** adds "Cost per candidate": three
stat cards (AI, voice, per candidate) and a table per listing.
