-- Admin: the audit log of admin and system actions, and the moderation record. Both are append-only:
-- no policy allows an update or a delete, so not even the service's own role can change history.

create table audit_log (
  id           uuid primary key default gen_random_uuid(),
  at           timestamptz not null default clock_timestamp(),
  actor_kind   text not null check (actor_kind in ('admin', 'system')),
  actor_id     uuid,
  actor_email  text,
  action       text not null,
  target_type  text not null,
  target_id    text not null,
  workspace_id uuid,
  reason       text not null default '' check (length(reason) <= 500),
  detail       jsonb not null default '{}',
  check (actor_kind = 'system' or actor_id is not null)
);
create index audit_log_at on audit_log (at desc, id desc);
create index audit_log_target on audit_log (target_type, target_id, at desc);
create index audit_log_workspace on audit_log (workspace_id, at desc);

create table moderation_actions (
  id            uuid primary key default gen_random_uuid(),
  listing_id    uuid not null,
  workspace_id  uuid not null,
  action        text not null check (action in ('hide', 'restore')),
  reason        text not null check (length(reason) between 3 and 500),
  actor_id      uuid not null,
  at            timestamptz not null default now()
);
create index moderation_actions_listing on moderation_actions (listing_id, at desc);

alter table audit_log enable row level security;
alter table moderation_actions enable row level security;

create policy audit_log_read on audit_log for select using (hirevine.is_admin() or hirevine.is_system());
create policy audit_log_append on audit_log for insert
  with check ((hirevine.is_admin() and actor_kind = 'admin' and actor_id = hirevine.current_user_id())
              or hirevine.is_system());
create policy moderation_actions_read on moderation_actions for select
  using (hirevine.is_admin() or hirevine.is_system());
create policy moderation_actions_append on moderation_actions for insert
  with check ((hirevine.is_admin() and actor_id = hirevine.current_user_id()) or hirevine.is_system());
