-- Plan: the plans, each workspace's listing quota as a history of grants, applicant caps, listing
-- reservations and applicant counters, and the daily AI usage and budgets. Grants, cap changes and
-- budget changes are append-only: the current value is the sum (grants) or the latest row (caps, budgets).

create table plans (
  code            text primary key,
  name            text not null,
  listing_grant   int not null check (listing_grant >= 0),
  applicant_cap   int not null check (applicant_cap > 0)
);
insert into plans (code, name, listing_grant, applicant_cap) values ('free', 'Free', 2, 200);

-- Quota = sum of a workspace's grants. Sources: the free plan (once per workspace), an admin with a
-- reason, and later invite links (MVP phase) and purchases.
create table quota_grants (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  listings      int not null check (listings <> 0),
  source        text not null check (source in ('free_plan', 'admin', 'invite_link', 'purchase')),
  plan_code     text references plans (code),
  actor_id      uuid,
  reason        text not null default '' check (length(reason) <= 500),
  created_at    timestamptz not null default now()
);
create unique index quota_grants_one_free on quota_grants (workspace_id) where source = 'free_plan';
create index quota_grants_workspace on quota_grants (workspace_id, created_at desc);

-- An admin's change to a workspace's applicant cap per listing. The latest row wins; none means the plan's.
create table applicant_cap_changes (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  applicant_cap  int not null check (applicant_cap between 1 and 100000),
  actor_id       uuid not null,
  reason         text not null check (length(reason) between 1 and 500),
  created_at     timestamptz not null default now()
);
create index applicant_cap_changes_workspace on applicant_cap_changes (workspace_id, created_at desc);

-- One row per listing that has used a slot of its workspace's quota (on first publish).
create table listing_reservations (
  job_id        uuid primary key,
  workspace_id  uuid not null,
  status        text not null check (status in ('reserved', 'released')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index listing_reservations_workspace on listing_reservations (workspace_id) where status = 'reserved';

-- Applicants admitted per listing. The counter row is locked while one admission is decided.
create table listing_counters (
  job_id          uuid primary key,
  workspace_id    uuid not null,
  applicants      int not null default 0 check (applicants >= 0),
  cap_reached_at  timestamptz,
  updated_at      timestamptz not null default now()
);
create index listing_counters_workspace on listing_counters (workspace_id);

-- One admission per candidate per listing, so a repeated or concurrent apply counts once.
create table listing_admissions (
  job_id        uuid not null,
  candidate_id  uuid not null,
  workspace_id  uuid not null,
  status        text not null check (status in ('admitted', 'released')),
  created_at    timestamptz not null default now(),
  primary key (job_id, candidate_id)
);

-- AI usage, one row per ai.usage.recorded item, priced when it arrives. `day` is the IST date.
create table ai_usage (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null,
  day            date not null,
  workspace_id   uuid,
  service        text not null,
  task           text not null,
  model          text not null,
  calls          int not null,
  input_tokens   bigint not null,
  output_tokens  bigint not null,
  cost_inr       numeric(12, 4) not null,
  created_at     timestamptz not null default now(),
  unique (event_id, task, model)
);
create index ai_usage_day on ai_usage (day, workspace_id);

-- An admin's change to a daily budget: one workspace's, or the platform's (workspace_id null).
create table ai_budget_changes (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid,
  limit_inr     numeric(12, 2) not null check (limit_inr >= 0),
  actor_id      uuid not null,
  reason        text not null check (length(reason) between 1 and 500),
  created_at    timestamptz not null default now()
);
create index ai_budget_changes_scope on ai_budget_changes (workspace_id, created_at desc);

-- budget.exceeded is published once per scope per day.
create table ai_budget_alerts (
  day        date not null,
  scope_key  text not null,  -- 'platform' or the workspace id
  sent_at    timestamptz not null default now(),
  primary key (day, scope_key)
);

alter table plans enable row level security;
alter table quota_grants enable row level security;
alter table applicant_cap_changes enable row level security;
alter table listing_reservations enable row level security;
alter table listing_counters enable row level security;
alter table listing_admissions enable row level security;
alter table ai_usage enable row level security;
alter table ai_budget_changes enable row level security;
alter table ai_budget_alerts enable row level security;

create policy plans_read on plans for select using (true);
create policy plans_system on plans for all using (hirevine.is_system()) with check (hirevine.is_system());

-- A manager reads their own workspace's plan rows; only the service's own work writes them.
create policy quota_grants_read on quota_grants for select
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_admin() or hirevine.is_system());
create policy quota_grants_system on quota_grants for all using (hirevine.is_system()) with check (hirevine.is_system());
create policy applicant_cap_changes_read on applicant_cap_changes for select
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_admin() or hirevine.is_system());
create policy applicant_cap_changes_system on applicant_cap_changes for all
  using (hirevine.is_system()) with check (hirevine.is_system());
create policy listing_reservations_read on listing_reservations for select
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_admin() or hirevine.is_system());
create policy listing_reservations_system on listing_reservations for all
  using (hirevine.is_system()) with check (hirevine.is_system());
create policy listing_counters_read on listing_counters for select
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_admin() or hirevine.is_system());
create policy listing_counters_system on listing_counters for all
  using (hirevine.is_system()) with check (hirevine.is_system());
-- Who applied where is not the manager's to read here (the application service shows applications).
create policy listing_admissions_system on listing_admissions for all
  using (hirevine.is_system()) with check (hirevine.is_system());
create policy ai_usage_system on ai_usage for all using (hirevine.is_system()) with check (hirevine.is_system());
create policy ai_budget_changes_system on ai_budget_changes for all
  using (hirevine.is_system()) with check (hirevine.is_system());
create policy ai_budget_alerts_system on ai_budget_alerts for all
  using (hirevine.is_system()) with check (hirevine.is_system());
