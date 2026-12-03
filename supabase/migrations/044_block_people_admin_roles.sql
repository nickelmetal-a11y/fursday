-- Admin → People (2026-12-03):
-- 1. Block a person (usually a pet parent). A blocked person can still sign in
--    and read, but can't book, post requests, message or review. The app shows
--    them the reason and the support address.
-- 2. Make someone an admin, or remove admin, from the admin site instead of SQL.
-- 3. A suspended host can't accept, start or change bookings, or answer nearby
--    requests (Admin → Hosts → Suspend), even through the API.
-- Run AFTER 043.

alter table public.users add column if not exists is_blocked boolean not null default false;
alter table public.users add column if not exists blocked_reason text;

-- Only admins (or the SQL Editor / server) change the block.
create or replace function public.guard_user_block()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.is_blocked is distinct from old.is_blocked or new.blocked_reason is distinct from old.blocked_reason)
     and auth.uid() is not null and not public.is_admin_user() then
    raise exception 'Only an admin can block or unblock an account' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists users_guard_block on public.users;
create trigger users_guard_block before update of is_blocked, blocked_reason on public.users
  for each row execute function public.guard_user_block();

-- What the app asks after sign-in. Only about yourself.
create or replace function public.my_account_status()
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object('blocked', coalesce(is_blocked, false), 'reason', blocked_reason)
  from public.users where id = auth.uid();
$$;
revoke all on function public.my_account_status() from public, anon;
grant execute on function public.my_account_status() to authenticated;

-- Admin, blocked and reason for everyone, for the People tab.
create or replace function public.admin_people_flags()
returns table (id uuid, is_admin boolean, is_blocked boolean, blocked_reason text)
language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_admin_user() then raise exception 'Only admins can see this'; end if;
  return query select u.id, coalesce(u.is_admin, false), coalesce(u.is_blocked, false), u.blocked_reason from public.users u;
end $$;

create or replace function public.admin_set_admin(target uuid, make boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin_user() then raise exception 'Only admins can change admin access'; end if;
  if target = auth.uid() then raise exception 'You cannot change your own admin access'; end if;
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
  if blocked and exists (select 1 from public.users where id = target and is_admin) then raise exception 'Remove admin access before blocking'; end if;
  if blocked and length(coalesce(trim(reason), '')) < 5 then raise exception 'Give a reason (at least 5 characters)'; end if;
  update public.users set is_blocked = blocked, blocked_reason = case when blocked then trim(reason) else null end where id = target;
  if not found then raise exception 'No such account'; end if;
  insert into public.admin_audit_logs (admin_id, action, resource_type, resource_id, reason)
  values (auth.uid(), case when blocked then 'block_user' else 'unblock_user' end, 'users', target, nullif(trim(reason), ''));
end $$;

revoke all on function public.admin_people_flags() from public, anon;
revoke all on function public.admin_set_admin(uuid, boolean) from public, anon;
revoke all on function public.admin_set_blocked(uuid, boolean, text) from public, anon;
grant execute on function public.admin_people_flags() to authenticated;
grant execute on function public.admin_set_admin(uuid, boolean) to authenticated;
grant execute on function public.admin_set_blocked(uuid, boolean, text) to authenticated;

-- Blocked people and suspended hosts can't act. The SQL Editor, the server
-- and admins are not limited.
create or replace function public.guard_account_can_act()
returns trigger language plpgsql security definer set search_path = public as $$
declare host_id uuid;
begin
  if auth.uid() is null or public.is_admin_user() then return new; end if;
  if exists (select 1 from public.users where id = auth.uid() and is_blocked) then
    raise exception 'Your account is blocked. Contact support@fursday.in.' using errcode = '42501';
  end if;
  if tg_table_name = 'bookings' then host_id := new.sitter_id;
  elsif tg_table_name = 'broadcast_responses' then host_id := new.sitter_id;
  end if;
  if host_id is not null and exists (
    select 1 from public.sitter_profiles sp where sp.id = host_id and sp.user_id = auth.uid() and sp.status = 'suspended'
  ) then
    raise exception 'Your host account is suspended. Contact support@fursday.in.' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['bookings', 'broadcast_requests', 'broadcast_responses', 'conversations', 'conversation_messages', 'messages', 'reviews'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_guard_can_act', t);
      execute format('create trigger %I before insert or update on public.%I for each row execute function public.guard_account_can_act()', t || '_guard_can_act', t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
