-- The Engineering section: the roadmap board, and what we know about the vendors we run on.
create table roadmap_cards (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(title) between 1 and 160),
  track       text not null check (track in ('polish', 'run', 'prove', 'beyond')),
  status      text not null default 'later' check (status in ('later', 'next', 'doing', 'done')),
  -- Its place in the column, from the top. The column is renumbered on every move.
  position    integer not null default 0,
  notes       text not null default '' check (length(notes) <= 4000),
  -- The issue or pull request, or nothing.
  link        text check (link ~ '^https://' and length(link) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index roadmap_cards_column on roadmap_cards (status, position);

-- A usage figure an admin copied from a vendor's dashboard, and our limit where the plan differs from the free one.
create table vendor_figures (
  vendor      text not null,
  figure      text not null,
  value       double precision check (value >= 0),
  value_at    timestamptz,
  max_value   double precision check (max_value > 0),
  primary key (vendor, figure)
);

-- The latest answer from each vendor, so opening the page doesn't ask them all every time.
create table vendor_readings (
  source      text primary key,
  -- The last good answer. It stays when a later check fails.
  payload     jsonb,
  read_at     timestamptz,
  error       text,
  checked_at  timestamptz not null default now()
);

alter table roadmap_cards enable row level security;
alter table vendor_figures enable row level security;
alter table vendor_readings enable row level security;
create policy roadmap_cards_admin on roadmap_cards for all
  using (hirevine.is_admin()) with check (hirevine.is_admin());
create policy vendor_figures_admin on vendor_figures for all
  using (hirevine.is_admin()) with check (hirevine.is_admin());
create policy vendor_readings_admin on vendor_readings for all
  using (hirevine.is_admin()) with check (hirevine.is_admin());

-- The board starts with the roadmap's items (docs/product/hirevine-roadmap.md).
insert into roadmap_cards (title, track, status, position, notes, link) values
  ('Motion in the platform apps', 'polish', 'done', 0,
   'Pages, tabs, lists, panels and stages move, from one settings file. Each person can choose Full, Reduced or Off.',
   'https://github.com/deagleSC/hirevine/pull/103'),
  ('Load animations on the marketing site', 'polish', 'done', 1,
   'Every page has one. It plays once.', 'https://github.com/deagleSC/hirevine/pull/103'),
  ('Organisations and invite-only access', 'run', 'done', 2,
   'Invites, admins and members, and enquiries from hiring teams.', 'https://github.com/deagleSC/hirevine/pull/102'),
  ('Landing page without scroll on desktop', 'polish', 'done', 3, '', 'https://github.com/deagleSC/hirevine/pull/102'),
  ('Hiring teams page hero', 'polish', 'done', 4, '', 'https://github.com/deagleSC/hirevine/pull/102'),
  ('Speed baseline', 'run', 'done', 5, 'The first figures for item 7. Measure again with pnpm speed.',
   'https://github.com/deagleSC/hirevine/pull/102'),
  ('Engineering section in the admin app', 'run', 'doing', 0,
   'This board, the docs and observability.', 'https://github.com/deagleSC/hirevine/pull/104'),
  ('Google Analytics on the marketing site', 'run', 'next', 0,
   'Consent banner first, then a page here that shows visits beside enquiries and sign-ups. The privacy page changes in '
   'the same release.', null),
  ('Speed fixes and budgets', 'run', 'next', 1,
   'Slow first requests after a quiet spell, large first downloads in the candidate and manager apps, and a check that '
   'fails a pull request over budget.', null),
  ('AI check on the real model', 'prove', 'later', 0, 'The listing builder scores 90% or more.', null),
  ('Trials with five managers and five candidates', 'prove', 'later', 1,
   'All ten finish without help, or what stopped them is fixed.', null),
  ('Compliance basics', 'prove', 'later', 2,
   'Notices, consent, retention purge, data export and deletion, grievance contact, breach runbook.', null),
  ('Ready to operate', 'prove', 'later', 3,
   'Alerts and runbooks, a tested backup restore, and a check of Vercel''s non-commercial terms.', null),
  ('Closed pilot', 'prove', 'later', 4, '3 to 5 companies each finish a real hire.', null),
  ('Domain and email', 'beyond', 'later', 5, 'First after the MVP, because public sign-ups can''t rely on an admin.', null),
  ('Public launch', 'beyond', 'later', 6, 'Starts when pilots have finished real hires.', null),
  ('Paid plans', 'beyond', 'later', 7, 'Razorpay, commercial hosting and paid models.', null),
  ('Depth and teams', 'beyond', 'later', 8, 'More roles, integrations and better retrieval, one item at a time.', null),
  ('AWS migration', 'beyond', 'later', 9, 'When cost, limits or an enterprise buyer calls for it.', null),
  ('Reach', 'beyond', 'later', 10, 'WhatsApp, Indian languages, non-tech roles and new markets.', null);
