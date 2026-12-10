-- 055: the host availability calendar must work for hosts and be readable by parents.
-- Safe to run more than once. Covers three cases: the table is missing, its policies
-- were removed (a policy check on 2026-12-10 returned no rows), or migration 035 never ran.

create table if not exists public.sitter_availability (
  id uuid default gen_random_uuid() primary key,
  sitter_id uuid not null references public.sitter_profiles(id) on delete cascade,
  date date not null,
  time_slots text[],
  is_available boolean default true,
  max_bookings_per_day integer default 3,
  notes text,
  created_at timestamp default now(),
  updated_at timestamp default now()
);

alter table public.sitter_availability add column if not exists time_slots text[];
alter table public.sitter_availability add column if not exists is_available boolean default true;
alter table public.sitter_availability add column if not exists updated_at timestamp default now();

alter table public.sitter_availability enable row level security;

delete from public.sitter_availability a
  using public.sitter_availability b
  where a.sitter_id = b.sitter_id and a.date = b.date and a.ctid < b.ctid;

create unique index if not exists sitter_availability_one_per_day
  on public.sitter_availability(sitter_id, date);
create index if not exists idx_sitter_availability_sitter_id on public.sitter_availability(sitter_id);
create index if not exists idx_sitter_availability_date on public.sitter_availability(date);

drop policy if exists "Sitters can view their availability" on public.sitter_availability;
drop policy if exists "Sitters can update their availability" on public.sitter_availability;
drop policy if exists "Sitters can create availability" on public.sitter_availability;
drop policy if exists "Pet parents can view sitter availability" on public.sitter_availability;
drop policy if exists "Admins can view all availability" on public.sitter_availability;
drop policy if exists "Anyone reads availability" on public.sitter_availability;
drop policy if exists "Sitters delete own availability" on public.sitter_availability;
drop policy if exists "Hosts add own availability" on public.sitter_availability;
drop policy if exists "Hosts change own availability" on public.sitter_availability;
drop policy if exists "Hosts delete own availability" on public.sitter_availability;

-- Parents (and visitors) must see blocked days too, or a blocked day looks open.
create policy "Anyone reads availability" on public.sitter_availability
  for select using (true);

create policy "Hosts add own availability" on public.sitter_availability
  for insert with check (sitter_id in (select id from public.sitter_profiles where user_id = auth.uid()));

create policy "Hosts change own availability" on public.sitter_availability
  for update using (sitter_id in (select id from public.sitter_profiles where user_id = auth.uid()))
  with check (sitter_id in (select id from public.sitter_profiles where user_id = auth.uid()));

create policy "Hosts delete own availability" on public.sitter_availability
  for delete using (sitter_id in (select id from public.sitter_profiles where user_id = auth.uid()));

grant select on public.sitter_availability to anon, authenticated;
grant insert, update, delete on public.sitter_availability to authenticated;

-- Shows the result: expect four rows.
select policyname, cmd from pg_policies where tablename = 'sitter_availability' order by policyname;
