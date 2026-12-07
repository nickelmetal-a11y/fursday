-- 052: Founding Host tiers. Replaces "first 20 hosts pay 0% forever" with two timed batches:
-- batch 1 (first 10 hosts): 0% commission for 3 months, batch 2 (next 10): 5% for 3 months,
-- then the normal 15%. Slots, rates and months live in app_settings (Admin -> Settings -> Founding Hosts),
-- so they can be changed without SQL. The rate is copied onto the host when the perk is granted, so a
-- later settings change only affects hosts granted afterwards.
-- Safe to run more than once. Run after 051.

alter table public.sitter_profiles add column if not exists founding_tier smallint check (founding_tier in (1, 2));
alter table public.sitter_profiles add column if not exists founding_pct numeric(5,2);
alter table public.sitter_profiles add column if not exists founding_until timestamptz;

insert into public.app_settings (key, value) values
  ('founding_tier1_slots', '10'), ('founding_tier1_pct', '0'), ('founding_tier1_months', '3'),
  ('founding_tier2_slots', '10'), ('founding_tier2_pct', '5'), ('founding_tier2_months', '3')
on conflict (key) do nothing;

-- Hosts who already hold the old perk: the first 10 (by approval date) become batch 1, the rest batch 2.
-- Their 3 months start now. Running this again changes nothing.
with ranked as (
  select id, row_number() over (order by coalesce(approved_at, created_at), id) as rn
  from public.sitter_profiles
  where is_founding_sitter and founding_tier is null
)
update public.sitter_profiles sp set
  founding_tier = case when r.rn <= 10 then 1 else 2 end,
  founding_pct = case when r.rn <= 10 then 0 else 5 end,
  founding_until = now() + interval '3 months'
from ranked r
where sp.id = r.id;

-- The database picks the rate for each new booking: the host's Founding rate while the period lasts, else 15%.
-- A host from before 052 with no end date keeps the old 0% until an admin sets a tier.
create or replace function public.set_booking_commission() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.sitter_id is not distinct from old.sitter_id then
    return new;
  end if;
  new.commission_pct := coalesce(
    (select case when sp.is_founding_sitter and (sp.founding_until is null or sp.founding_until > now())
                 then coalesce(sp.founding_pct, 0) else 15 end
       from public.sitter_profiles sp where sp.id = new.sitter_id),
    15);
  return new;
end $$;

-- Hosts must not be able to change their own Founding rate (extends 051's guard).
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
     or new.approved_at is distinct from old.approved_at then
    raise exception 'Only Fursday can change verification, badges, Top Host or the Founding perk' using errcode = '42501';
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';

select key, value from public.app_settings where key like 'founding_%' order by key;
