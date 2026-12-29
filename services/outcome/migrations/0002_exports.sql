-- Candidate reports a hiring team exported. The row stays as the record of who took what; the file itself is dropped
-- after a day, or as soon as a candidate in it deletes their account.
create table exports (
  id              uuid primary key,
  workspace_id    uuid not null,
  job_id          uuid not null,
  requested_by    uuid not null,
  format          text not null check (format in ('pdf', 'csv')),
  options         jsonb not null default '{}',
  application_ids uuid[] not null,
  candidate_ids   uuid[] not null,
  status          text not null default 'preparing' check (status in ('preparing', 'ready', 'failed')),
  filename        text,
  content_type    text,
  file            bytea,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null
);
create index exports_workspace on exports (workspace_id, created_at desc);
create index exports_with_file on exports (expires_at) where file is not null;
create index exports_candidates on exports using gin (candidate_ids) where file is not null;

alter table exports enable row level security;
-- A download belongs to the person who asked for it.
create policy exports_access on exports
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager'
          and requested_by = hirevine.current_user_id()) or hirevine.is_system())
  with check ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager'
               and requested_by = hirevine.current_user_id()) or hirevine.is_system());
