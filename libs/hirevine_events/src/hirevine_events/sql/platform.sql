-- Platform tables in every service schema (applied by hirevine-migrate as version 0000_platform).
-- search_path is the service's schema while this runs.

-- Transactional outbox: written in the same transaction as the change it announces.
create table outbox (
  id          uuid primary key,
  type        text not null,
  version     int not null,
  envelope    jsonb not null,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  attempts    int not null default 0,
  last_error  text
);
create index outbox_unsent on outbox (created_at) where sent_at is null;

-- Inbox: one row per (event, consumer) handled, written in the consumer's own transaction.
create table inbox (
  event_id    uuid not null,
  consumer    text not null,
  event_type  text not null,
  handled_at  timestamptz not null default now(),
  primary key (event_id, consumer)
);

-- Idempotency-Key store for commands (hirevine_core.idempotency).
create table idempotency_keys (
  scope             text not null,
  key               text not null,
  fingerprint       text not null,
  status            int,
  response_headers  text,
  response_body     bytea,
  created_at        timestamptz not null default now(),
  primary key (scope, key)
);

-- Any transaction may write to the outbox (an event commits with the change it announces); only
-- the service's own system work reads, relays or changes outbox rows, and only it touches the rest.
alter table outbox enable row level security;
alter table inbox enable row level security;
alter table idempotency_keys enable row level security;
create policy outbox_append on outbox for insert with check (true);
create policy outbox_system on outbox using (hirevine.is_system()) with check (hirevine.is_system());
create policy inbox_system on inbox using (hirevine.is_system()) with check (hirevine.is_system());
create policy idempotency_system on idempotency_keys using (hirevine.is_system()) with check (hirevine.is_system());
