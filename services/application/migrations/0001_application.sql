-- Applications, their consents and stage runs. A stage run is one candidate at one node of the pipeline
-- version they applied under; its status follows the state machine in app/domain/stages.py.
create table applications (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null,
  job_id               uuid not null,
  candidate_id         uuid not null,
  resume_id            uuid not null,
  -- Copied at apply time so the board and tracker need no call per row.
  listing_title        text not null default '',
  company              text not null default '',
  candidate_name       text not null default '',
  candidate_email      text not null default '',
  pipeline_version     int not null,
  -- The applied version's nodes in order: [{type, threshold, auto_advance, deadline_days}].
  stages               jsonb not null,
  -- India-standard fields. Shown to the manager, never sent to a scoring model.
  current_ctc_lpa      numeric(7, 2) check (current_ctc_lpa >= 0),
  expected_ctc_lpa     numeric(7, 2) check (expected_ctc_lpa >= 0),
  notice_period_days   int check (notice_period_days in (0, 15, 30, 60, 90)),
  current_city         text not null default '',
  willing_to_relocate  boolean,
  status               text not null default 'active' check (status in ('active', 'withdrawn')),
  withdrawn_at         timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (job_id, candidate_id)
);
create index applications_job on applications (job_id, created_at);
create index applications_candidate on applications (candidate_id, created_at desc);

-- Explicit, versioned consent. Withdrawing sets withdrawn_at; rows are never deleted while the
-- application exists.
create table consents (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references applications (id) on delete cascade,
  workspace_id    uuid not null,
  candidate_id    uuid not null,
  kind            text not null check (kind in ('ai_processing')),
  version         text not null,
  given_at        timestamptz not null default now(),
  withdrawn_at    timestamptz,
  unique (application_id, kind)
);

create table stage_runs (
  id               uuid primary key default gen_random_uuid(),
  application_id   uuid not null references applications (id) on delete cascade,
  workspace_id     uuid not null,
  job_id           uuid not null,
  candidate_id     uuid not null,
  node_type        text not null check (node_type in ('resume_analysis', 'take_home', 'online_assessment',
                                                      'ai_interview', 'outcome')),
  position         int not null,
  status           text not null check (status in ('invited', 'in_progress', 'submitted', 'scored', 'failed',
                                                   'missed', 'advanced', 'stopped', 'withdrawn')),
  -- score is what counts: the AI's score, or the manager's override (ai_score keeps the original).
  score            numeric(5, 1) check (score between 0 and 100),
  ai_score         numeric(5, 1) check (ai_score between 0 and 100),
  recommendation   text check (recommendation in ('advance', 'stop')),
  reason           text,
  override_note    text,
  overridden_by    uuid,
  overridden_at    timestamptz,
  deadline         timestamptz,
  decided_by       uuid,
  decided_at       timestamptz,
  scored_at        timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (application_id, node_type)
);
create index stage_runs_job on stage_runs (job_id, node_type, status);

-- Every status change and override, with who made it: the audit trail the manager sees.
create table stage_run_history (
  id            bigint generated always as identity primary key,
  stage_run_id  uuid not null references stage_runs (id) on delete cascade,
  workspace_id  uuid not null,
  candidate_id  uuid not null,
  from_status   text,
  to_status     text not null,
  actor         text not null check (actor in ('candidate', 'manager', 'system', 'auto')),
  actor_id      uuid,
  note          text,
  at            timestamptz not null default now()
);
create index stage_run_history_run on stage_run_history (stage_run_id, at);

-- Phase 2 stand-in for the plan service's admit-applicant (Phase 3): applicants admitted per listing.
create table plan_stub_applicants (
  job_id        uuid primary key,
  workspace_id  uuid not null,
  admitted      int not null default 0,
  updated_at    timestamptz not null default now()
);

alter table applications enable row level security;
alter table consents enable row level security;
alter table stage_runs enable row level security;
alter table stage_run_history enable row level security;
alter table plan_stub_applicants enable row level security;

-- Managers see their workspace's rows; a candidate sees their own; the service itself sees everything.
create policy applications_access on applications
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or candidate_id = hirevine.current_user_id() or hirevine.is_system())
  with check ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
              or candidate_id = hirevine.current_user_id() or hirevine.is_system());

create policy consents_access on consents
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or candidate_id = hirevine.current_user_id() or hirevine.is_system())
  with check (candidate_id = hirevine.current_user_id() or hirevine.is_system());

create policy stage_runs_access on stage_runs
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or candidate_id = hirevine.current_user_id() or hirevine.is_system())
  with check ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
              or candidate_id = hirevine.current_user_id() or hirevine.is_system());

create policy stage_run_history_access on stage_run_history
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or candidate_id = hirevine.current_user_id() or hirevine.is_system())
  with check ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
              or candidate_id = hirevine.current_user_id() or hirevine.is_system());

create policy plan_stub_applicants_system on plan_stub_applicants
  using (hirevine.is_system()) with check (hirevine.is_system());
