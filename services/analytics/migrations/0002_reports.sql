-- Saved organisation reports. `content` is the report as it was when someone generated it, so its numbers don't move
-- as hiring goes on. It holds totals and listing IDs only: no candidate, so nothing is left behind here when a
-- candidate deletes their account. The decision log beside a report is read from stage_runs each time instead.
create table reports (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  kind          text not null check (kind in ('hiring_summary', 'pipeline', 'assessment_quality', 'ai_decisions',
                                              'usage')),
  start_day     date not null,
  end_day       date not null check (end_day >= start_day),
  -- Null: every listing the organisation had then.
  listing_ids   uuid[],
  content       jsonb not null,
  created_by    uuid,
  created_at    timestamptz not null default now()
);
create index reports_workspace on reports (workspace_id, created_at desc, id desc);

alter table reports enable row level security;
create policy reports_tenant on reports
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (workspace_id = hirevine.current_workspace_id() or hirevine.is_system());

-- The decision log reads an organisation's decisions by time, a page at a time.
create index stage_runs_workspace_decided on stage_runs (workspace_id, decided_at, stage_run_id)
  where decided_at is not null;
