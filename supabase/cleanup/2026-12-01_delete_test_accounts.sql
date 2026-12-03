-- One-off cleanup (2026-12-01): delete the fake test parents and hosts and
-- everything linked to them (pets, bookings, messages, reviews, payment
-- history, requests, notifications...). Not a migration: run it once by hand.
--
-- Deleted: accounts with an @example.com email, "(TEST" in the name, or
-- named "Sitter Test ...".
-- Always kept: every admin and every @fursday.in account, plus settings,
-- promos, cities and zones.
--
-- STEP 1: run this file as it is. NOTHING is deleted. The result lists the
--         accounts that would be deleted, the accounts that stay, and how
--         many rows each table would lose.
-- STEP 2: if that looks right, change 'count' to 'delete' on the line
--         marked >>> near the bottom and run it again. It is all or nothing:
--         if any step fails, nothing changes.

drop table if exists _doomed;
create temp table _doomed as
with accounts as (
  select a.id, a.email, p.name, coalesce(p.is_admin, false) as is_admin
  from auth.users a left join public.users p on p.id = a.id
  union
  select p.id, p.email, p.name, coalesce(p.is_admin, false)
  from public.users p where not exists (select 1 from auth.users a where a.id = p.id)
)
select id, email, name from accounts
where (email ilike '%@example.com' or name ilike '%(TEST%' or name ilike 'Sitter Test%')
  and not is_admin
  and coalesce(email, '') not ilike '%@fursday.in';

create or replace function pg_temp.add_counts(a jsonb, b jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from (
    select k, sum(v::bigint) as v
    from (select key k, value v from jsonb_each_text(a) union all select key, value from jsonb_each_text(b)) x
    group by k) y;
$$;

-- Deletes the rows of tbl matching pred, after first deleting every public
-- row that points at them (rows that the database would set to null are left).
create or replace function pg_temp.purge(tbl regclass, pred text, depth int) returns jsonb language plpgsql as $$
declare fk record; n bigint; acc jsonb := '{}';
begin
  if depth > 8 then raise exception 'Links nested too deep at %', tbl; end if;
  for fk in
    select c.conrelid::regclass as child, a.attname as col, pa.attname as refcol
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace ns on ns.oid = cl.relnamespace
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
    where c.contype = 'f' and c.confrelid = tbl and c.conrelid <> tbl
      and ns.nspname = 'public' and c.confdeltype in ('a', 'r', 'c')
      and array_length(c.conkey, 1) = 1
  loop
    acc := pg_temp.add_counts(acc, pg_temp.purge(fk.child,
      format('%I in (select %I from %s where %s)', fk.col, fk.refcol, tbl, pred), depth + 1));
  end loop;
  execute format('with d as (delete from %s where %s returning 1) select count(*) from d', tbl, pred) into n;
  if n > 0 then acc := pg_temp.add_counts(acc, jsonb_build_object(tbl::text, n)); end if;
  return acc;
end $$;

create or replace function pg_temp.run(mode text) returns table(section text, item text, rows_affected bigint) language plpgsql as $$
declare rep jsonb := '{}';
begin
  begin
    rep := pg_temp.purge('public.users', 'id in (select id from _doomed)', 0);
    rep := pg_temp.add_counts(rep, pg_temp.purge('auth.users', 'id in (select id from _doomed)', 0));
    if mode <> 'delete' then raise exception 'fursday_dry_run'; end if;
  exception when others then
    if sqlerrm <> 'fursday_dry_run' then raise; end if;
  end;
  return query
    select case when mode = 'delete' then '3. deleted rows' else '3. rows that would be deleted' end, key, value::bigint
      from jsonb_each_text(rep)
    union all
    select case when mode = 'delete' then '1. deleted account' else '1. account to delete' end, coalesce(name, '-') || ' <' || coalesce(email, '-') || '>', null::bigint
      from _doomed
    union all
    select '2. account that stays', coalesce(p.name, '-') || ' <' || coalesce(a.email, p.email, '-') || '>' || case when p.is_admin then ' (admin)' else '' end, null::bigint
      from auth.users a full join public.users p on p.id = a.id
      where coalesce(a.id, p.id) not in (select id from _doomed)
    order by 1, 2;
end $$;

-- >>> change 'count' to 'delete' for STEP 2
select * from pg_temp.run('count');
