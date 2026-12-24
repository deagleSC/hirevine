-- Invite links: an admin gives one email address a number of listings. The link carries a code; only its hash is
-- kept, so a link can't be read back from here. Redeeming adds a grant with source 'invite_link', once.

create table invite_links (
  id            uuid primary key default gen_random_uuid(),
  email         text not null check (length(email) between 3 and 254),
  listings      int not null check (listings between 1 and 50),
  code_hash     text not null unique,
  reason        text not null check (length(reason) between 1 and 500),
  created_by    uuid not null,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  revoked_at    timestamptz,
  redeemed_at   timestamptz,
  redeemed_by   uuid,
  workspace_id  uuid,
  grant_id      uuid references quota_grants (id),
  check (revoked_at is null or redeemed_at is null)
);
create index invite_links_created on invite_links (created_at desc);
create index invite_links_redeemed_by on invite_links (redeemed_by) where redeemed_by is not null;

alter table invite_links enable row level security;
create policy invite_links_system on invite_links for all using (hirevine.is_system()) with check (hirevine.is_system());
