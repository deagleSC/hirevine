-- AI interviews (Phase 6): the plan built at the invite, one session per stage run (voice or typed, with a
-- server-side end time), its turns (the transcript), and the score with evidence. No audio is stored, ever.

-- What the interviewer covers for one candidate: themes from the listing's focus areas and the resume
-- analysis, each with seed questions grounded in the candidate's (redacted) resume.
create table plans (
  stage_run_id      uuid primary key,
  application_id    uuid not null unique,
  workspace_id      uuid not null,
  job_id            uuid not null,
  pipeline_version  int not null,
  -- ready: written by the model; fallback: written from the focus areas without a model (model failed or the
  -- day's AI budget was spent). An interview never waits for its plan.
  status            text not null check (status in ('ready', 'fallback')),
  -- [{id, name, description, why, weight, seed_questions: [..], resume_refs: [chunk idx]}]
  themes            jsonb not null,
  -- The hiring team's notes for the interviewer, with lines that screen on protected traits removed.
  context           text not null default '',
  context_flags     jsonb not null default '[]',
  title             text not null default '',
  model_id          text,
  prompt_version    text,
  created_at        timestamptz not null default now()
);

create table sessions (
  id                uuid primary key default gen_random_uuid(),
  stage_run_id      uuid not null unique,
  application_id    uuid not null unique,
  workspace_id      uuid not null,
  job_id            uuid not null,
  candidate_id      uuid not null,
  pipeline_version  int not null,
  status            text not null default 'invited'
                      check (status in ('invited', 'in_progress', 'submitted', 'scored', 'needs_review', 'missed',
                                        'closed')),
  mode              text check (mode in ('voice', 'typed')),
  duration_minutes  int not null check (duration_minutes between 5 and 60),
  window_closes_at  timestamptz,
  started_at        timestamptz,
  ends_at           timestamptz,
  submitted_at      timestamptz,
  submitted_by      text check (submitted_by in ('candidate', 'timeout')),
  -- completed (the interviewer wrapped up), ended_early (the candidate ended it), time_up.
  ended_reason      text,
  room_name         text,
  -- Starts after the first one (reloads, rejoins), voice disconnects the agent saw, switches to typing.
  rejoins           int not null default 0,
  disconnects       int not null default 0,
  mode_switches     int not null default 0,
  -- What the browser's device check found: {mic, speaker, network_ms, browser, voice_ok}.
  device_check      jsonb,
  -- The interviewer's progress: {theme, asked: {theme_id: n}, theme_started_s, used_chunks: [], voice_begins}.
  state             jsonb not null default '{}',
  score             numeric(5, 1) check (score between 0 and 100),
  -- {themes: [{id, name, weight, level, evidence: [{answer, quote, verified}], rationale}], answers, runs}
  result            jsonb,
  flags             text[] not null default '{}',
  reason            text,
  model_id          text,
  prompt_version    text,
  scored_at         timestamptz,
  created_at        timestamptz not null default now(),
  check (status in ('invited', 'missed', 'closed', 'needs_review') or (started_at is not null and ends_at is not null))
);
create index sessions_open on sessions (ends_at) where status = 'in_progress';
create index sessions_waiting on sessions (submitted_at) where status = 'submitted';
create index sessions_job on sessions (job_id);

create table turns (
  session_id    uuid not null references sessions (id) on delete cascade,
  ordinal       int not null,
  workspace_id  uuid not null,
  candidate_id  uuid not null,
  speaker       text not null check (speaker in ('interviewer', 'candidate')),
  kind          text not null check (kind in ('opening', 'question', 'follow_up', 'closing', 'answer')),
  text          text not null,
  mode          text check (mode in ('voice', 'typed')),
  theme_id      text,
  -- Resume chunks the question was grounded in (screening's chunk numbers), and whether the seed question was
  -- used because the model's question failed a check.
  excerpts      jsonb not null default '[]',
  fallback      boolean not null default false,
  at            timestamptz not null default now(),
  primary key (session_id, ordinal)
);

alter table plans enable row level security;
alter table sessions enable row level security;
alter table turns enable row level security;

-- Managers read their workspace's plans, sessions and transcripts; a candidate reads their own session and
-- turns. Only the service writes.
create policy plans_read on plans for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or hirevine.is_system());
create policy plans_write on plans for all using (hirevine.is_system()) with check (hirevine.is_system());

create policy sessions_read on sessions for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or candidate_id = hirevine.current_user_id() or hirevine.is_system());
create policy sessions_write on sessions for all using (hirevine.is_system()) with check (hirevine.is_system());

create policy turns_read on turns for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or candidate_id = hirevine.current_user_id() or hirevine.is_system());
create policy turns_write on turns for all using (hirevine.is_system()) with check (hirevine.is_system());
