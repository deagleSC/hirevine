-- The day a hiring team told candidates to expect a decision by. A date the team chose, not a deadline: nothing
-- happens when it passes. The application service can't tell whose listing an id is, so the workspace is part of the
-- key and candidates are matched on both.
create table reply_dates (
  workspace_id  uuid not null,
  job_id        uuid not null,
  reply_by      date not null,
  updated_at    timestamptz not null default now(),
  primary key (workspace_id, job_id)
);

alter table reply_dates enable row level security;
create policy reply_dates_access on reply_dates
  using ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
         or exists (select 1 from applications a where a.job_id = reply_dates.job_id
                    and a.workspace_id = reply_dates.workspace_id and a.candidate_id = hirevine.current_user_id())
         or hirevine.is_system())
  with check ((workspace_id = hirevine.current_workspace_id() and hirevine.current_role_name() = 'manager')
              or hirevine.is_system());
