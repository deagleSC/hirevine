-- Phase 5: the manager can give a candidate one extension on a take-home (product spec, edge cases). A missed
-- run opens again as invited with the new deadline.
alter table stage_runs add column extensions int not null default 0 check (extensions between 0 and 1);
