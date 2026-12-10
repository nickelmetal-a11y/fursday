-- 059: moving a booking, no-shows, and a stay-capacity guard.
--  1. bookings gets the columns for a reschedule request, a recorded no-show and the reschedule count.
--  2. A trigger keeps those columns server-only, and stops a signed-in person from moving the date of
--     a booking whose money Fursday holds (the app does that through /api/payments instead).
--  3. The booking guard from 058 now also refuses a stay (boarding, house sit) when the host has no
--     room left on one of the nights. It takes a per-host lock so two parents cannot both get the last spot.
-- Admins and server jobs (no signed-in user) are not stopped. The capacity check fails open on
-- unexpected errors, like the rest of the guard.

--  4. Instant book is on by default for hosts (new hosts get it from signup; existing hosts are switched on
--     once here). It lets parents who already completed a booking with that host book without waiting for
--     an accept. A host can turn it off in Edit profile; first-time parents are still accepted by hand.
alter table public.sitter_profiles alter column instant_book set default true;
update public.sitter_profiles set instant_book = true where instant_book is false;

alter table public.bookings
  add column if not exists reschedule_requested_at timestamptz,
  add column if not exists reschedule_requested_by text check (reschedule_requested_by in ('parent', 'host')),
  add column if not exists reschedule_new_date date,
  add column if not exists reschedule_new_time text,
  add column if not exists reschedule_new_end_date date,
  add column if not exists reschedule_reason text,
  add column if not exists reschedule_count integer not null default 0,
  add column if not exists rescheduled_at timestamptz,
  add column if not exists no_show_reported_at timestamptz,
  add column if not exists no_show_by text check (no_show_by in ('host', 'parent')),
  add column if not exists no_show_outcome text;

create or replace function public.guard_booking_schedule()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin_user() then return new; end if;
  if new.reschedule_requested_at is distinct from old.reschedule_requested_at
     or new.reschedule_requested_by is distinct from old.reschedule_requested_by
     or new.reschedule_new_date is distinct from old.reschedule_new_date
     or new.reschedule_new_time is distinct from old.reschedule_new_time
     or new.reschedule_new_end_date is distinct from old.reschedule_new_end_date
     or new.reschedule_reason is distinct from old.reschedule_reason
     or new.reschedule_count is distinct from old.reschedule_count
     or new.rescheduled_at is distinct from old.rescheduled_at
     or new.no_show_reported_at is distinct from old.no_show_reported_at
     or new.no_show_by is distinct from old.no_show_by
     or new.no_show_outcome is distinct from old.no_show_outcome then
    raise exception 'server_only_field' using errcode = 'P0001';
  end if;
  if (new.booking_date is distinct from old.booking_date
      or new.time_slot is distinct from old.time_slot
      or new.end_date is distinct from old.end_date)
     and old.payment_status in ('authorized', 'held', 'paid')
     and old.status in ('pending', 'confirmed', 'active') then
    raise exception 'schedule_locked' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists bookings_guard_schedule on public.bookings;
create trigger bookings_guard_schedule
  before update on public.bookings
  for each row execute function public.guard_booking_schedule();

create or replace function public.guard_host_available()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  host_json jsonb;
  row_json jsonb := to_jsonb(new);
  first_day date;
  last_day date;
  cap_text text;
  cap integer;
  my_dogs integer;
  night date;
begin
  if auth.uid() is null or public.is_admin_user() then return new; end if;
  begin
    select to_jsonb(s) into host_json from public.sitter_profiles s where s.id = new.sitter_id;
    if coalesce((host_json->>'is_paused')::boolean, false) then
      raise exception 'host_paused' using errcode = 'P0001';
    end if;

    if row_json->>'booking_date' is null then return new; end if;
    first_day := (row_json->>'booking_date')::date;
    last_day := first_day;
    if new.service_type in ('boarding', 'housesit') and row_json->>'end_date' is not null then
      last_day := greatest(first_day, (row_json->>'end_date')::date - 1);
    end if;

    if to_regclass('public.sitter_availability') is not null and exists (
      select 1 from public.sitter_availability a
       where a.sitter_id = new.sitter_id
         and a.is_available is false
         and a.date between first_day and last_day
    ) then
      raise exception 'host_busy' using errcode = 'P0001';
    end if;

    if new.service_type in ('boarding', 'housesit') then
      cap_text := coalesce(host_json->'home_details'->>'max_dogs', host_json->>'max_dogs');
      if cap_text ~ '^[0-9]+$' and cap_text::integer > 0 then
        cap := cap_text::integer;
        perform pg_advisory_xact_lock(hashtext('host_nights:' || new.sitter_id::text));
        my_dogs := greatest(1, case when jsonb_typeof(row_json->'pet_ids') = 'array' then jsonb_array_length(row_json->'pet_ids') else 1 end);
        for night in select generate_series(first_day, last_day, interval '1 day')::date loop
          if coalesce((
            select sum(greatest(1, coalesce(array_length(b.pet_ids, 1), 1)))
              from public.bookings b
             where b.sitter_id = new.sitter_id
               and b.service_type in ('boarding', 'housesit')
               and b.status in ('pending', 'confirmed', 'active')
               and night >= b.booking_date
               and night <= greatest(b.booking_date, coalesce(b.end_date, b.booking_date + 1) - 1)
          ), 0) + my_dogs > cap then
            raise exception 'host_full' using errcode = 'P0001';
          end if;
        end loop;
      end if;
    end if;
  exception
    when sqlstate 'P0001' then raise;
    when others then return new;
  end;
  return new;
end $$;

notify pgrst, 'reload schema';

-- Check: should list two triggers and eleven new columns.
select (select count(*) from pg_trigger where tgname in ('bookings_guard_host_available', 'bookings_guard_schedule') and not tgisinternal) as triggers,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'bookings'
          and column_name in ('reschedule_requested_at', 'reschedule_requested_by', 'reschedule_new_date', 'reschedule_new_time', 'reschedule_new_end_date', 'reschedule_reason', 'reschedule_count', 'rescheduled_at', 'no_show_reported_at', 'no_show_by', 'no_show_outcome')) as new_columns;
