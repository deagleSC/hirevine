-- Shared helpers every service schema uses for row-level security. Applied by the migration runner
-- before any service migration. Claims are set per transaction by hirevine_core.db (app.claims).
create schema if not exists hirevine;

create table if not exists hirevine.schema_migrations (
  service    text not null,
  version    text not null,
  checksum   text not null,
  applied_at timestamptz not null default now(),
  primary key (service, version)
);

create or replace function hirevine.claims() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('app.claims', true), ''), '{}')::jsonb
$$;

create or replace function hirevine.current_user_id() returns uuid
language sql stable as $$ select nullif(hirevine.claims() ->> 'sub', '')::uuid $$;

create or replace function hirevine.current_workspace_id() returns uuid
language sql stable as $$ select nullif(hirevine.claims() ->> 'workspace_id', '')::uuid $$;

create or replace function hirevine.current_role_name() returns text
language sql stable as $$ select hirevine.claims() ->> 'role' $$;

-- Work a service does on its own behalf: sign-up, event consumers, cron jobs.
create or replace function hirevine.is_system() returns boolean
language sql stable as $$ select coalesce(hirevine.claims() ->> 'role' = 'system', false) $$;

create or replace function hirevine.is_admin() returns boolean
language sql stable as $$ select coalesce(hirevine.claims() ->> 'role' = 'admin', false) $$;

revoke create on schema public from public;
