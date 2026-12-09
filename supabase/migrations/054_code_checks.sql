-- Start and finish code checks, shown to admins on each booking.
-- start_verified_at (already there) is set when the host types the parent's code to start.
-- end_verified_at is set when the host types the same code again to finish.
-- end_code_skipped_at is set when the host finishes without the code because the parent was not there.
alter table public.bookings add column if not exists end_verified_at timestamptz;
alter table public.bookings add column if not exists end_code_skipped_at timestamptz;
