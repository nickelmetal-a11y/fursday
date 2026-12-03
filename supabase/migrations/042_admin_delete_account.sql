-- Lets an admin delete an account and everything linked to it from the admin
-- website (People tab): test accounts now, account deletion requests later.
--
-- admin_delete_account(target, really):
--   really = false  -> nothing changes; returns how many rows each table would lose
--   really = true   -> deletes them, all or nothing, and writes an audit log row
-- Refused for: non-admins, your own account, admin accounts, and accounts with
-- live (real money) payments, whose booking records must be kept.
--
-- Deletes every public row that points at the account (pets, bookings, the
-- host profile and its bookings, messages, reviews, payment history...). Rows
-- the database would set to null are left. Photos in storage are not removed.

create or replace function public._add_counts(a jsonb, b jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from (
    select k, sum(v::bigint) as v
    from (select key k, value v from jsonb_each_text(a) union all select key, value from jsonb_each_text(b)) x
    group by k) y;
$$;

create or replace function public._purge_rows(tbl regclass, pred text, depth int) returns jsonb
language plpgsql security definer set search_path = public as $$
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
    acc := public._add_counts(acc, public._purge_rows(fk.child,
      format('%I in (select %I from %s where %s)', fk.col, fk.refcol, tbl, pred), depth + 1));
  end loop;
  execute format('with d as (delete from %s where %s returning 1) select count(*) from d', tbl, pred) into n;
  if n > 0 then acc := public._add_counts(acc, jsonb_build_object(tbl::text, n)); end if;
  return acc;
end $$;

revoke all on function public._add_counts(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public._purge_rows(regclass, text, int) from public, anon, authenticated;

create or replace function public.admin_delete_account(target uuid, really boolean default false, note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  who record;
  pred text := format('id = %L', target);
  rep jsonb := '{}';
begin
  if not public.is_admin_user() then raise exception 'Only admins can delete accounts'; end if;
  if target = auth.uid() then raise exception 'You cannot delete your own account'; end if;

  select coalesce(p.name, '') as name, coalesce(a.email, p.email, '') as email, coalesce(p.is_admin, false) as is_admin
    into who
    from auth.users a full join public.users p on p.id = a.id
    where coalesce(a.id, p.id) = target;
  if not found then raise exception 'No such account'; end if;
  if who.is_admin then raise exception 'This is an admin account. Remove admin rights first.'; end if;

  if exists (
    select 1 from public.bookings b
    where (b.pet_parent_id = target or b.sitter_id in (select s.id from public.sitter_profiles s where s.user_id = target))
      and b.payment_mode = 'live'
      and b.payment_status in ('held', 'paid', 'partially_refunded', 'refunded')
  ) then
    raise exception 'This account has real payments. Their booking records must be kept, so it cannot be deleted here.';
  end if;

  begin
    rep := public._purge_rows('public.users', pred, 0);
    rep := public._add_counts(rep, public._purge_rows('auth.users', pred, 0));
    if not really then raise exception 'fursday_dry_run'; end if;
  exception when others then
    if sqlerrm <> 'fursday_dry_run' then raise; end if;
  end;

  if really then
    insert into public.admin_audit_logs (admin_id, action, resource_type, resource_id, old_value, reason)
    values (auth.uid(), 'delete_account', 'users', target,
            jsonb_build_object('name', who.name, 'rows_deleted', rep), nullif(note, ''));
  end if;

  return jsonb_build_object('name', who.name, 'email', who.email, 'deleted', really, 'rows', rep);
end $$;

-- The fake accounts made for testing: @example.com email, "(TEST" in the name,
-- or named "Sitter Test ...". Admins and @fursday.in accounts never count.
create or replace function public.admin_test_accounts()
returns table (id uuid, name text, email text) language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_admin_user() then raise exception 'Only admins can list test accounts'; end if;
  return query
    select coalesce(a.id, p.id), p.name, coalesce(a.email, p.email)::text
    from auth.users a full join public.users p on p.id = a.id
    where (coalesce(a.email, p.email) ilike '%@example.com' or p.name ilike '%(TEST%' or p.name ilike 'Sitter Test%')
      and not coalesce(p.is_admin, false)
      and coalesce(a.email, p.email, '') not ilike '%@fursday.in'
    order by p.name;
end $$;

revoke all on function public.admin_delete_account(uuid, boolean, text) from public, anon;
revoke all on function public.admin_test_accounts() from public, anon;
grant execute on function public.admin_delete_account(uuid, boolean, text) to authenticated;
grant execute on function public.admin_test_accounts() to authenticated;

notify pgrst, 'reload schema';
