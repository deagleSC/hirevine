-- Platform tables added in Phase 3 (applied by hirevine-migrate as version 0000_platform_02, in every
-- service schema): consumer runs that failed after their last retry (the admin Jobs page), fixed-window
-- rate limit counters, and the model output cache.

create table consumer_failures (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null,
  consumer     text not null,
  event_type   text not null,
  envelope     jsonb not null,
  error        text not null,
  attempts     int not null default 1,
  failed_at    timestamptz not null default now(),
  retried_at   timestamptz,
  resolved_at  timestamptz,
  unique (event_id, consumer)
);
create index consumer_failures_open on consumer_failures (failed_at desc) where resolved_at is null;

create table rate_limits (
  key           text not null,
  window_start  timestamptz not null,
  count         int not null default 0,
  primary key (key, window_start)
);

-- Keyed by a hash of the task, provider, models, schema and prompt, so any change misses the cache.
create table llm_cache (
  key_hash    text primary key,
  task        text not null,
  response    jsonb not null,
  created_at  timestamptz not null default now()
);

alter table consumer_failures enable row level security;
alter table rate_limits enable row level security;
alter table llm_cache enable row level security;
create policy consumer_failures_system on consumer_failures using (hirevine.is_system()) with check (hirevine.is_system());
create policy rate_limits_system on rate_limits using (hirevine.is_system()) with check (hirevine.is_system());
create policy llm_cache_system on llm_cache using (hirevine.is_system()) with check (hirevine.is_system());
