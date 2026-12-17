-- Resumes (the candidate's files and their extracted text) and resume analyses (one per application:
-- redacted text, injection flags, chunks, per-criterion scores with verified quotes, and the report).
create table resumes (
  id            uuid primary key default gen_random_uuid(),
  candidate_id  uuid not null,
  filename      text not null,
  size_bytes    int not null check (size_bytes > 0),
  content_type  text not null,
  storage_key   text not null unique,
  status        text not null default 'uploading' check (status in ('uploading', 'ready', 'rejected')),
  reason        text,
  kind          text check (kind in ('pdf', 'docx')),
  parser        text,
  -- Extracted text, one entry per line, before redaction. Never sent to a model as is.
  lines         jsonb,
  hidden_text   jsonb not null default '[]',
  created_at    timestamptz not null default now(),
  checked_at    timestamptz
);
create index resumes_candidate on resumes (candidate_id, created_at desc);

create table analyses (
  application_id    uuid primary key,
  workspace_id      uuid not null,
  listing_id        uuid not null,
  candidate_id      uuid not null,
  resume_id         uuid not null,
  pipeline_version  int not null,
  status            text not null default 'running' check (status in ('running', 'scored', 'needs_review')),
  reason            text,
  score             numeric(5, 1),
  -- [{criterion_id, name, weight, must_have, score, rationale, quote, line_no, verified}]
  criteria          jsonb not null default '[]',
  flags             text[] not null default '{}',
  injection_flags   jsonb not null default '[]',
  redaction_counts  jsonb not null default '{}',
  redacted_lines    jsonb not null default '[]',
  profile           jsonb,
  summary           text not null default '',
  language          text not null default 'en',
  model_id          text,
  prompt_version    text,
  created_at        timestamptz not null default now(),
  scored_at         timestamptz
);
create index analyses_listing on analyses (listing_id);

-- Redacted resume text in line-aware chunks, kept for the interview plan's retrieval (Phase 6), which
-- adds the embeddings.
create table resume_chunks (
  application_id  uuid not null references analyses (application_id) on delete cascade,
  workspace_id    uuid not null,
  idx             int not null,
  text            text not null,
  start_line      int not null,
  end_line        int not null,
  primary key (application_id, idx)
);

alter table resumes enable row level security;
alter table analyses enable row level security;
alter table resume_chunks enable row level security;

-- A candidate sees their own files; the service itself sees everything.
create policy resumes_owner on resumes
  using (candidate_id = hirevine.current_user_id() or hirevine.is_system())
  with check (candidate_id = hirevine.current_user_id() or hirevine.is_system());

-- Managers read their workspace's analyses; only the service writes them. Candidates never read them.
create policy analyses_read on analyses for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or hirevine.is_system());
create policy analyses_write on analyses for all
  using (hirevine.is_system()) with check (hirevine.is_system());

create policy resume_chunks_read on resume_chunks for select
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or hirevine.is_system());
create policy resume_chunks_write on resume_chunks for all
  using (hirevine.is_system()) with check (hirevine.is_system());
