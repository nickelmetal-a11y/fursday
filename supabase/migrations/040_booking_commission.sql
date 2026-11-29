-- 040: the commission rate is fixed on each booking when it is made, so turning
-- a host's Founding status on or off later doesn't change past payouts.
-- Safe to run more than once. Run after 039.

alter table public.bookings add column if not exists commission_pct numeric(5,2);

-- The database decides the rate, never the app: 0% for a Founding host, else 15%.
-- Set on every new booking, and again when an admin moves a booking to another host.
create or replace function public.set_booking_commission() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.sitter_id is not distinct from old.sitter_id then
    return new;
  end if;
  new.commission_pct := coalesce(
    (select case when sp.is_founding_sitter then 0 else 15 end from public.sitter_profiles sp where sp.id = new.sitter_id),
    15);
  return new;
end $$;
drop trigger if exists set_booking_commission on public.bookings;
create trigger set_booking_commission before insert or update of sitter_id on public.bookings
  for each row execute function public.set_booking_commission();

-- Existing bookings: the best record we have is the host's status today.
update public.bookings b
   set commission_pct = case when sp.is_founding_sitter then 0 else 15 end
  from public.sitter_profiles sp
 where sp.id = b.sitter_id and b.commission_pct is null;
update public.bookings set commission_pct = 15 where commission_pct is null;

-- Money guard (replaces 039's): same rules, plus commission_pct.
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
     or new.cancellation_policy is distinct from old.cancellation_policy
     or new.commission_pct is distinct from old.commission_pct then
    raise exception 'Payment fields can only be changed by Fursday''s server';
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';
