-- Routine manager notifications roll up: while a workspace hasn't read it, one row per listing and kind
-- ("14 new applications for Backend engineer") counts the events and moves to the top on each one.
-- Notifications that need the manager (needs review, applicant limit, plan changes) never roll up.
alter table notifications add column group_key text;
alter table notifications add column count int not null default 1 check (count >= 1);
alter table notifications add column updated_at timestamptz not null default now();
update notifications set updated_at = created_at;

-- At most one open (unread) row per group.
create unique index notifications_open_group on notifications (workspace_id, group_key)
  where group_key is not null and read_at is null;

-- Lists and the live stream order by the last event, not the first.
drop index notifications_user;
drop index notifications_workspace;
create index notifications_user on notifications (user_id, updated_at desc) where audience = 'user';
create index notifications_workspace on notifications (workspace_id, updated_at desc) where audience = 'workspace';
