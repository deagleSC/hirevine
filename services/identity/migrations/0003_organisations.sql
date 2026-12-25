-- Organisations: a workspace now has several people, each an admin or a member, and hiring accounts open only from
-- an invite. The people who had workspaces become their admins; nothing else about a workspace changes.
alter table workspace_members drop constraint workspace_members_role_check;
update workspace_members set role = 'admin' where role = 'owner';
alter table workspace_members alter column role set default 'member';
alter table workspace_members add constraint workspace_members_role_check check (role in ('admin', 'member'));

-- One-time links to a hiring account. Hirevine invites an organisation's first admin (no workspace yet: accepting
-- makes it), and that organisation's admins invite the rest. Only the code's hash is kept.
create table invites (
  id                 uuid primary key default gen_random_uuid(),
  email              public.citext not null,
  role               text not null check (role in ('admin', 'member')),
  organisation_name  text check (length(organisation_name) between 1 and 120),
  listings           int check (listings between 1 and 50),
  workspace_id       uuid references workspaces (id) on delete cascade,
  code_hash          text not null unique,
  created_by         uuid not null references users (id) on delete cascade,
  created_at         timestamptz not null default now(),
  expires_at         timestamptz not null,
  revoked_at         timestamptz,
  accepted_at        timestamptz,
  accepted_by        uuid references users (id) on delete set null,
  -- A new organisation's invite names it and sets its listings; any other belongs to a workspace already.
  check ((organisation_name is null) = (listings is null)),
  check (organisation_name is not null or workspace_id is not null),
  check (organisation_name is null or role = 'admin'),
  check (revoked_at is null or accepted_at is null)
);
create index invites_workspace on invites (workspace_id, created_at desc);
create index invites_new_organisations on invites (created_at desc) where organisation_name is not null;
create index invites_accepted_by on invites (accepted_by) where accepted_by is not null;

alter table invites enable row level security;
create policy invites_system on invites using (hirevine.is_system()) with check (hirevine.is_system());
