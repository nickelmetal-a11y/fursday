-- Fix (2026-12-03): Delete account failed for accounts that had uploaded
-- photos. Supabase Storage keeps the uploader in storage.objects.owner, which
-- points at auth.users and blocks deleting the sign-in account. The files
-- stay (as before); they just stop pointing at the deleted account.
-- Run AFTER 042. Same function as 042 plus that one step.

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

revoke all on function public.admin_delete_account(uuid, boolean, text) from public, anon;
grant execute on function public.admin_delete_account(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
