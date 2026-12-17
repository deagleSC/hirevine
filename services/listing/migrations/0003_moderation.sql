-- Phase 3: admin moderation. A hidden listing is off the job board and takes no applications; the
-- manager sees why. Every hide and restore is also in the admin service's audit log.
alter table jobs add column hidden_at timestamptz;
alter table jobs add column hidden_reason text check (length(hidden_reason) <= 500);
drop index jobs_board;
create index jobs_board on jobs (published_at desc, id) where status = 'published' and hidden_at is null;
