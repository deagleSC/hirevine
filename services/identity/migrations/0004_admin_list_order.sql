-- The admin app pages through accounts and organisations, newest first, by created date and ID.
create index users_created on users (created_at desc, id desc);
create index workspaces_created on workspaces (created_at desc, id desc);
