-- Phase 2: the public job board reads published listings from this table (the listing service owns the
-- board). `company` is the workspace name, copied from identity when the listing is published.
alter table jobs add column company text not null default '';
create index jobs_board on jobs (published_at desc, id) where status = 'published';
