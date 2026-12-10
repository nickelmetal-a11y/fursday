-- A paid and accepted booking is cancelled only after an admin confirms the request.
-- The parent or the host asks (request-cancel); the admin confirms or declines (decide-cancel).
-- The server writes these columns; both people and admins can read them with the booking.
alter table public.bookings add column if not exists cancel_requested_at timestamptz;
alter table public.bookings add column if not exists cancel_requested_by text check (cancel_requested_by in ('parent', 'host'));
alter table public.bookings add column if not exists cancel_request_reason text;

-- Check: three rows.
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'bookings' and column_name like 'cancel_request%'
 order by column_name;
