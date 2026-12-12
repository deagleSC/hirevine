# hirevine design system

hirevine is stock **shadcn/ui** (new-york style, Neutral base) with a blue primary, a small secondary palette, borderless cards and Montserrat headings. Dark mode is the default. Use shadcn components, shadcn blocks and Vercel AI Elements as they ship, and change only what this document lists. Anything not covered here follows shadcn defaults.

Brand matters (logo, voice, India-first copy) are in the companion *hirevine brand kit*.

## 1. What differs from shadcn

1. **Primary is blue.** `primary` is #3B82F6 (Tailwind blue-500) in light and a slightly lifted #4F8EF7 in dark, with white `primary-foreground`. `ring` is #60A5FA (blue-400). Everything else is shadcn's Neutral base colour, unchanged.
2. **Dark is the default theme.** The app opens in shadcn's dark Neutral. People switch between Light, Dark and System from the theme options in the user menu (the sidebar footer in the app).
3. **Secondary palette.** Six soft colour pairs from Tailwind's palette for status and categories: `success` (emerald), `warning` (amber), `info` (sky), `violet`, `teal`, `rose`. Each is a background token plus a `-foreground` token for text on it. Charts use blue, teal, violet, amber and rose.
4. **Cards have no border.** `Card` drops `border shadow-sm` for `shadow-card`, a soft two-layer shadow.
5. **Fonts are Montserrat and Inter.** Montserrat (`--font-heading`) for headings, buttons, tabs, labels and nav; Inter (`--font-sans`) for body and component text; Geist Mono for code and IDs.
6. **Logo and voice** are hirevine's own (see the hirevine brand kit).

That's all. Radius (`radius` 0.625rem), spacing and every other component style are shadcn and Tailwind defaults.

## 2. Colour

- Use the shadcn tokens through Tailwind classes: `bg-background`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `border`, `bg-muted`. Never hard-code colours.
- Blue means "act here": the main button, links, the selected checkbox, focus rings. Keep one `default` (blue) button per screen.
- Sidebar nav items stay in `sidebar-foreground` (white in dark). The active item is marked with the `sidebar-accent` background, never with blue text.
- **Status** uses the secondary palette on badges: `success` for good outcomes, `warning` for things that need attention soon, `info` for scheduled or in-progress, `destructive` for errors and final rejections. Always add a Lucide icon and a word, so colour is never the only signal.
- **Categories** use `violet` (anything AI-generated), `teal` (take-home and assessment stages) and `rose` (interview stages). Keep a stage's colour the same everywhere: badge, pipeline column dot, chart series. `rose` is never used for errors.
- Put text in `{name}-foreground` on its `{name}` background (4.5:1 or better in both themes). Don't use the palette for large areas or buttons; buttons stay shadcn's variants.
- Charts use `chart-1` to `chart-5`: blue, teal, violet, amber, rose.
- Dark mode is shadcn's dark Neutral and is the default (`next-themes` with `defaultTheme="dark"`). The theme options (Light, Dark, System) live in the user menu.
- Contrast: white on `primary` is 3.7:1 (light) and 3.2:1 (dark). That passes the 3:1 bar for bold UI text, so button labels (14px medium Montserrat) are fine, but never put body copy on `primary`. `muted-foreground` is 4.7:1 on `background` but only 4.35:1 on `muted` in light mode (a shadcn default), so don't put body text in `muted-foreground` on `muted`.

