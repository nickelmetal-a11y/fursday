-- 039: tips paid out after the payout, paused weekly plans, and who may create notifications.
-- Safe to run more than once. Run after 038.

-- 1) How much of a booking's tip has actually been paid to the sitter ------------
-- Marking a payout paid sets it to tip_paise (the tip rode with that payout); a tip
-- added later stays owed until the admin marks it paid from Payouts → Tips to pay.
alter table public.bookings add column if not exists tip_paid_out_paise integer not null default 0;

-- Payouts already marked paid included every tip except the late ones still listed
-- as tip_unpaid without a matching tip_paid event.
update public.bookings b set tip_paid_out_paise = greatest(0, b.tip_paise - coalesce((
    select sum(e.amount_paise) from public.payment_events e
    where e.booking_id = b.id and e.kind = 'tip_unpaid'
      and not exists (select 1 from public.payment_events p
                      where p.booking_id = e.booking_id and p.kind = 'tip_paid' and p.gateway_ref is not distinct from e.gateway_ref)), 0))
where b.payout_status = 'paid' and b.tip_paise > 0 and b.tip_paid_out_paise = 0;

-- 2) Money guard (replaces 038's): same rules, plus tip_paid_out_paise -----------
create or replace function public.guard_booking_money() returns trigger language plpgsql security invoker set search_path = public as $$
declare caller text := coalesce(current_setting('request.jwt.claims', true)::json->>'role', '');
begin
  if caller = 'service_role' or current_user not in ('authenticated', 'anon') or public.is_admin_user() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.payment_status is not null and new.payment_status not in ('unpaid','pending') then new.payment_status := 'unpaid'; end if;
    new.payment_id := null; new.razorpay_order_id := null; new.payment_mode := null;
    new.paid_at := null; new.captured_at := null; new.payout_status := null;
    new.payout_release_at := null; new.released_at := null; new.refunded_amount_paise := 0;
    new.tip_paise := 0; new.tip_paid_out_paise := 0;
    return new;
  end if;
  if new.payment_status is distinct from old.payment_status
     or new.payment_id is distinct from old.payment_id
     or new.razorpay_order_id is distinct from old.razorpay_order_id
     or new.payment_mode is distinct from old.payment_mode
     or new.paid_at is distinct from old.paid_at
     or new.captured_at is distinct from old.captured_at
     or new.payout_status is distinct from old.payout_status
     or new.payout_release_at is distinct from old.payout_release_at
     or new.released_at is distinct from old.released_at
     or new.refunded_amount_paise is distinct from old.refunded_amount_paise
     or new.tip_paise is distinct from old.tip_paise
     or new.tip_paid_out_paise is distinct from old.tip_paid_out_paise
     or new.gross_amount_paise is distinct from old.gross_amount_paise
     or new.sitter_payout_paise is distinct from old.sitter_payout_paise
     or new.cancellation_policy is distinct from old.cancellation_policy then
    raise exception 'Payment fields can only be changed by Fursday''s server';
  end if;
  return new;
end $$;

-- 3) A paused weekly plan's visits can't be accepted or started ------------------
-- The parent pauses from Bookings (booking_series.status = 'paused'); the visits stay
-- booked. The server (service role) and admins are not blocked.
create or replace function public.guard_paused_series() returns trigger language plpgsql security invoker set search_path = public as $$
declare caller text := coalesce(current_setting('request.jwt.claims', true)::json->>'role', '');
begin
  if new.series_id is null or new.status is not distinct from old.status or new.status not in ('confirmed', 'active') then
    return new;
  end if;
  if caller = 'service_role' or current_user not in ('authenticated', 'anon') or public.is_admin_user() then
    return new;
  end if;
  if exists (select 1 from public.booking_series s where s.id = new.series_id and s.status = 'paused') then
    raise exception 'The parent paused this weekly plan';
  end if;
  return new;
end $$;
drop trigger if exists guard_paused_series on public.bookings;
create trigger guard_paused_series before update of status on public.bookings for each row execute function public.guard_paused_series();

-- 4) Notifications: only for yourself or someone you deal with -------------------
-- 007 let anyone insert any notification for anyone ("with check (true)"). Now an
-- authenticated user may notify: themselves; the other party of a booking they share;
-- the other side of a nearby request (owner ↔ invited or replying sitter); the other
-- person in a pre-booking conversation. Admins may notify anyone. The service role
-- (api/payments, api/notify) bypasses RLS. A notification tied to a booking must be
-- a booking the sender is part of.
create or replace function public.can_notify(target uuid) returns boolean language sql stable security definer set search_path = public as $$
  select target = auth.uid()
    or exists (select 1 from bookings b join sitter_profiles sp on sp.id = b.sitter_id
               where (b.pet_parent_id = auth.uid() and sp.user_id = target)
                  or (sp.user_id = auth.uid() and b.pet_parent_id = target))
    or exists (select 1 from conversations c join sitter_profiles sp on sp.id = c.sitter_id
               where (c.pet_parent_id = auth.uid() and sp.user_id = target)
                  or (sp.user_id = auth.uid() and c.pet_parent_id = target))
    or exists (select 1 from broadcast_requests q
               join (select request_id, sitter_id from broadcast_recipients
                     union select request_id, sitter_id from broadcast_responses) r on r.request_id = q.id
               join sitter_profiles sp on sp.id = r.sitter_id
               where (q.pet_parent_id = auth.uid() and sp.user_id = target)
                  or (sp.user_id = auth.uid() and q.pet_parent_id = target));
$$;
revoke execute on function public.can_notify(uuid) from public, anon;
grant execute on function public.can_notify(uuid) to authenticated;

do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'notifications' and cmd = 'INSERT' loop
    execute format('drop policy %I on public.notifications', p.policyname);
  end loop;
end $$;
create policy "Notify yourself or the people you deal with" on public.notifications for insert to authenticated with check (
  public.is_admin_user()
  or (public.can_notify(user_id) and (booking_id is null or public.is_booking_party(booking_id))));

notify pgrst, 'reload schema';
