-- Identity: users and credentials, sessions (refresh tokens), profiles, workspaces and members.
create extension if not exists citext with schema public;

create table users (
  id             uuid primary key default gen_random_uuid(),
  email          public.citext not null unique,
  password_hash  text not null,                -- argon2id, PHC string format
  status         text not null default 'active' check (status in ('active', 'disabled')),
  failed_logins  int not null default 0,
  locked_until   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table profiles (
  id            uuid primary key references users (id) on delete cascade,
  role          text not null check (role in ('manager', 'candidate', 'admin')),
  display_name  text not null check (length(display_name) between 1 and 120),
  created_at    timestamptz not null default now()
);

create table workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 120),
  created_at  timestamptz not null default now()
);

create table workspace_members (
  workspace_id  uuid not null references workspaces (id) on delete cascade,
  profile_id    uuid not null references profiles (id) on delete cascade,
  role          text not null default 'owner' check (role in ('owner')),
  created_at    timestamptz not null default now(),
  primary key (workspace_id, profile_id)
);
-- One workspace per manager in the MVP; organisations later add members without a data migration.
create unique index workspace_members_one_per_profile on workspace_members (profile_id);

create table refresh_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users (id) on delete cascade,
  token_hash  text not null unique,           -- sha256 of the token; the token itself is never stored
  family_id   uuid not null,                  -- every rotation of one sign-in shares a family
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  replaced_by uuid,
  created_at  timestamptz not null default now(),
  user_agent  text
);
create index refresh_tokens_family on refresh_tokens (family_id);

-- Sign-in rate limit per client IP (per email is failed_logins + locked_until on users).
create table sign_in_attempts (
  ip            text primary key,
  window_start  timestamptz not null default now(),
  attempts      int not null default 0
);

alter table users enable row level security;
alter table profiles enable row level security;
alter table workspaces enable row level security;
alter table workspace_members enable row level security;
alter table refresh_tokens enable row level security;
alter table sign_in_attempts enable row level security;

-- Credentials and sessions are only ever touched by the service's own auth flows.
create policy users_system on users using (hirevine.is_system()) with check (hirevine.is_system());
create policy refresh_tokens_system on refresh_tokens using (hirevine.is_system()) with check (hirevine.is_system());
create policy sign_in_attempts_system on sign_in_attempts using (hirevine.is_system()) with check (hirevine.is_system());

-- A user sees their own profile; admins see every profile.
create policy profiles_read on profiles for select
  using (id = hirevine.current_user_id() or hirevine.is_admin() or hirevine.is_system());
create policy profiles_write on profiles for all
  using (hirevine.is_system()) with check (hirevine.is_system());

-- A manager sees and renames their own workspace.
create policy workspaces_read on workspaces for select
  using (id = hirevine.current_workspace_id() or hirevine.is_admin() or hirevine.is_system());
create policy workspaces_update on workspaces for update
  using (id = hirevine.current_workspace_id() or hirevine.is_system())
  with check (id = hirevine.current_workspace_id() or hirevine.is_system());
create policy workspaces_system on workspaces for insert with check (hirevine.is_system());
create policy workspaces_delete on workspaces for delete using (hirevine.is_system());

create policy members_read on workspace_members for select
  using (workspace_id = hirevine.current_workspace_id() or hirevine.is_admin() or hirevine.is_system());
create policy members_write on workspace_members for all
  using (hirevine.is_system()) with check (hirevine.is_system());