### Colour tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--background` | `oklch(1 0 0)` | `oklch(0.145 0 0)` | Page background (shadcn neutral). |
| `--foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Default text on background, card and popover. |
| `--card` | `oklch(1 0 0)` | `oklch(0.205 0 0)` | Card surface. |
| `--card-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Text on card. |
| `--popover` | `oklch(1 0 0)` | `oklch(0.205 0 0)` | Menus, popovers, command palette. |
| `--popover-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Text on popover. |
| `--primary` | `#3b82f6` | `#4f8ef7` | hirevine blue (Tailwind blue-500 in light, a slightly lifted #4F8EF7 in dark). Default buttons, active states, links. The main change from shadcn neutral. |
| `--primary-foreground` | `#ffffff` | `#ffffff` | Text on primary: white (3.7:1 light, 3.2:1 dark). Meets the 3:1 large/bold UI text bar; button labels are 14px medium Montserrat, so keep them short and never put body copy on primary. |
| `--secondary` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | Secondary buttons and badges, user chat bubbles. |
| `--secondary-foreground` | `oklch(0.205 0 0)` | `oklch(0.985 0 0)` | Text on secondary. |
| `--muted` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | Muted backgrounds: tabs list, skeletons, code. |
| `--muted-foreground` | `oklch(0.556 0 0)` | `oklch(0.708 0 0)` | Secondary text on background and card (4.7:1 light, 7.1:1 dark). shadcn default; only 4.35:1 on muted in light, so keep body copy off muted. |
| `--accent` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | Hover state of ghost buttons, menu items, rows. |
| `--accent-foreground` | `oklch(0.205 0 0)` | `oklch(0.985 0 0)` | Text on accent. |
| `--destructive` | `oklch(0.577 0.245 27.325)` | `oklch(0.704 0.191 22.216)` | Destructive buttons, errors, invalid fields. |
| `--border` | `oklch(0.922 0 0)` | `#ffffff1a` | Borders and dividers. |
| `--input` | `oklch(0.922 0 0)` | `#ffffff26` | Input borders (shadcn default). |
| `--ring` | `#60a5fa` | `#60a5fa` | Focus ring (blue-400), used as ring-ring/50 at 3px per shadcn. |
| `--chart-1` | `#3b82f6` | `#4f8ef7` | Chart series 1 (blue-500): the role or candidate in focus. |
| `--chart-2` | `#14b8a6` | `#14b8a6` | Chart series 2 (teal-500). |
| `--chart-3` | `#8b5cf6` | `#8b5cf6` | Chart series 3 (violet-500). |
| `--chart-4` | `#f59e0b` | `#f59e0b` | Chart series 4 (amber-500). |
| `--chart-5` | `#f43f5e` | `#f43f5e` | Chart series 5 (rose-500). |
| `--success` | `#d1fae5` | `#022c22` | Positive status: Advanced, Offer accepted, Passed. Background of the badge, chip or avatar (emerald-100 light, emerald-950 dark). |
| `--success-foreground` | `#047857` | `#6ee7b7` | Text and icons on success (emerald-700 light, emerald-300 dark; 4.5:1 or better). |
| `--warning` | `#fef3c7` | `#451a03` | Needs attention: Due soon, SLA at risk, Low confidence. Background of the badge, chip or avatar (amber-100 light, amber-950 dark). |
| `--warning-foreground` | `#b45309` | `#fcd34d` | Text and icons on warning (amber-700 light, amber-300 dark; 4.5:1 or better). |
| `--info` | `#e0f2fe` | `#082f49` | Neutral information: Scheduled, In progress, Invited. Background of the badge, chip or avatar (sky-100 light, sky-950 dark). |
| `--info-foreground` | `#0369a1` | `#7dd3fc` | Text and icons on info (sky-700 light, sky-300 dark; 4.5:1 or better). |
| `--violet` | `#ede9fe` | `#2e1065` | Category colour: AI-generated items (AI screened, AI summary), assessment tags. Background of the badge, chip or avatar (violet-100 light, violet-950 dark). |
| `--violet-foreground` | `#6d28d9` | `#c4b5fd` | Text and icons on violet (violet-700 light, violet-300 dark; 4.5:1 or better). |
| `--teal` | `#ccfbf1` | `#042f2e` | Category colour: take-home and assessment stages, skill tags. Background of the badge, chip or avatar (teal-100 light, teal-950 dark). |
| `--teal-foreground` | `#0f766e` | `#5eead4` | Text and icons on teal (teal-700 light, teal-300 dark; 4.5:1 or better). |
| `--rose` | `#ffe4e6` | `#4c0519` | Category colour: interview stages, referral source tags. Not for errors (use destructive). Background of the badge, chip or avatar (rose-100 light, rose-950 dark). |
| `--rose-foreground` | `#be123c` | `#fda4af` | Text and icons on rose (rose-700 light, rose-300 dark; 4.5:1 or better). |
| `--sidebar` | `oklch(0.985 0 0)` | `oklch(0.205 0 0)` | Sidebar background. |
| `--sidebar-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Sidebar text, including nav items. The active item uses sidebar-accent, never blue text. |
| `--sidebar-primary` | `#3b82f6` | `#4f8ef7` | Primary elements in the sidebar: the New listing button and the plan meter. |
| `--sidebar-primary-foreground` | `#ffffff` | `#ffffff` | Text on sidebar-primary. |
| `--sidebar-accent` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | Hovered and active nav item. |
| `--sidebar-accent-foreground` | `oklch(0.205 0 0)` | `oklch(0.985 0 0)` | Text on sidebar-accent. |
| `--sidebar-border` | `oklch(0.922 0 0)` | `#ffffff1a` | Sidebar border. |
| `--sidebar-ring` | `#60a5fa` | `#60a5fa` | Focus ring in the sidebar. |

