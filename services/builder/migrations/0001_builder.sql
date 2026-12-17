-- The builder chat: one thread per listing, its messages (stored as AI SDK UI message parts so the chat
-- reloads exactly as it streamed) and the pipeline changes it proposed. A proposal is applied to the
-- listing only after the manager approves it.
create table threads (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null,
  created_by      uuid not null,
  listing_id      uuid unique,
  listing_status  text,
  -- Set while a chat turn runs, so a second message waits instead of racing the first.
  busy_until      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table messages (
  id            uuid primary key default gen_random_uuid(),
  thread_id     uuid not null references threads (id) on delete cascade,
  workspace_id  uuid not null,
  role          text not null check (role in ('user', 'assistant')),
  parts         jsonb not null,
  created_at    timestamptz not null default now()
);
create index messages_thread on messages (thread_id, created_at);

create table proposals (
  id               uuid primary key default gen_random_uuid(),
  thread_id        uuid not null references threads (id) on delete cascade,
  workspace_id     uuid not null,
  listing_id       uuid not null,
  base_version     int not null,
  operations       jsonb not null,
  changes          jsonb not null,
  diff             jsonb not null,
  status           text not null default 'pending'
                   check (status in ('pending', 'approved', 'applied', 'rejected', 'superseded', 'failed')),
  applied_version  int,
  error            text,
  created_by       uuid not null,
  decided_by       uuid,
  created_at       timestamptz not null default now(),
  decided_at       timestamptz
);
create index proposals_thread on proposals (thread_id, created_at);

alter table threads enable row level security;
alter table messages enable row level security;
alter table proposals enable row level security;

create policy threads_tenant on threads
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (workspace_id = hirevine.current_workspace_id() or hirevine.is_system());
create policy messages_tenant on messages
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (workspace_id = hirevine.current_workspace_id() or hirevine.is_system());
create policy proposals_tenant on proposals
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (workspace_id = hirevine.current_workspace_id() or hirevine.is_system());
