-- Super admin (owner, 2026-12-03): one account that no other admin can
-- delete, block or remove admin from. Only the SQL Editor (Supabase
-- dashboard) can make or unmake a super admin; the app and the admin
-- website cannot, even for an admin.
--
-- After running this, the owner marks their account in the SQL Editor:
--   update public.users set is_admin = true, is_super_admin = true
--    where id = (select id from auth.users where lower(email) = lower('<your email>'));
-- (Kept out of this file on purpose: no personal details in migrations.)
-- Run AFTER 044.

alter table public.users add column if not exists is_super_admin boolean not null default false;

create or replace function public.guard_super_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- The SQL Editor and the server run without a signed-in user: not limited.
  if auth.uid() is null then return coalesce(new, old); end if;

  if tg_op = 'DELETE' then
    if old.is_super_admin then raise exception 'The super admin account cannot be deleted' using errcode = '42501'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    new.is_super_admin := false;
    return new;
  end if;
  if new.is_super_admin is distinct from old.is_super_admin then
    raise exception 'Super admin can only be changed in the Supabase SQL Editor' using errcode = '42501';
  end if;
  if old.is_super_admin and (not coalesce(new.is_admin, false) or coalesce(new.is_blocked, false)) then
    raise exception 'The super admin cannot be blocked or lose admin access' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists users_guard_super_admin on public.users;
create trigger users_guard_super_admin before insert or update or delete on public.users
  for each row execute function public.guard_super_admin();

-- Delete account (042/045) runs as the database owner, so the trigger above
-- doesn't see the admin. Refuse it here too.
create or replace function public.admin_refuse_super_admin(target uuid) returns void
language plpgsql security definer stable set search_path = public as $$
begin
  if exists (select 1 from public.users where id = target and is_super_admin) then
    raise exception 'The super admin account cannot be deleted, blocked or lose admin access';
  end if;
end $$;
revoke all on function public.admin_refuse_super_admin(uuid) from public, anon, authenticated;

create or replace function public.admin_set_admin(target uuid, make boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin_user() then raise exception 'Only admins can change admin access'; end if;
  if target = auth.uid() then raise exception 'You cannot change your own admin access'; end if;
  if not make then perform public.admin_refuse_super_admin(target); end if;
  if make and exists (select 1 from public.users where id = target and is_blocked) then raise exception 'Unblock this person first'; end if;
  update public.users set is_admin = make where id = target;
  if not found then raise exception 'No such account'; end if;
  insert into public.admin_audit_logs (admin_id, action, resource_type, resource_id, new_value)
  values (auth.uid(), case when make then 'grant_admin' else 'remove_admin' end, 'users', target, jsonb_build_object('is_admin', make));
end $$;

create or replace function public.admin_set_blocked(target uuid, blocked boolean, reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin_user() then raise exception 'Only admins can block accounts'; end if;
  if target = auth.uid() then raise exception 'You cannot block yourself'; end if;
  if blocked then perform public.admin_refuse_super_admin(target); end if;
  if blocked and exists (select 1 from public.users where id = target and is_admin) then raise exception 'Remove admin access before blocking'; end if;
  if blocked and length(coalesce(trim(reason), '')) < 5 then raise exception 'Give a reason (at least 5 characters)'; end if;
  update public.users set is_blocked = blocked, blocked_reason = case when blocked then trim(reason) else null end where id = target;
  if not found then raise exception 'No such account'; end if;
  insert into public.admin_audit_logs (admin_id, action, resource_type, resource_id, reason)
  values (auth.uid(), case when blocked then 'block_user' else 'unblock_user' end, 'users', target, nullif(trim(reason), ''));
end $$;

-- 045's delete, with the super admin check first.
create or replace function public.admin_delete_account(target uuid, really boolean default false, note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  who record;
  pred text := format('id = %L', target);
  rep jsonb := '{}';
  files bigint := 0;
begin
  if not public.is_admin_user() then raise exception 'Only admins can delete accounts'; end if;
  if target = auth.uid() then raise exception 'You cannot delete your own account'; end if;
  perform public.admin_refuse_super_admin(target);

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
    if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner') then
      update storage.objects set owner = null where owner = target;
      get diagnostics files = row_count;
    end if;
    rep := public._add_counts(rep, public._purge_rows('auth.users', pred, 0));
    if not really then raise exception 'fursday_dry_run'; end if;
  exception when others then
    if sqlerrm <> 'fursday_dry_run' then raise; end if;
  end;
  if files > 0 then rep := public._add_counts(rep, jsonb_build_object('uploaded files kept (unlinked)', files)); end if;

  if really then
    insert into public.admin_audit_logs (admin_id, action, resource_type, resource_id, old_value, reason)
    values (auth.uid(), 'delete_account', 'users', target,
            jsonb_build_object('name', who.name, 'rows_deleted', rep), nullif(note, ''));
  end if;

  return jsonb_build_object('name', who.name, 'email', who.email, 'deleted', really, 'rows', rep);
end $$;

-- The People tab shows who the super admin is (return type changes, so drop first).
drop function if exists public.admin_people_flags();
create function public.admin_people_flags()
returns table (id uuid, is_admin boolean, is_super_admin boolean, is_blocked boolean, blocked_reason text)
language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_admin_user() then raise exception 'Only admins can see this'; end if;
  return query select u.id, coalesce(u.is_admin, false), coalesce(u.is_super_admin, false), coalesce(u.is_blocked, false), u.blocked_reason from public.users u;
end $$;
revoke all on function public.admin_people_flags() from public, anon;
grant execute on function public.admin_people_flags() to authenticated;

notify pgrst, 'reload schema';
