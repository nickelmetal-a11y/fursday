-- Launch promo, sized to break even even if nobody books twice.
-- WELCOME100 (code name kept) = Rs.40 off a first booking of Rs.300 or more,
-- capped at 100 uses, ends 60 days from today, shown on the home banner.
-- A Rs.400 walk earns Fursday about Rs.51 (15% commission less the Razorpay fee), so Rs.40 off still leaves about Rs.11.
-- Run once in Supabase -> SQL Editor. Safe to run again (it resets the same values).

update promo_codes set featured_home = false where code <> 'WELCOME100';

update promo_codes set
  discount_percent = 0,
  discount_amount = 40,
  max_discount_amount = 40,
  min_booking_amount = 300,
  max_uses = 100,
  valid_from = now(),
  valid_until = now() + interval '60 days',
  status = 'active',
  featured_home = true,
  description = 'Launch offer: Rs.40 off your first booking (min Rs.300), first 100 uses'
where code = 'WELCOME100';

-- Referral credits: Rs.25 each. A referred pair costs Rs.50 against about Rs.51 earned on their first booking.
insert into app_settings (key, value) values ('referral_reward_rs', '25'), ('referral_signup_rs', '25')
on conflict (key) do update set value = excluded.value;

select code, discount_amount, min_booking_amount, max_uses, times_used, valid_until, featured_home
from promo_codes order by code;
