-- Online assessments (Phase 4): a question pool per listing version, one timed attempt per stage run, the
-- candidate's answers (autosaved), and the grade with per-question evidence. The take-home tables arrive in
-- Phase 5. The timer is deadline_at on the server; the browser only shows it.

-- The questions generated for one pipeline version of a listing. Candidates each get a draw from it.
create table pools (
  job_id            uuid not null,
  pipeline_version  int not null,
  workspace_id      uuid not null,
  status            text not null default 'generating'
                      check (status in ('generating', 'ready', 'failed', 'waiting_budget')),
  reason            text,
  -- The OA node's settings the pool was generated for: {question_count, mcq_share, difficulty, time_limit_minutes}.
  config            jsonb not null,
  -- Questions the checks removed, with why: [{prompt, reason}].
  dropped           jsonb not null default '[]',
  model_id          text,
  prompt_version    text,
  created_at        timestamptz not null default now(),
  ready_at          timestamptz,
  primary key (job_id, pipeline_version)
);

create table questions (
  id                uuid primary key default gen_random_uuid(),
  job_id            uuid not null,
  pipeline_version  int not null,
  workspace_id      uuid not null,
  kind              text not null check (kind in ('mcq', 'open')),
  prompt            text not null,
  -- mcq: four options and the index of the correct one. open: two to five rubric points.
  options           jsonb not null default '[]',
  answer_index      int,
  explanation       text not null default '',
  rubric            jsonb not null default '[]',
  difficulty        text not null check (difficulty in ('easy', 'medium', 'hard')),
  skill             text not null default '',
  source            text not null default 'generated' check (source in ('generated', 'bank', 'knowledge')),
  position          int not null,
  created_at        timestamptz not null default now(),
  foreign key (job_id, pipeline_version) references pools (job_id, pipeline_version) on delete cascade,
  check ((kind = 'mcq' and answer_index is not null) or (kind = 'open' and answer_index is null))
);
create index questions_pool on questions (job_id, pipeline_version, position);

create table attempts (
  id                  uuid primary key default gen_random_uuid(),
  stage_run_id        uuid not null unique,
  application_id      uuid not null unique,
  workspace_id        uuid not null,
  job_id              uuid not null,
  candidate_id        uuid not null,
  pipeline_version    int not null,
  status              text not null default 'invited'
                        check (status in ('invited', 'in_progress', 'submitted', 'graded', 'needs_review',
                                          'missed', 'closed')),
  -- The questions this candidate got, in the order they see them.
  question_ids        jsonb not null default '[]',
  time_limit_minutes  int not null check (time_limit_minutes between 1 and 240),
  -- The last moment to start (the node's window); null for no limit.
  window_closes_at    timestamptz,
  started_at          timestamptz,
  deadline_at         timestamptz,
  submitted_at        timestamptz,
  submitted_by        text check (submitted_by in ('candidate', 'timeout')),
  -- How often the candidate reloaded or came back after starting (shown to the manager, not penalised).
  resumes             int not null default 0,
  score               numeric(5, 1) check (score between 0 and 100),
  -- {mcq_correct, mcq_total, open_points, open_max, per_question: [...], skills: [...]}
  grade               jsonb,
  flags               text[] not null default '{}',
  reason              text,
  model_id            text,
  prompt_version      text,
  graded_at           timestamptz,
  created_at          timestamptz not null default now(),
  check (status in ('invited', 'missed', 'closed', 'needs_review') or (started_at is not null and deadline_at is not null))
);
create index attempts_open on attempts (deadline_at) where status = 'in_progress';
create index attempts_waiting on attempts (submitted_at) where status = 'submitted';
create index attempts_job on attempts (job_id);

create table answers (
  attempt_id   uuid not null references attempts (id) on delete cascade,
  question_id  uuid not null,
  workspace_id uuid not null,
  candidate_id uuid not null,
  choice       int,
  text         text,
  -- The browser numbers its saves per question, so a slow, older save can't overwrite a newer one.
  seq          int not null default 0,
  saved_at     timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

alter table pools enable row level security;
alter table questions enable row level security;
alter table attempts enable row level security;
alter table answers enable row level security;

-- Managers read their workspace's pools, questions and graded attempts. Candidates never read the pool
-- table directly: the API gives them their own questions without answer keys. Only the service writes.
create policy pools_read on pools for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or hirevine.is_system());
create policy pools_write on pools for all using (hirevine.is_system()) with check (hirevine.is_system());

create policy questions_read on questions for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or hirevine.is_system());
create policy questions_write on questions for all using (hirevine.is_system()) with check (hirevine.is_system());

create policy attempts_read on attempts for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or candidate_id = hirevine.current_user_id() or hirevine.is_system());
create policy attempts_write on attempts for all using (hirevine.is_system()) with check (hirevine.is_system());

create policy answers_read on answers for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or candidate_id = hirevine.current_user_id() or hirevine.is_system());
create policy answers_write on answers for all using (hirevine.is_system()) with check (hirevine.is_system());
