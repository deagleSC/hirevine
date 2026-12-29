-- Our admins hear about messages to support as they arrive. These rows belong to no workspace: every admin sees them,
-- and the admin app uses them only to refresh what is on screen.
alter table notifications drop constraint notifications_audience_check;
alter table notifications add constraint notifications_audience_check check (audience in ('user', 'workspace', 'admin'));
alter table notifications drop constraint notifications_check;
alter table notifications add constraint notifications_check check (
  (audience = 'user' and user_id is not null) or (audience = 'workspace' and workspace_id is not null)
  or (audience = 'admin' and user_id is null and workspace_id is null));

create index notifications_admin on notifications (updated_at desc) where audience = 'admin';
create unique index notifications_open_admin_group on notifications (group_key)
  where audience = 'admin' and read_at is null;

create policy notifications_admin on notifications for select
  using (audience = 'admin' and hirevine.current_role_name() = 'admin');
create policy notifications_admin_read on notifications for update
  using (audience = 'admin' and hirevine.current_role_name() = 'admin')
  with check (audience = 'admin' and hirevine.current_role_name() = 'admin');
