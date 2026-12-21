-- Outcomes for closed listings (Phase 7). When every stage on a closed listing has ended (applications.settled),
-- the scores are computed once and frozen: `reports` per listing, `final_reports` per candidate (absolute and
-- relative scores, for the hiring team only) and `messages` per candidate (the decision and feedback, which the
-- candidate can read only after release). Release happens for the whole listing in one transaction (ADR 0004).
create table reports (
  job_id            uuid primary key,
  workspace_id      uuid not null,
  listing_title     text not null default '',
  company           text not null default '',
  pipeline_version  int not null,
  status            text not null check (status in ('open', 'released', 'empty')),
  -- The scored steps in pipeline order with their weights in the absolute score, as frozen.
  nodes             jsonb not null default '[]',
  candidates        int not null default 0,
  frozen_at         timestamptz not null default now(),
  ready_at          timestamptz,
  released_at       timestamptz,
  released_by       uuid,
  updated_at        timestamptz not null default now()
);

create table final_reports (
  application_id  uuid primary key,
  job_id          uuid not null references reports (job_id) on delete cascade,
  workspace_id    uuid not null,
  candidate_id    uuid not null,
  candidate_name  text not null default '',
  status          text not null check (status in ('active', 'withdrawn')),
  -- Absolute: weighted mean of the stages the candidate completed (0 to 100), with coverage beside it.
  absolute        numeric(5, 1) check (absolute between 0 and 100),
  coverage_done   int not null default 0,
  coverage_total  int not null default 0,
  -- Each step: {node_type, label, status, score, weight, counted}.
  stages          jsonb not null default '[]',
  -- Relative: rank among candidates who completed the same steps; percentile only for pools of 10 or more.
  pool_key        text,
  pool_label      text,
  pool_size       int,
  rank            int,
  percentile      int check (percentile between 0 and 100),
  reached_final   boolean not null default false,
  resume_score    numeric(5, 1),
  suggested       text check (suggested in ('shortlist', 'not_selected')),
  frozen_at       timestamptz not null default now()
);
create index final_reports_job on final_reports (job_id);

create table messages (
  application_id      uuid primary key references final_reports (application_id) on delete cascade,
  job_id              uuid not null,
  workspace_id        uuid not null,
  candidate_id        uuid not null,
  -- Copied so the candidate's view needs nothing they can't read: no scores live in this table.
  listing_title       text not null default '',
  company             text not null default '',
  -- Each step: {node_type, label, reached}.
  stage_summary       jsonb not null default '[]',
  decision            text not null check (decision in ('shortlist', 'not_selected')),
  status              text not null check (status in ('pending', 'drafted', 'template', 'edited')),
  body                text not null default '' check (length(body) <= 4000),
  ai_body             text,
  -- The evidence each drafted point cites: [{ref, node_type, name, used_in}].
  citations           jsonb not null default '[]',
  draft_flags         jsonb not null default '[]',
  claimed_at          timestamptz,
  drafted_at          timestamptz,
  model_id            text,
  prompt_version      text,
  edited_by           uuid,
  edited_at           timestamptz,
  released_at         timestamptz,
  updated_at          timestamptz not null default now()
);
create index messages_pending on messages (job_id) where status = 'pending';
create index messages_candidate on messages (candidate_id);

alter table reports enable row level security;
alter table final_reports enable row level security;
alter table messages enable row level security;

-- The hiring team reads its workspace's outcomes; candidates never read reports or final_reports (their relative
-- score and everyone else's live there).
create policy reports_access on reports
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or hirevine.is_system())
  with check ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
              or hirevine.is_system());

create policy final_reports_access on final_reports
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or hirevine.is_system())
  with check (hirevine.is_system());

-- A candidate reads their own message once it is released, and nothing before.
create policy messages_access on messages
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or (candidate_id = hirevine.current_user_id() and released_at is not null)
         or hirevine.is_system())
  with check ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
              or hirevine.is_system());