## 3. Typography

- **Montserrat** (`--font-heading`) for headings, buttons, tabs, form labels, nav items and big numbers. **Inter** (`--font-sans`) for body text, table cells, inputs and descriptions. **Geist Mono** for code and IDs. Use `tabular-nums` for columns of numbers.
- Use shadcn's typography recipes, with Montserrat on headings: `h1` text-4xl bold, `h2` text-3xl semibold, `h3` text-2xl semibold, `h4` text-xl semibold, `lead` text-xl muted, `p` leading-7, `small` text-sm medium. Component text is `text-sm`.
- Marketing heroes go up to 64px Montserrat bold with -0.04em tracking.
- Sentence case for titles, buttons, tabs and menu items.

| Style | Font | Size / line height | Weight | Tracking | Use |
| --- | --- | --- | --- | --- | --- |
| `h1` | Montserrat | 36px / 40px | 700 | -0.025em | shadcn h1: text-4xl font-bold tracking-tight in Montserrat (marketing heroes go to 64px). One per page. |
| `h2` | Montserrat | 30px / 36px | 600 | -0.025em | shadcn h2: text-3xl font-semibold tracking-tight. Page titles. |
| `h3` | Montserrat | 24px / 32px | 600 | -0.025em | shadcn h3: text-2xl font-semibold tracking-tight. Sections. |
| `h4` | Montserrat | 20px / 28px | 600 | -0.025em | shadcn h4: text-xl font-semibold tracking-tight. Sub-sections, dialog titles use text-lg. |
| `lead` | Inter | 20px / 28px | 400 | 0 | shadcn lead: text-xl text-muted-foreground. Intro under a page or hero title. |
| `p` | Inter | 16px / 28px | 400 | 0 | shadcn p: leading-7. Long-form text and AI responses. |
| `text-sm` | Inter | 14px / 20px | 400 | 0 | Default component text (buttons, inputs, tables, menus). |
| `small` | Inter | 14px / 14px | 500 | 0 | shadcn small / Label: text-sm font-medium leading-none. |
| `text-xs` | Inter | 12px / 16px | 500 | 0 | Badges, timestamps, chart axes. |
| `code` | Geist Mono | 14px / 20px | 400 | 0 | shadcn inline code (font-mono text-sm, bg-muted, rounded) and take-home code. |

Font stacks: `--font-heading: "Montserrat", ui-sans-serif, system-ui, sans-serif`; `--font-sans: "Inter", ui-sans-serif, system-ui, sans-serif`; `--font-mono: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace`.

## 4. Spacing, radius, shadows

- Tailwind spacing scale; borderless cards (`shadow-card`) use shadcn's `p-6`/`gap-6`.
- **No max-width on app pages.** Content fills the space next to the sidebar, with `p-8` (32px) on desktop and tablet and `p-4` (16px) on mobile. Marketing pages use the same 32px/16px gutters.
- **The page never scrolls; sections do.** App screens are a fixed viewport (`h-svh`): the sidebar and the top bar stay put and only the main area, a table, a chat or a config panel scrolls. Footers with the main action (config panels, mobile bottom bars) stay pinned.
- **Three breakpoints.** Desktop (1100px and up): full `sidebar-07`. Tablet (641 to 1099px): the sidebar collapses to its icon rail. Mobile (640px and below): the sidebar becomes a sheet behind the menu button, candidate pages get a bottom tab bar, and toolbar buttons with an icon drop their label.
- Start every screen from a shadcn block: `sidebar-07` for the app shell, `dashboard-01` for the recruiter home, `login-02` for sign-in (full-screen split). See section 6, Setup.
- Candidate-facing pages must work at 360px wide on a mid-range Android phone over 4G.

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
| `radius` | 0.625rem | shadcn base --radius (10px). |
| `radius-sm` | 6px | calc(var(--radius) - 4px): badges, checkboxes. |
| `radius-md` | 8px | calc(var(--radius) - 2px): buttons, inputs, menu items. |
| `radius-lg` | 10px | var(--radius): tabs list, popovers. |
| `radius-xl` | 14px | calc(var(--radius) + 4px): cards, dialogs, prompt input. |

