-- Once a candidate applies, a listing and its pipeline stop changing: no new versions, no edits to the
-- details. Set by this service's consumer of application.submitted; never cleared (a withdrawn candidate
-- still went through the pipeline as it was).
alter table jobs add column first_applied_at timestamptz;
