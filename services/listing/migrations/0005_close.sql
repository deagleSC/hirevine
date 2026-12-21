-- Phase 7: closing a listing. It stops taking applications at once; `close_mode` says what happens to candidates
-- still in a stage (wait for them until `close_cutoff_at`, or stop them now). Outcomes follow once every stage has
-- ended. A closed listing still counts against the plan.
alter table jobs add column closed_at timestamptz;
alter table jobs add column close_mode text check (close_mode in ('wait', 'stop'));
alter table jobs add column close_cutoff_at timestamptz;
