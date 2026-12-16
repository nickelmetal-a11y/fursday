-- 062: markup pricing. The host keeps the price they set; the parent pays that price plus a Fursday
-- service fee on top (15%, less for a Founding host while the perk lasts).
-- Admin -> Settings -> Markup pricing switches it on (app_settings.markup_pricing = 'on'). Until then
-- nothing changes: bookings keep the old rule (commission taken from the host's price).
-- Safe to run more than once. Run after 061.

alter table public.bookings add column if not exists service_fee_pct numeric(5,2) not null default 0;

-- The database decides the rates, never the app. Switch OFF: commission_pct as before, no fee.
-- Switch ON: the host's commission is 0 and service_fee_pct carries the rate (0 / 5 / 15 as for Founding hosts).
-- When an admin moves a booking to another host the booking keeps the rule it was made under.
create or replace function public.set_booking_commission() returns trigger language plpgsql security definer set search_path = public as $$
declare
  pct numeric;
  markup boolean := coalesce((select lower(btrim(value)) = 'on' from public.app_settings where key = 'markup_pricing'), false);
begin
  if tg_op = 'UPDATE' and new.sitter_id is not distinct from old.sitter_id then
    return new;
  end if;
  select case when sp.is_founding_sitter and (sp.founding_until is null or sp.founding_until > now())
              then coalesce(sp.founding_pct, 0) else 15 end
    into pct from public.sitter_profiles sp where sp.id = new.sitter_id;
  pct := coalesce(pct, 15);
  if tg_op = 'UPDATE' then
    if coalesce(old.service_fee_pct, 0) > 0 then markup := true;
    elsif coalesce(old.commission_pct, 0) > 0 then markup := false;
    end if;
  end if;
  if markup then
    new.commission_pct := 0;
    new.service_fee_pct := pct;
  else
    new.commission_pct := pct;
    new.service_fee_pct := 0;
  end if;
  return new;
end $$;

-- Money guard (040's) plus service_fee_pct.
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
     or new.commission_pct is distinct from old.commission_pct
     or new.service_fee_pct is distinct from old.service_fee_pct then
    raise exception 'Payment fields can only be changed by Fursday''s server';
  end if;
  return new;
end $$;

-- A promo comes off what the parent pays, the service fee included. The host's own price is never touched.
-- (030's version took the discount off the host price alone, which would have dropped the fee.)
create or replace function public.apply_promo_to_booking(p_booking_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b bookings%rowtype;
  p promo_codes%rowtype;
  result jsonb;
  d numeric;
  fee integer;
begin
  select * into b from bookings
    where id = p_booking_id and pet_parent_id = auth.uid()
    for update;
  if not found then
    return jsonb_build_object('error', 'not_your_booking');
  end if;
  if b.payment_status = 'paid' then
    return jsonb_build_object('error', 'already_paid');
  end if;
  if exists (select 1 from promo_usage where booking_id = b.id) then
    return jsonb_build_object('error', 'already_applied');
  end if;

  select * into p from promo_codes where code = upper(trim(p_code)) for update;

  fee := (round(b.sitter_payout_paise * coalesce(b.service_fee_pct, 0) / 10000.0) * 100)::integer;
  result := preview_promo(p_code, (b.sitter_payout_paise + fee) / 100.0);
  if result ? 'error' then
    return result;
  end if;
  d := (result->>'discount')::numeric;

  update bookings
    set gross_amount_paise = greatest(0, b.sitter_payout_paise + fee - (d * 100)::integer)
    where id = b.id;
  insert into promo_usage (promo_code_id, booking_id, user_id, discount_amount)
    values (p.id, b.id, auth.uid(), d);
  update promo_codes
    set times_used = coalesce(times_used, 0) + 1, updated_at = now()
    where id = p.id;

  return result;
end;
$$;

revoke all on function public.apply_promo_to_booking(uuid, text) from public;
grant execute on function public.apply_promo_to_booking(uuid, text) to authenticated;

notify pgrst, 'reload schema';

-- Check: should list the new column and the three functions.
select 'service_fee_pct column' as item, count(*)::text as found
  from information_schema.columns where table_schema = 'public' and table_name = 'bookings' and column_name = 'service_fee_pct'
union all
select 'functions', count(*)::text from pg_proc
 where pronamespace = 'public'::regnamespace and proname in ('set_booking_commission', 'guard_booking_money', 'apply_promo_to_booking');
