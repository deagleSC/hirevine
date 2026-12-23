-- Production journeys, cleanup step 2 of 2: delete everything one run made, and nothing else.
--
-- A run's accounts are the only ones named e2e-<run>-...@example.com. Every row that belongs to those accounts or
-- their workspaces goes, in every service's schema, in one transaction. Tables are found by column name, so a new
-- table is covered without a change here. It refuses to run while a test resume or take-home is still in storage.
-- Safe to run again.
--
--   psql "$DATABASE_URL" -v run="$E2E_RUN_ID" -f e2e/production/cleanup.sql
\set ON_ERROR_STOP on
begin;
select set_config('e2e.run', :'run', true);

do $$
declare
  run      text := current_setting('e2e.run');
  user_ids    uuid[];
  space_ids   uuid[];
  strays   int := 0;
  n        bigint;
  t        record;
  services text[] := array['admin', 'analytics', 'application', 'assessment', 'builder', 'identity', 'interview',
                           'listing', 'notification', 'outcome', 'plan', 'screening', 'template'];
begin
  if run !~ '^[a-z0-9]{6,20}$' then
    raise exception 'bad run id: %', run;
  end if;
  select coalesce(array_agg(id), '{}') into user_ids
    from identity.users where email::text like 'e2e-' || run || '-%@example.com';
  select coalesce(array_agg(distinct workspace_id), '{}') into space_ids
    from identity.workspace_members where profile_id = any(user_ids);
  if cardinality(user_ids) = 0 then
    raise notice 'nothing to clean up for run %', run;
    return;
  end if;
  -- An attempt makes three accounts, and a run may be attempted several times before its cleanup.
  if cardinality(user_ids) > 40 then
    raise exception 'run % has % accounts, more than any run makes: not deleting', run, cardinality(user_ids);
  end if;

  -- Files are the services' to delete (erase.sql). Local stacks keep them on disk and have no storage schema.
  if to_regclass('storage.objects') is not null then
    execute 'select count(*) from storage.objects o where exists (select 1 from unnest($1) u where o.name like ''%/'' || u || ''/%'')'
      into strays using user_ids;
    if strays > 0 then
      raise exception '% test file(s) still in storage: run erase.sql and wait for the hourly outbox sweep', strays;
    end if;
  end if;

  -- Events first: the inbox knows only event ids.
  create temp table e2e_events (id uuid primary key) on commit drop;
  for t in select table_schema from information_schema.tables
           where table_name = 'outbox' and table_schema = any(services) loop
    execute format(
      'insert into e2e_events select id from %I.outbox
        where (envelope ->> ''workspace_id'')::uuid = any($1) or (envelope -> ''data'' ->> ''user_id'')::uuid = any($2)
           or (envelope -> ''data'' ->> ''candidate_id'')::uuid = any($2) on conflict do nothing', t.table_schema)
      using space_ids, user_ids;
  end loop;
  for t in select c.table_schema, c.table_name, c.column_name
           from information_schema.columns c join information_schema.tables b using (table_schema, table_name)
           where c.table_schema = any(services) and b.table_type = 'BASE TABLE'
             and ((c.table_name in ('inbox', 'consumer_failures') and c.column_name = 'event_id')
               or (c.table_name = 'outbox' and c.column_name = 'id')) loop
    execute format('delete from %I.%I where %I in (select id from e2e_events)', t.table_schema, t.table_name, t.column_name);
  end loop;

  -- Rate limits are keyed "<what>:<user or workspace id>".
  for t in select table_schema from information_schema.tables
           where table_name = 'rate_limits' and table_schema = any(services) loop
    execute format('delete from %I.rate_limits where split_part(key, '':'', 2) = any($1::text[])', t.table_schema)
      using (user_ids || space_ids)::text[];
  end loop;

  -- Then everything a workspace, a candidate, a user or the test admin owns. Child rows go by cascade.
  for t in select c.table_schema, c.table_name, c.column_name
           from information_schema.columns c join information_schema.tables b using (table_schema, table_name)
           where c.table_schema = any(services) and b.table_type = 'BASE TABLE' and c.data_type = 'uuid'
             and c.table_name not in ('users', 'profiles', 'workspaces', 'workspace_members')
             and c.column_name in ('workspace_id', 'candidate_id', 'user_id', 'actor_id')
           order by 1, 2, 3 loop
    execute format('delete from %I.%I where %I = any($1)', t.table_schema, t.table_name, t.column_name)
      using case when t.column_name = 'workspace_id' then space_ids else user_ids end;
    get diagnostics n = row_count;
    if n > 0 then
      raise notice '%.% by %: %', t.table_schema, t.table_name, t.column_name, n;
    end if;
  end loop;

  delete from identity.workspaces where id = any(space_ids);
  delete from identity.users where id = any(user_ids);
  raise notice 'removed % account(s) and % workspace(s)', cardinality(user_ids), cardinality(space_ids);
end $$;

commit;
