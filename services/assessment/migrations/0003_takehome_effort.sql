-- How long the hiring team expects the take-home to take, shown to the candidate. Null when they didn't say.
alter table takehome_briefs add column effort_hours int check (effort_hours between 1 and 40);
