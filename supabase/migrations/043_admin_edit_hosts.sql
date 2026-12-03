-- Bug (owner, 2026-12-03): Suspend in Admin → Hosts said "Host suspended" but
-- the status never changed. sitter_profiles only lets a host edit their own
-- row; no policy lets an admin edit someone else's, and Supabase reports that
-- as success with zero rows changed. Approve, Needs changes, Reject, Top Host
-- and Founding perk had the same problem for any host other than yourself.
--
-- 1. Admins may update any host profile.
-- 2. A host editing their own row can no longer change what only Fursday
--    decides: status (except draft -> pending when they submit or resubmit),
--    verification, Top Host and Founding perk. Before this a host could make
--    themselves "active" without approval through the API.
-- The SQL Editor and the server (no signed-in user) are not limited.

drop policy if exists "Admins update host profiles" on public.sitter_profiles;
create policy "Admins update host profiles" on public.sitter_profiles
  for update using (public.is_admin_user()) with check (public.is_admin_user());

-- The same gap on the other tables the admin site edits in the browser. No
-- migration ever gave admins update rights on bookings (cancel, reassign,
-- refund sent, payout paid, tip paid). Disputes and promos are repeated here
-- in case the dashboard policies differ. Adding a policy only adds access
-- for admins; nobody else gains anything.
drop policy if exists "Admins update bookings" on public.bookings;
create policy "Admins update bookings" on public.bookings
  for update using (public.is_admin_user()) with check (public.is_admin_user());

drop policy if exists "Admins resolve disputes" on public.disputes;
create policy "Admins resolve disputes" on public.disputes
  for update using (public.is_admin_user()) with check (public.is_admin_user());

drop policy if exists "Admins edit promo codes" on public.promo_codes;
create policy "Admins edit promo codes" on public.promo_codes
  for all using (public.is_admin_user()) with check (public.is_admin_user());

create or replace function public.guard_host_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin_user() then return new; end if;

  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'pending') then new.status := 'draft'; end if;
    new.aadhaar_verified := false;
    new.is_top_sitter := false;
    new.is_founding_sitter := false;
    return new;
  end if;

  if new.status is distinct from old.status
     and not (old.status in ('draft', 'pending', 'needs_changes', 'rejected') and new.status in ('draft', 'pending')) then
    raise exception 'Only Fursday can change a host''s status' using errcode = '42501';
  end if;
  if new.aadhaar_verified is distinct from old.aadhaar_verified
     or new.is_top_sitter is distinct from old.is_top_sitter
     or new.is_founding_sitter is distinct from old.is_founding_sitter
     or new.approved_at is distinct from old.approved_at then
    raise exception 'Only Fursday can change verification, Top Host or the Founding perk' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists sitter_profiles_guard on public.sitter_profiles;
create trigger sitter_profiles_guard before insert or update on public.sitter_profiles
  for each row execute function public.guard_host_profile();

notify pgrst, 'reload schema';

-- Check: who may edit these tables now.
select tablename, policyname, cmd from pg_policies
 where tablename in ('sitter_profiles', 'bookings', 'disputes', 'promo_codes') and cmd in ('UPDATE', 'ALL')
 order by tablename, policyname;