| Shadow | Light | Dark | Use |
| --- | --- | --- | --- |
| `shadow-xs` | `0 1px 2px 0 rgba(0,0,0,0.05)` | `0 1px 2px 0 rgba(0,0,0,0.05)` | Inputs, outline buttons (Tailwind default). |
| `shadow-sm` | `0 1px 3px 0 rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)` | `0 1px 3px 0 rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)` | Cards (Tailwind default). |
| `shadow-card` | `0 1px 2px rgba(0,0,0,0.04), 0 2px 8px rgba(0,0,0,0.06)` | `0 1px 2px rgba(0,0,0,0.4), 0 2px 8px rgba(0,0,0,0.3)` | Borderless cards (hirevine replaces Card's border + shadow-sm with this). |
| `shadow-md` | `0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1)` | `0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1)` | Popovers, dropdowns (Tailwind default). |
| `shadow-lg` | `0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)` | `0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)` | Dialogs, sheets (Tailwind default). |

## 5. Icons

- Lucide (`lucide-react`), shadcn's default, at its default 16px in controls.
- AI-generated things are marked with `Sparkles` and a word ("AI summary", "AI screened"). No emoji in product text.

## 6. Setup

### Install

```bash
npx shadcn@latest init        # style: new-york, base colour: Neutral
npx ai-elements@latest        # AI Elements into components/ai-elements
```

Put `components/ui`, `components/ai-elements` and `globals.css` in a shared package so the Vite microfrontends and the Next.js marketing site use the same copies.

### globals.css

Keep everything `shadcn init` generates for Neutral. Change only these lines, in both `:root` and `.dark`:

```css
:root {
  --primary: #3b82f6;                 /* blue-500 */
  --primary-foreground: #ffffff;
  --ring: #60a5fa;                    /* blue-400 */
  --sidebar-primary: #3b82f6;
  --sidebar-primary-foreground: #ffffff;
  --sidebar-ring: #60a5fa;
  --font-heading: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
}
.dark {
  --primary: #4f8ef7;                 /* lifted blue for dark surfaces */
  --primary-foreground: #ffffff;
  --ring: #60a5fa;
  --sidebar-primary: #4f8ef7;
  --sidebar-primary-foreground: #ffffff;
  --sidebar-ring: #60a5fa;
  --chart-1: #4f8ef7;
}
@theme inline {
  --font-heading: var(--font-heading);
}
```

Set `defaultTheme="dark"` on next-themes' `ThemeProvider` (`enableSystem` stays on so System works).

Then add hirevine's secondary palette and card shadow (hex values for both themes are in `project/tokens.css`):

```css
:root {
  --success: #d1fae5; --success-foreground: #047857;
  --warning: #fef3c7; --warning-foreground: #b45309;
  --info:    #e0f2fe; --info-foreground:    #0369a1;
  --violet:  #ede9fe; --violet-foreground:  #6d28d9;
  --teal:    #ccfbf1; --teal-foreground:    #0f766e;
  --rose:    #ffe4e6; --rose-foreground:    #be123c;
  --chart-1: #3b82f6; --chart-2: #14b8a6; --chart-3: #8b5cf6; --chart-4: #f59e0b; --chart-5: #f43f5e;
  --shadow-card: 0 1px 2px rgba(0,0,0,0.04), 0 2px 8px rgba(0,0,0,0.06);
}
.dark {
  --success: #022c22; --success-foreground: #6ee7b7;
  --warning: #451a03; --warning-foreground: #fcd34d;
  --info:    #082f49; --info-foreground:    #7dd3fc;
  --violet:  #2e1065; --violet-foreground:  #c4b5fd;
  --teal:    #042f2e; --teal-foreground:    #5eead4;
  --rose:    #4c0519; --rose-foreground:    #fda4af;
  --shadow-card: 0 1px 2px rgba(0,0,0,0.4), 0 2px 8px rgba(0,0,0,0.3);
}
@theme inline {
  --color-success: var(--success); --color-success-foreground: var(--success-foreground);
  /* …same for warning, info, violet, teal, rose */
  --shadow-card: var(--shadow-card);
}
```

### Two component edits

- `card.tsx`: replace `border shadow-sm` with `shadow-card` in the `Card` root.
- `badge.tsx`: add `success`, `warning`, `info`, `violet`, `teal`, `rose` variants, each `bg-{name} text-{name}-foreground`.

(Applying `font-heading` to headings and buttons is a class on the element, not a restyle.)

### Fonts

- Next.js: `next/font/google` with `Montserrat` (variable `--font-heading`) and `Inter` (variable `--font-sans`), and `GeistMono` from `geist/font/mono`.
- Vite: `npm i @fontsource-variable/montserrat @fontsource-variable/inter geist` and import them once in the shell, or use the copies in the design system's `fonts/` with the `@font-face` rules in `tokens.css`.
- Apply `font-heading` to `h1`–`h4`, `Button`, `TabsTrigger`, `Label`, sidebar menu buttons and stat numbers.

### Components and blocks

Install stock components and don't restyle them beyond the two edits above. If a component needs a change, change its props or composition, not its classes.

| Surface | Start from |
| --- | --- |
| App shell | `sidebar-07` |
| Recruiter home | `dashboard-01` |
| Sign-in / sign-up | `login-02` (full screen: logo panel left, form right; form only on tablet and mobile) |
| Marketing landing | A hero only: headline and two row links, "For hiring teams" and "For jobseekers" |
| Hiring teams and jobseekers pages | Text-first sections: hero, one product frame, labelled rows (how it works, points, results, pricing, FAQ), closing line |
| Pipeline editor | React Flow (`@xyflow/react`) canvas with shadcn `Card` nodes |
| New listing | AI Elements chat; the pipeline canvas opens as a right panel (desktop), a `Dialog` (tablet) or a bottom `Drawer` (mobile) |
| Pagination | shadcn `Pagination` with arrow buttons only (first, previous, next, last), no "Previous"/"Next" words |
| Candidate list | Data Table recipe (`table` + TanStack) |
| Forms and settings | `form`, `input`, `select`, `textarea`, `switch` |
| Confirmations | `alert-dialog` |
| Notifications | `sonner` |
| Pipeline board | `card` + `@dnd-kit/core` (check the registry directory for a kanban block first) |

### AI Elements

| hirevine surface | Components |
| --- | --- |
| JD-to-pipeline assistant, "Ask about this candidate" | `conversation`, `message`, `prompt-input`, `suggestion` |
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

- `default` (blue) for the one main action on a screen. Use `outline` or `secondary` for the rest, `ghost` for toolbar and icon buttons, `link` for inline navigation, `destructive` for reject or delete (always behind a confirmation dialog).
- Sizes `default` (36px), `sm` (32px) in tables and toolbars, `icon` for icon-only buttons (add `aria-label`).
- Labels start with a verb, in sentence case: "Advance to interview", "Send invite". Bulk actions include the count.
- Consumer provides: `variant`, `size`, `children`, `asChild` for links, `disabled`.

### Badge

shadcn `Badge` with its four variants plus six hirevine colour variants from the secondary palette.

**Install:** `npx shadcn@latest add badge`, then add `success`, `warning`, `info`, `violet`, `teal`, `rose` to `badgeVariants` as `bg-{name} text-{name}-foreground`.

- **Status:** `success` (Advanced, Offer accepted), `warning` (Due soon, SLA at risk), `info` (Scheduled, Invited), `destructive` (errors, final rejection). Always with an icon and a word, so colour is never the only signal.
- **Categories:** `violet` marks AI-generated items, `teal` take-home and assessment stages, `rose` interview stages. Use the same colour for a stage everywhere (badge, column dot, chart).
- `default` (blue) only for "New" and counts that need attention; `outline` and `secondary` for plain labels.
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

- No border: hirevine's `card.tsx` replaces `border shadow-sm` with `shadow-card` (a soft two-layer shadow). Otherwise as shipped: `rounded-xl`, 24px padding. Status goes in `CardAction` as a `Badge`; actions in `CardFooter`, main action last.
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

- Header: workspace switcher with the hirevine mark, then the New listing button. Groups: Hiring (Home, Listings, Candidates, Analytics) and Workspace (Notifications, Plan and usage, Settings). Footer: plan meter and the user menu with the theme options.
- Nav items use `sidebar-foreground`; the active one gets the `sidebar-accent` background. On tablet the sidebar is an icon rail; on mobile it is a sheet.
- Each MFE renders inside `SidebarInset`. For the recruiter home page, start from `dashboard-01`.
- Consumer provides: nav items with Lucide icons and routes, active route, user, workspace.

### PipelineBoard

The role pipeline as a kanban board. Built only from shadcn parts (`Card`, `Badge`, `ScrollArea`, `DropdownMenu`) and `@dnd-kit/core`; check the shadcn registry directory for a kanban block before building it yourself.

- Columns on `muted`, each headed by a dot in its stage colour (`violet` AI screen, `teal` take-home, `rose` interview). Borderless cards with `shadow-card`: name, city · notice period, score, and at most one badge.
- A dragged card lifts to `shadow-lg`. Moving a card into a stage that emails the candidate opens a confirmation dialog first.
- Keyboard support through dnd-kit's keyboard sensor, with moves announced in a live region.
- Consumer provides: stages, candidates per stage, `onMove(candidateId, toStage)`.

### ScoreCard

Rubric score for a take-home, assessment or AI interview. Built from shadcn `Card`, `Progress`, `Badge` and `Sheet`.

- Overall score at the top, then one row per criterion with a `Progress` bar, the score and a one-line piece of evidence.
- AI scores show a `violet` "AI scored, needs review" badge until a recruiter confirms. Adjusting a score asks for a short reason, which is logged.
- Clicking a criterion opens the evidence (code lines, transcript timestamps) in a `Sheet`.
- Consumer provides: criteria with score, max and evidence; overall score; confirm and adjust handlers.

### VoiceInterview

The candidate's AI interview, laid out like a web call. Built from shadcn `Card`, `Button` and `AlertDialog`; check the AI Elements registry for voice components first.

- Two tiles side by side on desktop, stacked on tablet and mobile: the AI interviewer (an animated `primary` orb, labelled "Hirevine interviewer · AI") and the candidate (their initials, labelled "(you)").
- Whoever is speaking gets a `ring` outline on their tile: the AI orb pulses while the AI talks, and the candidate's tile shows a ring and live level bars while they talk.
- The call bar holds only a "Transcribed, audio not stored" note and End interview (with confirmation). The header shows time left. No current question, question count, topic, transcript, pause or mute.
- The screen is full height with no scroll.
- Always say it is an AI. Before starting: mic check, quiet-room reminder, consent.
- Must work at 360px wide on a 4G connection; with reduced motion turned on, the orb and bars stay still.
- Consumer provides: session state, who is speaking, input level, time left, end handler.

### PipelineCanvas

The pipeline editor and the canvas panel in New listing. React Flow (`@xyflow/react`) with stage nodes drawn as shadcn `Card`s.

- Vertical flow from "Applications open" through each stage to the outcome branches (shortlist message, not-selected message). Default React Flow `Controls` and `MiniMap`.
- Selecting a node centres it, shrinks the canvas to the top half and opens that stage's config in the bottom half (not an overlay). The config footer (Remove stage or Discard, then Apply) stays pinned while fields scroll.
- Nodes the AI changed carry a `violet` "Changed" badge until the recruiter applies or discards them.
- Consumer provides: stages, selected stage, change set, apply and discard handlers.

### Theme options

Light, Dark and System as a radio group inside the sidebar footer's user menu (`DropdownMenuRadioGroup`), between the account items and Log out. Dark is selected by default.

### Message

AI Elements `Conversation`, `Message`, `MessageResponse`, `MessageActions`, `Suggestion` and `InlineCitation`, with their default styles.

**Install:** `npx ai-elements@latest add conversation message suggestion inline-citation`

- Used for the JD-to-pipeline assistant and "Ask about this candidate".
- Keep the defaults: user messages in a `secondary` bubble on the right, assistant messages as plain text.
- Every claim about a candidate cites its source (take-home question, transcript timestamp, résumé section).
- The assistant must never infer age, gender, caste, religion or college tier.
- Consumer provides: `messages` and `status` from the AI SDK's `useChat`, citation targets, suggestions.

### PromptInput

AI Elements `PromptInput` with its default styles: the one composer for hirevine's AI.

**Install:** `npx ai-elements@latest add prompt-input`

- Footer tools: add attachments (JDs, résumés), a `PromptInputSelect` for the role or candidate being discussed, then `PromptInputSubmit`.
- Placeholder: "Paste a job description or ask about a candidate…". Enter sends, Shift+Enter adds a new line.
- Consumer provides: `onSubmit`, `status`, context options, accepted file types.

### ReasoningAndTools

AI Elements `Reasoning` and `Tool` (plus `Task` for step lists), with their default styles.

**Install:** `npx ai-elements@latest add reasoning tool task`

- Recruiters can open the reasoning behind a suggestion; candidates never see it.
- Tool status uses the component's built-in badges (pending, running, completed, error).
- When generation finishes, the result (stages, rubric, questions) appears in a `Card` with Accept and Edit actions. Nothing is applied without the recruiter.
- Consumer provides: reasoning text and streaming state, tool parts from the AI SDK message.
