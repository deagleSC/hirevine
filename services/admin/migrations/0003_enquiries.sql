-- Enquiries: hiring teams asking to come on board, from the form on the public site. Kept apart from support
-- requests, which are from people with a question or a problem.
create table enquiries (
  id          uuid primary key default gen_random_uuid(),
  -- Nobody has checked what a visitor typed.
  name        text not null check (length(name) between 1 and 120),
  email       text not null check (length(email) between 3 and 254),
  company     text not null check (length(company) between 1 and 120),
  team_size   text not null check (team_size in ('1-10', '11-50', '51-200', '201-1000', '1000+')),
  message     text not null check (length(message) between 1 and 4000),
  status      text not null default 'new' check (status in ('new', 'contacted', 'invited', 'closed')),
  -- The latest invite made from it, in the identity service.
  invite_id   uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index enquiries_created on enquiries (created_at desc, id desc);
create index enquiries_new on enquiries (created_at) where status = 'new';

create table enquiry_notes (
  id          uuid primary key default gen_random_uuid(),
  enquiry_id  uuid not null references enquiries (id) on delete cascade,
  author_id   uuid not null,
  body        text not null check (length(body) between 1 and 4000),
  created_at  timestamptz not null default clock_timestamp()
);
create index enquiry_notes_enquiry on enquiry_notes (enquiry_id, created_at);

alter table enquiries enable row level security;
alter table enquiry_notes enable row level security;
create policy enquiries_read on enquiries for select using (hirevine.is_admin() or hirevine.is_system());
create policy enquiries_create on enquiries for insert with check (hirevine.is_system());
create policy enquiries_change on enquiries for update using (hirevine.is_admin()) with check (hirevine.is_admin());
create policy enquiries_erase on enquiries for delete using (hirevine.is_system());
create policy enquiry_notes_read on enquiry_notes for select using (hirevine.is_admin() or hirevine.is_system());
create policy enquiry_notes_append on enquiry_notes for insert
  with check (hirevine.is_admin() and author_id = hirevine.current_user_id());
create policy enquiry_notes_erase on enquiry_notes for delete using (hirevine.is_system());

-- The audit log also keeps what an organisation's own admins do to its people. Those arrive as events.
alter table audit_log drop constraint audit_log_actor_kind_check;
alter table audit_log add constraint audit_log_actor_kind_check check (actor_kind in ('admin', 'system', 'manager'));
