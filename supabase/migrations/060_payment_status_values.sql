-- The live bookings table still carries an old CHECK rule on payment_status (and possibly payout_status)
-- from before the held-payment flow, so saving 'authorized' fails with "violates check constraint
-- bookings_payment_status_check". Replace those rules with ones that list every value the app uses.
-- NOT VALID keeps any old rows as they are; only new and changed rows are checked.

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.bookings'::regclass and contype = 'c'
      and (pg_get_constraintdef(oid) ilike '%payment_status%' or pg_get_constraintdef(oid) ilike '%payout_status%')
  loop
    execute format('alter table public.bookings drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.bookings add constraint bookings_payment_status_check
  check (payment_status is null or payment_status in
    ('unpaid','pending','authorized','held','paid','partially_refunded','refunded','voided','failed','processing','cancelled','completed','captured')) not valid;

alter table public.bookings add constraint bookings_payout_status_check
  check (payout_status is null or payout_status in
    ('pending','not_due','on_hold','ready','paid','disputed','held','processing','cancelled','failed')) not valid;

select conname, pg_get_constraintdef(oid) as rule
from pg_constraint
where conrelid = 'public.bookings'::regclass and contype = 'c'
  and (conname like '%payment_status%' or conname like '%payout_status%');
