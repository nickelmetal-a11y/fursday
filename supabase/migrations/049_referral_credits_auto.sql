-- Referrals that really give money off. Before this, both people got a "pending"
-- credit that an admin had to apply by hand, and nothing ever reached checkout.
-- Now each credit is a single-use personal promo code that checkout applies
-- through the existing promo engine (preview_promo / apply_promo_to_booking):
--   * the new person gets Rs.referral_signup_rs off the moment they enter a friend's code
--   * the friend gets Rs.referral_reward_rs after the new person's first completed booking
-- Run AFTER 035. Safe to re-run.

alter table public.promo_codes add column if not exists owner_user_id uuid references public.users(id) on delete cascade;
create index if not exists idx_promo_codes_owner on public.promo_codes(owner_user_id) where owner_user_id is not null;

update public.app_settings set value = '100' where key = 'referral_signup_rs' and value = '50';

-- Personal codes work only for their owner; anyone else sees "invalid".
create or replace function public.preview_promo(p_code text, p_amount_rupees numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p promo_codes%rowtype;
  d numeric;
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

  return jsonb_build_object('promo_id', p.id, 'code', p.code, 'discount', d);
end;
$$;

-- Single-use, 90-day personal code. Only other security-definer functions call this.
create or replace function public.issue_credit_code(p_user uuid, p_rupees numeric, p_note text)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  loop
    c := 'FRD' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from promo_codes where code = c);
  end loop;
  insert into promo_codes(code, discount_percent, discount_amount, max_uses, valid_from, valid_until, status, description, owner_user_id)
    values (c, 0, p_rupees, 1, now(), now() + interval '90 days', 'active', p_note, p_user);
  return c;
end $$;
revoke all on function public.issue_credit_code(uuid, numeric, text) from public;

-- Entering a friend's code now gives the new person their discount straight away.
-- Only people with no bookings yet count as new.
create or replace function public.apply_referral_code(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; reward numeric; signup numeric; code text;
begin
  if auth.uid() is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  select * into r from referrals where upper(referral_code) = upper(trim(p_code)) and referred_user_id is null for update;
  if not found then return jsonb_build_object('error', 'invalid'); end if;
  if r.referrer_id = auth.uid() then return jsonb_build_object('error', 'own_code'); end if;
  if exists (select 1 from referrals where referred_user_id = auth.uid()) then return jsonb_build_object('error', 'already_referred'); end if;
  if exists (select 1 from bookings where pet_parent_id = auth.uid()) then return jsonb_build_object('error', 'not_new'); end if;
  select coalesce(nullif(value, '')::numeric, 100) into reward from app_settings where key = 'referral_reward_rs';
  select coalesce(nullif(value, '')::numeric, 100) into signup from app_settings where key = 'referral_signup_rs';
  -- A code can refer many people: record each use as its own row.
  insert into referrals(referrer_id, referred_user_id, referral_code, status, used_at)
    values (r.referrer_id, auth.uid(), r.referral_code || '-' || substr(auth.uid()::text, 1, 6), 'used', now());
  code := issue_credit_code(auth.uid(), coalesce(signup, 100), 'Welcome credit from a friend''s referral');
  insert into referral_bonuses(user_id, amount, type, status, applied_at)
    values (auth.uid(), coalesce(signup, 100), 'signup_bonus', 'applied', now());
  return jsonb_build_object('ok', true, 'reward', coalesce(reward, 100), 'signup', coalesce(signup, 100), 'code', code);
end $$;
revoke all on function public.apply_referral_code(text) from public;
grant execute on function public.apply_referral_code(text) to authenticated;

-- The friend is rewarded once, after the new person's first completed paid-service booking.
create or replace function public.reward_referrer_on_first_booking()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record; reward numeric;
begin
  select * into r from referrals where referred_user_id = new.pet_parent_id and status = 'used' limit 1;
  if not found then return new; end if;
  select coalesce(nullif(value, '')::numeric, 100) into reward from app_settings where key = 'referral_reward_rs';
  perform issue_credit_code(r.referrer_id, coalesce(reward, 100), 'Referral reward: your friend completed a booking');
  insert into referral_bonuses(user_id, amount, type, source_booking_id, status, applied_at)
    values (r.referrer_id, coalesce(reward, 100), 'referral_reward', new.id, 'applied', now());
  update referrals set status = 'rewarded' where id = r.id;
  return new;
end $$;

drop trigger if exists trg_reward_referrer on public.bookings;
create trigger trg_reward_referrer after update of status on public.bookings
  for each row when (new.status = 'completed' and old.status is distinct from 'completed' and new.service_type is distinct from 'meet_greet')
  execute function public.reward_referrer_on_first_booking();

-- Referrals made before this migration keep their old pending credits (admin applies them by hand).
update public.referrals set status = 'rewarded' where status = 'used';

notify pgrst, 'reload schema';
