-- Listings and their pipeline versions. A listing is a draft until it is published; every pipeline
-- change saves a new version, and a published listing serves its newest version to new applicants.
create table jobs (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null,
  created_by            uuid not null,
  title                 text not null default '',
  summary               text not null default '',
  description           text not null default '',
  location              text not null default '',
  seniority             text check (seniority in ('intern', 'junior', 'mid', 'senior', 'lead', 'principal')),
  status                text not null default 'draft' check (status in ('draft', 'published', 'closed')),
  current_version       int not null default 1,
  published_version     int,
  published_at          timestamptz,
  -- Flags the builder's model check found in the description; the rule check runs on every read.
  policy_flags          jsonb not null default '[]',
  -- Flags the manager confirmed as legitimate requirements, with a reason.
  policy_confirmations  jsonb not null default '[]',
  -- The builder thread that drafted this listing: creating from the same thread twice returns the first.
  builder_thread_id     uuid unique,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index jobs_workspace on jobs (workspace_id, created_at desc);

create table pipeline_versions (
  job_id          uuid not null references jobs (id) on delete cascade,
  workspace_id    uuid not null,
  version         int not null,
  parent_version  int,
  schema_version  int not null,
  definition      jsonb not null,
  source          text not null check (source in ('draft', 'chat', 'form')),
  -- An approved chat patch is applied once: by the builder's call or by the event, whichever is first.
  patch_id        uuid unique,
  changes         jsonb not null default '[]',
  created_by      uuid not null,
  created_at      timestamptz not null default now(),
  primary key (job_id, version)
);

-- Phase 1 stand-in for the plan service (Phase 3): one row per listing that has used a slot of the
-- free plan. The publish saga reserves here when PLAN_URL is not set. Dropped when plan ships.
create table plan_stub_reservations (
  job_id        uuid primary key,
  workspace_id  uuid not null,
  status        text not null check (status in ('reserved', 'released')),
  updated_at    timestamptz not null default now()
);

alter table jobs enable row level security;
alter table pipeline_versions enable row level security;
alter table plan_stub_reservations enable row level security;

create policy jobs_tenant on jobs
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (workspace_id = hirevine.current_workspace_id() or hirevine.is_system());

create policy pipeline_versions_tenant on pipeline_versions
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (workspace_id = hirevine.current_workspace_id() or hirevine.is_system());

create policy plan_stub_system on plan_stub_reservations
  using (hirevine.is_system()) with check (hirevine.is_system());
