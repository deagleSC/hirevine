-- Contact support (Phase 9): requests from managers, candidates and visitors to the public site, and the
-- conversation on each. Someone signed in sees their own requests and the replies, never an admin's notes.

create table support_requests (
  id             uuid primary key default gen_random_uuid(),
  -- People quote this one: HV-1001.
  number         bigint generated always as identity (start with 1001) unique,
  source         text not null check (source in ('manager', 'candidate', 'public')),
  topic          text not null check (topic in ('account', 'listings', 'application', 'problem', 'data', 'other')),
  -- open: waits on Hirevine. answered: Hirevine replied last. resolved: closed, until the person writes again.
  status         text not null default 'open' check (status in ('open', 'answered', 'resolved')),
  user_id        uuid,
  workspace_id   uuid,
  -- As they were when the request was sent. From the public site nobody has checked them.
  name           text not null default '' check (length(name) <= 120),
  email          text not null default '' check (length(email) <= 254),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- When it last started waiting on Hirevine, so the longest wait comes first.
  waiting_since  timestamptz not null default now(),
  check ((source = 'public') = (user_id is null)),
  check (source <> 'public' or email <> '')
);
create index support_requests_open on support_requests (waiting_since, id) where status = 'open';
create index support_requests_updated on support_requests (updated_at desc, id desc);
create index support_requests_user on support_requests (user_id, updated_at desc) where user_id is not null;

create table support_messages (
  id           uuid primary key default gen_random_uuid(),
  request_id   uuid not null references support_requests (id) on delete cascade,
  author_kind  text not null check (author_kind in ('requester', 'admin')),
  author_id    uuid,
  -- note: only admins see it.
  kind         text not null default 'message' check (kind in ('message', 'note')),
  body         text not null check (length(body) between 1 and 4000),
  created_at   timestamptz not null default clock_timestamp(),
  check (author_kind = 'admin' or kind = 'message'),
  check (author_kind = 'requester' or author_id is not null)
);
create index support_messages_request on support_messages (request_id, created_at);

alter table support_requests enable row level security;
alter table support_messages enable row level security;

create policy support_requests_read on support_requests for select
  using (user_id = hirevine.current_user_id() or hirevine.is_admin() or hirevine.is_system());
create policy support_requests_create on support_requests for insert
  with check ((user_id = hirevine.current_user_id() and source = hirevine.current_role_name())
              or hirevine.is_system());
create policy support_requests_change on support_requests for update
  using (user_id = hirevine.current_user_id() or hirevine.is_admin())
  with check (user_id = hirevine.current_user_id() or hirevine.is_admin());
create policy support_requests_erase on support_requests for delete using (hirevine.is_system());

-- Messages are never edited: no policy allows an update.
create policy support_messages_read on support_messages for select
  using (hirevine.is_admin() or hirevine.is_system()
         or (kind = 'message' and exists (select 1 from support_requests r
                                          where r.id = request_id and r.user_id = hirevine.current_user_id())));
create policy support_messages_append on support_messages for insert
  with check ((hirevine.is_admin() and author_kind = 'admin' and author_id = hirevine.current_user_id())
              or (author_kind = 'requester' and author_id = hirevine.current_user_id()
                  and exists (select 1 from support_requests r
                              where r.id = request_id and r.user_id = hirevine.current_user_id()))
              or hirevine.is_system());
create policy support_messages_erase on support_messages for delete using (hirevine.is_system());
