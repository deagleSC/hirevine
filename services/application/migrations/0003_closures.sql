-- Phase 7: closing a listing. One row per closed listing: whether candidates still in a stage may finish (until
-- the cut-off) or were stopped, and when every stage run had ended (settled), which lets outcomes be computed.
create table closures (
  job_id        uuid primary key,
  workspace_id  uuid not null,
  mode          text not null check (mode in ('wait', 'stop')),
  cutoff_at     timestamptz,
  closed_at     timestamptz not null default now(),
  settled_at    timestamptz,
  applications  int,
  updated_at    timestamptz not null default now()
);
create index closures_waiting on closures (cutoff_at) where settled_at is null;

alter table closures enable row level security;
create policy closures_access on closures
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or hirevine.is_system())
  with check (hirevine.is_system());

-- When the listing's outcomes were released (outcome.released): the candidate's tracker then shows the decision.
alter table applications add column outcome_released_at timestamptz;
