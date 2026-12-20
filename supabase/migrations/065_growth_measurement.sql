-- Growth measurement: where each person came from, which accounts are the team's, and a small event log
-- for the Admin funnel. Nothing here changes how bookings or money work.
--
-- users.signup_source  first-touch link tag (the ?src= part of the link they arrived on), set once at signup
-- users.heard_from     the optional "How did you hear about us?" answer, set once
-- users.is_team        admins, family and test accounts: every Admin growth number leaves them out
-- app_events           landing, profile views and the "why this host" answer; read by admins only

alter table public.users add column if not exists signup_source text;
alter table public.users add column if not exists heard_from text;
alter table public.users add column if not exists is_team boolean not null default false;

update public.users set is_team = true
where is_team = false
  and (is_admin = true or email ilike '%@example.com' or email ilike '%@fursday.in');

-- Only an admin may change is_team. Everyone else's change is quietly kept as it was (and a new row is never team).
create or replace function public.guard_is_team()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.is_team and auth.uid() is not null and not public.is_admin_user() then new.is_team := false; end if;
  elsif new.is_team is distinct from old.is_team and auth.uid() is not null and not public.is_admin_user() then
    new.is_team := old.is_team;
  end if;
  return new;
end $$;

drop trigger if exists users_guard_is_team on public.users;
create trigger users_guard_is_team before insert or update of is_team on public.users
  for each row execute function public.guard_is_team();

-- The app calls this once after signup. It only fills a blank, so the first answer wins.
create or replace function public.record_signup_source(p_src text, p_heard text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  update public.users set
    signup_source = coalesce(signup_source, nullif(left(lower(regexp_replace(coalesce(p_src, ''), '[^a-zA-Z0-9_.-]', '', 'g')), 60), '')),
    heard_from    = coalesce(heard_from,    nullif(left(lower(regexp_replace(coalesce(p_heard, ''), '[^a-zA-Z0-9_.-]', '', 'g')), 40), ''))
  where id = auth.uid();
end $$;
grant execute on function public.record_signup_source(text, text) to authenticated;

create table if not exists public.app_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (name in ('landing', 'profile_view', 'pick_reason')),
  session_id text check (char_length(session_id) <= 64),
  user_id uuid,
  sitter_id uuid,
  src text check (char_length(src) <= 60),
  meta jsonb
);
create index if not exists app_events_name_created on public.app_events (name, created_at desc);

alter table public.app_events enable row level security;

drop policy if exists "anyone can log an event" on public.app_events;
create policy "anyone can log an event" on public.app_events for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

drop policy if exists "admins read events" on public.app_events;
create policy "admins read events" on public.app_events for select to authenticated
  using (public.is_admin_user());

grant insert on public.app_events to anon, authenticated;
grant select on public.app_events to authenticated;

notify pgrst, 'reload schema';

-- Check: three columns, the function, the table and its two rules, and how many accounts were marked as team.
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name in ('signup_source', 'heard_from', 'is_team')) as user_columns,
  (select count(*) from pg_proc where proname in ('record_signup_source', 'guard_is_team')) as functions,
  (select count(*) from pg_policies where tablename = 'app_events') as event_rules,
  (select count(*) from public.users where is_team) as team_accounts;
