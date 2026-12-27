-- "Checked by Fursday": two more checks an admin can record.
--   1. Hosts: home photos reviewed (boarding hosts). Only the date is kept on the public profile.
--   2. Pets: the Fursday team has looked over the pet's profile and vaccination record.
-- Neither one blocks a booking; they are shown to people so they can see what was checked.

alter table public.sitter_profiles add column if not exists home_photos_reviewed_at timestamptz;
alter table public.pet_profiles add column if not exists reviewed_at timestamptz;
alter table public.pet_profiles add column if not exists reviewed_by uuid references public.users(id) on delete set null;

-- Extends 063's guard: a host cannot mark their own home photos as reviewed.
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
    new.home_photos_reviewed_at := null;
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
     or new.fursday_verified_at is distinct from old.fursday_verified_at
     or new.home_photos_reviewed_at is distinct from old.home_photos_reviewed_at then
    raise exception 'Only Fursday can change verification, badges, Top Host or the Founding perk' using errcode = '42501';
  end if;

  -- New home photos need a new look.
  if new.home_photos is distinct from old.home_photos then new.home_photos_reviewed_at := null; end if;
  return new;
end $$;

-- A parent cannot mark their own pet as reviewed. Changing the vaccination record puts it back under review.
create or replace function public.guard_pet_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin_user() then return new; end if;

  if tg_op = 'INSERT' then
    new.reviewed_at := null;
    new.reviewed_by := null;
    return new;
  end if;

  if new.reviewed_at is distinct from old.reviewed_at or new.reviewed_by is distinct from old.reviewed_by then
    raise exception 'Only Fursday can review a pet profile' using errcode = '42501';
  end if;
  if new.vaccination_cert_url is distinct from old.vaccination_cert_url
     or new.vaccinated_until is distinct from old.vaccinated_until then
    new.reviewed_at := null;
    new.reviewed_by := null;
  end if;
  return new;
end $$;

drop trigger if exists pet_profiles_guard_review on public.pet_profiles;
create trigger pet_profiles_guard_review
  before insert or update on public.pet_profiles
  for each row execute function public.guard_pet_review();

-- Admin decision in one call: mark a pet profile reviewed, or take the mark off.
create or replace function public.admin_review_pet(p_id uuid, p_reviewed boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin_user() then
    raise exception 'Only admins can review pet profiles' using errcode = '42501';
  end if;
  update public.pet_profiles
     set reviewed_at = case when p_reviewed then now() else null end,
         reviewed_by = case when p_reviewed then auth.uid() else null end
   where id = p_id;
end $$;

grant execute on function public.admin_review_pet(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';

select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'sitter_profiles' and column_name = 'home_photos_reviewed_at') as host_col,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'pet_profiles' and column_name in ('reviewed_at', 'reviewed_by')) as pet_cols,
  (select count(*) from pg_proc where proname in ('admin_review_pet', 'guard_pet_review')) as functions,
  (select count(*) from pg_trigger where tgname = 'pet_profiles_guard_review') as pet_trigger;
