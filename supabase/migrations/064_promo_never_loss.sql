-- A promo can never make Fursday lose money.
-- The most a code may take off one booking is what Fursday earns on it (the service fee under markup
-- pricing, the commission otherwise) minus the payment gateway's cost on the full price. The cost
-- percentage is app_settings 'gateway_fee_pct' (a missing row means 2.5, about 2% plus GST on the fee).
-- A code worth more is cut down to that amount. If nothing is left (for example a Founding host's
-- 0% booking) the code is refused with 'no_margin'. Run after 063.

drop function if exists public.preview_promo(text, numeric);

create or replace function public.preview_promo(p_code text, p_amount_rupees numeric, p_cap_rupees numeric default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p promo_codes%rowtype;
  d numeric;
  asked numeric;
begin
  select * into p from promo_codes where code = upper(trim(p_code));
  if not found or p.status <> 'active' or now() < p.valid_from or now() > p.valid_until then
    return jsonb_build_object('error', 'invalid');
  end if;
  if p.owner_user_id is not null and p.owner_user_id is distinct from auth.uid() then
    return jsonb_build_object('error', 'invalid');
  end if;
  if p.max_uses is not null and coalesce(p.times_used, 0) >= p.max_uses then
    return jsonb_build_object('error', 'exhausted');
  end if;
  if auth.uid() is not null and exists (
    select 1 from promo_usage where promo_code_id = p.id and user_id = auth.uid()
  ) then
    return jsonb_build_object('error', 'already_used');
  end if;
  if coalesce(p.min_booking_amount, 0) > p_amount_rupees then
    return jsonb_build_object('error', 'min_amount', 'min_amount', p.min_booking_amount);
  end if;

  d := greatest(coalesce(p.discount_amount, 0), p_amount_rupees * coalesce(p.discount_percent, 0) / 100.0);
  if p.max_discount_amount is not null then
    d := least(d, p.max_discount_amount);
  end if;
  d := round(least(d, p_amount_rupees));
  asked := d;

  if p_cap_rupees is not null then
    d := least(d, floor(greatest(p_cap_rupees, 0)));
    if d < 1 then
      return jsonb_build_object('error', 'no_margin');
    end if;
  end if;

  return jsonb_build_object('promo_id', p.id, 'code', p.code, 'discount', d, 'capped', d < asked);
end;
$$;

revoke all on function public.preview_promo(text, numeric, numeric) from public;
grant execute on function public.preview_promo(text, numeric, numeric) to authenticated;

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
  gw numeric;
  cap numeric;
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

  select case when value ~ '^[0-9]+(\.[0-9]+)?$' then value::numeric end into gw
    from app_settings where key = 'gateway_fee_pct';
  gw := coalesce(gw, 2.5);
  -- Fursday's earnings on this booking, in rupees, less the gateway's cost on the full price.
  cap := floor(greatest(0,
    ((fee + b.sitter_payout_paise * coalesce(b.commission_pct, 0) / 100.0)
      - (b.sitter_payout_paise + fee) * gw / 100.0) / 100.0));

  result := preview_promo(p_code, (b.sitter_payout_paise + fee) / 100.0, cap);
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

-- Check: should show one preview_promo (three arguments) and one apply_promo_to_booking.
select p.proname, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('preview_promo', 'apply_promo_to_booking')
 order by 1;
