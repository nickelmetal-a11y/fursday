-- 069: browser push alerts (Web Push). One row per browser or home-screen app a person
-- turned alerts on in, so a person can have a phone and a computer at the same time.
-- The server (api/notify.js, service key) reads these to send; people can only see, add
-- and remove their own.
-- save_push_subscription() hands a browser's row to whoever is signed in now, so a shared
-- device does not keep alerting the previous person.
-- Safe to run more than once. Run after 068.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;

drop policy if exists "Read own push subscriptions" on public.push_subscriptions;
create policy "Read own push subscriptions" on public.push_subscriptions for select
  using (user_id = auth.uid());
drop policy if exists "Remove own push subscriptions" on public.push_subscriptions;
create policy "Remove own push subscriptions" on public.push_subscriptions for delete
  using (user_id = auth.uid());
grant select, delete on public.push_subscriptions to authenticated;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'incomplete subscription';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
end;
$$;
revoke all on function public.save_push_subscription(text, text, text, text) from public;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- Check: 1 table, 2 rules, 1 function.
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'push_subscriptions') as tables,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'push_subscriptions') as rules,
  (select count(*) from pg_proc where proname = 'save_push_subscription') as functions;
