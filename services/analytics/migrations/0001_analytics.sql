-- Analytics read models (Phase 8). Built only from events, so the whole schema can be dropped and rebuilt by
-- replaying them. Every consumer upserts, because events arrive out of order (a stage can be scored before its
-- invitation is recorded here) and more than once. No names, contact details, answers or text: IDs, times,
-- scores and decisions only. A candidate who deletes their account is removed (user.deleted).

-- One row per listing: when it went live, closed, settled and released.
create table listings (
  listing_id        uuid primary key,
  workspace_id      uuid not null,
  published_at      timestamptz,
  pipeline_version  int,
  closed_at         timestamptz,
  close_mode        text check (close_mode in ('wait', 'stop')),
  settled_at        timestamptz,
  ready_at          timestamptz,
  released_at       timestamptz,
  released_count    int,
  hidden            boolean not null default false,
  updated_at        timestamptz not null default now()
);
create index listings_workspace on listings (workspace_id);

-- One row per application.
create table applications (
  application_id  uuid primary key,
  listing_id      uuid not null,
  workspace_id    uuid not null,
  candidate_id    uuid not null,
  applied_at      timestamptz not null,
  withdrawn_at    timestamptz,
  released_at     timestamptz
);
create index applications_listing on applications (listing_id);
create index applications_workspace_day on applications (workspace_id, applied_at);
create index applications_candidate on applications (candidate_id);

-- One row per application and node: the stage run's life as the events told it.
create table stage_runs (
  application_id  uuid not null,
  node_type       text not null check (node_type in ('resume_analysis', 'take_home', 'online_assessment',
                                                     'ai_interview', 'outcome')),
  stage_run_id    uuid,
  listing_id      uuid not null,
  workspace_id    uuid not null,
  invited_at      timestamptz,
  started_at      timestamptz,
  mode            text check (mode in ('voice', 'typed')),
  submitted_at    timestamptz,
  submitted_by    text check (submitted_by in ('candidate', 'timeout')),
  extended_at     timestamptz,
  scored_at       timestamptz,
  score_status    text check (score_status in ('scored', 'needs_review')),
  score           numeric(5, 1) check (score between 0 and 100),
  reason          text,
  decision        text check (decision in ('advanced', 'stopped')),
  decided_by      text check (decided_by in ('manager', 'auto')),
  decided_at      timestamptz,
  -- What the AI recommended when the run was decided, for the agreement rate.
  recommendation  text check (recommendation in ('advance', 'stop')),
  primary key (application_id, node_type)
);
create index stage_runs_listing on stage_runs (listing_id);

-- Model calls, one row per (event, task, model), priced with MODEL_PRICES when they arrive. `subject` is the
-- application (screening, assessment, interview) or the listing (builder, question pool, outcome drafts).
create table ai_usage (
  event_id       uuid not null,
  task           text not null,
  model          text not null,
  workspace_id   uuid,
  subject        uuid,
  service        text not null,
  at             timestamptz not null,
  calls          int not null,
  input_tokens   bigint not null,
  output_tokens  bigint not null,
  cost_inr       numeric(12, 4) not null,
  primary key (event_id, task, model)
);
create index ai_usage_subject on ai_usage (subject);
create index ai_usage_workspace_at on ai_usage (workspace_id, at);

alter table listings enable row level security;
alter table applications enable row level security;
alter table stage_runs enable row level security;
alter table ai_usage enable row level security;

-- Managers read their own workspace's rows; only the service (events) writes. Candidates read nothing.
create policy listings_tenant on listings
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (hirevine.is_system());
create policy applications_tenant on applications
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (hirevine.is_system());
create policy stage_runs_tenant on stage_runs
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (hirevine.is_system());
-- AI cost is for platform staff (through the admin service), never managers.
create policy ai_usage_system on ai_usage
  using (hirevine.is_system())
  with check (hirevine.is_system());
