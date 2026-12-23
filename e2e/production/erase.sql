-- Production journeys, cleanup step 1 of 2: ask every service to erase the test candidates.
--
-- This writes the same `user.deleted` event that deleting an account means everywhere else, so the services
-- remove the uploaded resumes and take-homes from storage themselves. The outbox sweep sends it at the start
-- of the next hour. Then run cleanup.sql.
--
--   psql "$DATABASE_URL" -v run="$E2E_RUN_ID" -f e2e/production/erase.sql
\set ON_ERROR_STOP on
insert into identity.outbox (id, type, version, envelope)
select e.id, 'user.deleted', 1, jsonb_build_object(
         'specversion', '1.0', 'id', e.id, 'type', 'user.deleted', 'version', 1, 'source', 'identity',
         'time', now(), 'workspace_id', null, 'subject', e.user_id, 'correlation_id', replace(e.id::text, '-', ''),
         'traceparent', null, 'data', jsonb_build_object('user_id', e.user_id))
from (
  select gen_random_uuid() as id, u.id as user_id
  from identity.users u join identity.profiles p on p.id = u.id
  where p.role = 'candidate' and :'run' ~ '^[a-z0-9]{6,20}$'
    and u.email::text like 'e2e-' || :'run' || '-%@example.com'
) e
returning type, envelope -> 'data' ->> 'user_id' as user_id;
