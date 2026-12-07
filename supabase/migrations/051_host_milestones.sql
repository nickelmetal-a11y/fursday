-- Host milestones: badges for finishing a profile and for business done through Fursday,
-- plus small bonus credits. A bonus is locked until the host has done a set amount of
-- bookings (bonus_unlock_business_rs, Rs.500), then it is paid out with a payout.
-- Only the hourly server job (api/payments sweep) writes this table; hosts can only read
-- their own rows, so a browser cannot award itself anything.

alter table public.sitter_profiles add column if not exists badges text[] not null default '{}';

create table if not exists public.host_milestones (
  id uuid primary key default gen_random_uuid(),
  sitter_id uuid not null references public.sitter_profiles(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  key text not null,
  reached_at timestamptz not null default now(),
  credit_paise integer not null default 0,
  credit_status text check (credit_status in ('locked', 'unlocked', 'paid', 'expired')),
  unlocked_at timestamptz,
  paid_at timestamptz,
  expires_at timestamptz,
  unique (sitter_id, key)
);
create index if not exists idx_host_milestones_user on public.host_milestones(user_id);
create index if not exists idx_host_milestones_credit on public.host_milestones(credit_status) where credit_status is not null;

alter table public.host_milestones enable row level security;
drop policy if exists "Hosts read own milestones" on public.host_milestones;
create policy "Hosts read own milestones" on public.host_milestones
  for select using (user_id = auth.uid() or public.is_admin_user());
drop policy if exists "Admins update milestones" on public.host_milestones;
create policy "Admins update milestones" on public.host_milestones
  for update using (public.is_admin_user()) with check (public.is_admin_user());

-- Hosts must not be able to give themselves a badge (extends 043's guard).
create or replace function public.guard_host_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin_user() then return new; end if;

  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'pending') then new.status := 'draft'; end if;
    new.aadhaar_verified := false;
    new.is_top_sitter := false;
    new.is_founding_sitter := false;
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
     or new.badges is distinct from old.badges
     or new.approved_at is distinct from old.approved_at then
    raise exception 'Only Fursday can change verification, badges, Top Host or the Founding perk' using errcode = '42501';
  end if;
  return new;
end $$;

-- Admin-editable amounts (Admin -> Settings).
insert into public.app_settings (key, value) values ('bonus_unlock_business_rs', '500'), ('bonus_expiry_days', '120')
on conflict (key) do nothing;

notify pgrst, 'reload schema';

select key, value from public.app_settings where key like 'bonus_%';
