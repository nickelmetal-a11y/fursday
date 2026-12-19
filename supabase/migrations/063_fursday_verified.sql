-- Fursday Verified: a blue tick only an admin can give, after a Fursday team member has met the host
-- or seen their home. Only the date is stored here (sitter_profiles is publicly readable); who gave it
-- and what was checked go to admin_audit_logs, which only admins can read.

alter table public.sitter_profiles add column if not exists fursday_verified_at timestamptz;

-- Extends 052's guard: a host cannot give themselves the tick.
create or replace function public.guard_host_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin_user() then return new; end if;

  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'pending') then new.status := 'draft'; end if;
    new.aadhaar_verified := false;
    new.is_top_sitter := false;
    new.is_founding_sitter := false;
    new.founding_tier := null;
    new.founding_pct := null;
    new.founding_until := null;
    new.badges := '{}';
    new.fursday_verified_at := null;
    return new;
  end if;

  if new.status is distinct from old.status
     and not (old.status in ('draft', 'pending', 'needs_changes', 'rejected') and new.status in ('draft', 'pending')) then
    raise exception 'Only Fursday can change a host''s status' using errcode = '42501';
  end if;
  if new.aadhaar_verified is distinct from old.aadhaar_verified
     or new.is_top_sitter is distinct from old.is_top_sitter
     or new.is_founding_sitter is distinct from old.is_founding_sitter
     or new.founding_tier is distinct from old.founding_tier
     or new.founding_pct is distinct from old.founding_pct
     or new.founding_until is distinct from old.founding_until
     or new.badges is distinct from old.badges
     or new.approved_at is distinct from old.approved_at
     or new.fursday_verified_at is distinct from old.fursday_verified_at then
    raise exception 'Only Fursday can change verification, badges, Top Host or the Founding perk' using errcode = '42501';
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';

select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'sitter_profiles' and column_name = 'fursday_verified_at';
