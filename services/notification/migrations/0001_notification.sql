-- In-app notifications. A notification goes to one user (a candidate) or to a workspace (its managers:
-- one per workspace in the MVP, so read state lives on the row).
create table notifications (
  id               uuid primary key default gen_random_uuid(),
  audience         text not null check (audience in ('user', 'workspace')),
  user_id          uuid,
  workspace_id     uuid,
  kind             text not null,
  title            text not null,
  body             text not null default '',
  link             text not null default '',
  source_event_id  uuid not null,
  read_at          timestamptz,
  created_at       timestamptz not null default now(),
  check ((audience = 'user' and user_id is not null) or (audience = 'workspace' and workspace_id is not null)),
  unique (source_event_id, audience)
);
create index notifications_user on notifications (user_id, created_at desc) where audience = 'user';
create index notifications_workspace on notifications (workspace_id, created_at desc) where audience = 'workspace';

alter table notifications enable row level security;

create policy notifications_mine on notifications
  using ((audience = 'user' and user_id = hirevine.current_user_id())
         or (audience = 'workspace' and workspace_id = hirevine.current_workspace_id()
             and hirevine.current_role_name() = 'manager')
         or hirevine.is_system())
  with check (hirevine.is_system());

-- Marking as read is the one change a user makes.
create policy notifications_mark_read on notifications for update
  using ((audience = 'user' and user_id = hirevine.current_user_id())
         or (audience = 'workspace' and workspace_id = hirevine.current_workspace_id()
             and hirevine.current_role_name() = 'manager'))
  with check ((audience = 'user' and user_id = hirevine.current_user_id())
              or (audience = 'workspace' and workspace_id = hirevine.current_workspace_id()
                  and hirevine.current_role_name() = 'manager'));
