-- The template's own tables: a ping a user starts, and the receipt its consumer writes when the
-- platform.pinged event arrives. `deliveries` counts how often the consumer's change ran: it must stay 1.
create table pings (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  created_by    uuid not null,
  created_at    timestamptz not null default now()
);

create table ping_receipts (
  ping_id       uuid primary key references pings (id) on delete cascade,
  workspace_id  uuid not null,
  event_id      uuid not null,
  deliveries    int not null default 1,
  received_at   timestamptz not null default now()
);

alter table pings enable row level security;
alter table ping_receipts enable row level security;

create policy pings_tenant on pings
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (workspace_id = hirevine.current_workspace_id() or hirevine.is_system());

create policy ping_receipts_tenant on ping_receipts
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (hirevine.is_system());
