-- 056: report and block people and content (Apple 1.2 and Google's user-generated
-- content policy both require an in-app way to report objectionable content and to
-- block abusive people).
-- * user_blocks: one row per person you blocked. A block works both ways for chat and
--   new bookings: neither of you can message or book the other while it stands.
-- * content_reports: what people report (a chat, a review, a profile, a photo). Only
--   admins read and handle them (Admin -> Safety reports).
-- Safe to run more than once. Run after 055.

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.users(id) on delete cascade,
  blocked_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;
drop policy if exists "Read own blocks" on public.user_blocks;
create policy "Read own blocks" on public.user_blocks for select
  using (blocker_id = auth.uid() or public.is_admin_user());
drop policy if exists "Add own blocks" on public.user_blocks;
create policy "Add own blocks" on public.user_blocks for insert
  with check (blocker_id = auth.uid());
drop policy if exists "Remove own blocks" on public.user_blocks;
create policy "Remove own blocks" on public.user_blocks for delete
  using (blocker_id = auth.uid());
grant select, insert, delete on public.user_blocks to authenticated;

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.users(id) on delete cascade,
  reported_user_id uuid references public.users(id) on delete set null,
  kind text not null check (kind in ('chat', 'review', 'profile', 'photo', 'pet', 'other')),
  ref_id text,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open', 'reviewed', 'actioned', 'dismissed')),
  admin_note text,
  handled_by uuid references public.users(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists content_reports_status on public.content_reports(status, created_at desc);
alter table public.content_reports enable row level security;
drop policy if exists "Send own reports" on public.content_reports;
create policy "Send own reports" on public.content_reports for insert
  with check (reporter_id = auth.uid());
drop policy if exists "Read own reports" on public.content_reports;
create policy "Read own reports" on public.content_reports for select
  using (reporter_id = auth.uid() or public.is_admin_user());
drop policy if exists "Admins handle reports" on public.content_reports;
create policy "Admins handle reports" on public.content_reports for update
  using (public.is_admin_user()) with check (public.is_admin_user());
grant select, insert on public.content_reports to authenticated;
grant update on public.content_reports to authenticated;

-- The other person in a chat or a new booking. Blocked either way, nothing is sent.
-- The message is deliberately vague so it does not tell the blocked person who blocked them.
create or replace function public.guard_blocked_pair()
returns trigger language plpgsql security definer set search_path = public as $$
declare other uuid; host_user uuid;
begin
  if auth.uid() is null or public.is_admin_user() then return new; end if;
  if tg_table_name = 'messages' then
    select case when b.pet_parent_id = auth.uid() then sp.user_id else b.pet_parent_id end into other
      from public.bookings b join public.sitter_profiles sp on sp.id = b.sitter_id
     where b.id = new.booking_id;
  elsif tg_table_name = 'conversation_messages' then
    select case when c.pet_parent_id = auth.uid() then sp.user_id else c.pet_parent_id end into other
      from public.conversations c join public.sitter_profiles sp on sp.id = c.sitter_id
     where c.id = new.conversation_id;
  elsif tg_table_name = 'bookings' then
    select user_id into host_user from public.sitter_profiles where id = new.sitter_id;
    other := case when new.pet_parent_id = auth.uid() then host_user else new.pet_parent_id end;
  end if;
  if other is not null and exists (
    select 1 from public.user_blocks
     where (blocker_id = auth.uid() and blocked_id = other)
        or (blocker_id = other and blocked_id = auth.uid())
  ) then
    raise exception 'This conversation is not available.' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['messages', 'conversation_messages', 'bookings'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_guard_blocked', t);
      execute format('create trigger %I before insert on public.%I for each row execute function public.guard_blocked_pair()', t || '_guard_blocked', t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

select to_regclass('public.user_blocks') as blocks,
       to_regclass('public.content_reports') as reports,
       (select count(*) from pg_trigger where tgname like '%_guard_blocked') as block_triggers;
