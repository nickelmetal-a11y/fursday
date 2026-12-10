-- A new booking for a paused host, or on a day the host blocked, is refused by the database too.
-- Until now only the app stopped it, so an old app version or a direct call could still book.
-- Admins and server jobs (no signed-in user) are not stopped. The guard fails open: any
-- unexpected problem inside it lets the booking through rather than losing a customer.

create or replace function public.guard_host_available()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  paused boolean;
  first_day date;
  last_day date;
  row_json jsonb := to_jsonb(new);
begin
  if auth.uid() is null or public.is_admin_user() then return new; end if;
  begin
    select coalesce(is_paused, false) into paused from public.sitter_profiles where id = new.sitter_id;
    if paused then
      raise exception 'host_paused' using errcode = 'P0001';
    end if;

    if to_regclass('public.sitter_availability') is not null and row_json->>'booking_date' is not null then
      first_day := (row_json->>'booking_date')::date;
      last_day := first_day;
      if new.service_type in ('boarding', 'housesit') and row_json->>'end_date' is not null then
        last_day := greatest(first_day, (row_json->>'end_date')::date - 1);
      end if;
      if exists (
        select 1 from public.sitter_availability a
         where a.sitter_id = new.sitter_id
           and a.is_available is false
           and a.date between first_day and last_day
      ) then
        raise exception 'host_busy' using errcode = 'P0001';
      end if;
    end if;
  exception
    when sqlstate 'P0001' then raise;
    when others then return new;
  end;
  return new;
end $$;

drop trigger if exists bookings_guard_host_available on public.bookings;
create trigger bookings_guard_host_available
  before insert on public.bookings
  for each row execute function public.guard_host_available();

notify pgrst, 'reload schema';

-- Check: should list one trigger.
select tgname from pg_trigger where tgname = 'bookings_guard_host_available' and not tgisinternal;
