-- One-time links that let someone choose a new password. An admin makes them for now; emailed ones come with a
-- sending domain. Only the token's hash is kept.
create table password_reset_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users (id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,                    -- used, or replaced by a newer link
  created_at  timestamptz not null default now()
);
create index password_reset_tokens_user on password_reset_tokens (user_id) where used_at is null;

alter table password_reset_tokens enable row level security;
create policy password_reset_tokens_system on password_reset_tokens
  using (hirevine.is_system()) with check (hirevine.is_system());
