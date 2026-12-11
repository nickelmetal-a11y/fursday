-- The host confirms that a payout Fursday marked paid really reached their UPI.
-- payout_confirmed_at: the host pressed "Received".
-- payout_not_received_at: the host pressed "Not received" (an admin is alerted until it is sorted out).
-- Both are written only by the server (api/payments/confirm-payout), never from the browser.
alter table public.bookings
  add column if not exists payout_confirmed_at timestamptz,
  add column if not exists payout_not_received_at timestamptz;

notify pgrst, 'reload schema';

-- Check: should list two columns.
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'bookings'
  and column_name in ('payout_confirmed_at', 'payout_not_received_at');
