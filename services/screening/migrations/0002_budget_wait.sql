-- Phase 3: resume analyses waiting for the daily AI budget. The candidate sees "Under review"; a cron
-- starts them once the budget allows (the next IST day, or sooner if an admin raises it).
create table deferred_analyses (
  application_id  uuid primary key,
  workspace_id    uuid not null,
  data            jsonb not null,
  deferred_at     timestamptz not null default now(),
  resumed_at      timestamptz
);
create index deferred_analyses_waiting on deferred_analyses (deferred_at) where resumed_at is null;

alter table deferred_analyses enable row level security;
create policy deferred_analyses_system on deferred_analyses using (hirevine.is_system()) with check (hirevine.is_system());
