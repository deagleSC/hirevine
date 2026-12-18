-- Take-home assignments (Phase 5): the brief and rubric of each listing version, and one take-home per stage
-- run with the candidate's accepted submission (a public GitHub repository at a pinned commit, or one
-- document), the refused tries, and the review with evidence.

-- The brief and rubric a listing version's candidates get: copied from the pipeline when the listing is
-- published (or at the first invite), so editing the draft later never changes an open take-home.
create table takehome_briefs (
  job_id            uuid not null,
  pipeline_version  int not null,
  workspace_id      uuid not null,
  brief             text not null default '',
  -- [{id, name, description, weight}]
  rubric            jsonb not null default '[]',
  submission_types  text[] not null default '{github,document}',
  deadline_days     int not null,
  created_at        timestamptz not null default now(),
  primary key (job_id, pipeline_version)
);

create table takehomes (
  id                uuid primary key default gen_random_uuid(),
  stage_run_id      uuid not null unique,
  application_id    uuid not null unique,
  workspace_id      uuid not null,
  job_id            uuid not null,
  candidate_id      uuid not null,
  pipeline_version  int not null,
  status            text not null default 'invited'
                      check (status in ('invited', 'submitted', 'reviewed', 'needs_review', 'missed', 'closed')),
  deadline_at       timestamptz,
  -- The manager can give one extension per candidate (product spec, edge cases).
  extensions        int not null default 0 check (extensions between 0 and 1),
  extended_at       timestamptz,
  -- The accepted submission.
  kind              text check (kind in ('github', 'document')),
  url               text,
  repo_full_name    text,
  commit_sha        text check (commit_sha ~ '^[0-9a-f]{40}$'),
  storage_key       text,
  filename          text,
  size_bytes        bigint,
  submitted_at      timestamptz,
  -- Tries that were refused with the reason, newest last: [{at, kind, url|filename, code, message}].
  rejections        jsonb not null default '[]',
  -- The review: score, rubric items with levels and evidence, what was read and skipped.
  score             numeric(5, 1) check (score between 0 and 100),
  review            jsonb,
  flags             text[] not null default '{}',
  reason            text,
  model_id          text,
  prompt_version    text,
  reviewed_at       timestamptz,
  created_at        timestamptz not null default now(),
  check (status in ('invited', 'missed', 'closed') or kind is not null),
  check (kind is distinct from 'github' or commit_sha is not null),
  check (kind is distinct from 'document' or storage_key is not null)
);
create index takehomes_waiting on takehomes (submitted_at) where status = 'submitted';
create index takehomes_job on takehomes (job_id);

alter table takehome_briefs enable row level security;
alter table takehomes enable row level security;

-- Managers read their workspace's briefs and take-homes; a candidate reads their own take-home. The API gives
-- candidates the brief through their take-home. Only the service writes.
create policy takehome_briefs_read on takehome_briefs for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or hirevine.is_system());
create policy takehome_briefs_write on takehome_briefs for all using (hirevine.is_system())
  with check (hirevine.is_system());

create policy takehomes_read on takehomes for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or candidate_id = hirevine.current_user_id() or hirevine.is_system());
create policy takehomes_write on takehomes for all using (hirevine.is_system()) with check (hirevine.is_system());
