-- One phone number, one account.
-- normalize_phone() reduces "+91 98765 43210", "09876543210" and "9876543210" to the same
-- 10 digits, so the number cannot be reused by adding a prefix or spaces.
-- If this migration stops with "Duplicate phone numbers", two accounts share a number
-- (usually test accounts). Fix them first, e.g. clear the older one:
--   update public.users set phone = null where id = '<id of the account to clear>';
-- then run this file again.

create or replace function public.normalize_phone(p text) returns text
language sql immutable as $$
  select case when d ~ '^[6-9][0-9]{9}$' then d else null end
  from (
    select case
      when length(x) = 12 and x like '91%' then substr(x, 3)
      when length(x) = 11 and x like '0%' then substr(x, 2)
      else x end as d
    from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as x) a
  ) b
$$;

do $$
declare dup text;
begin
  select string_agg(n || ' (' || c || ' accounts)', ', ') into dup from (
    select public.normalize_phone(phone) as n, count(*) as c
    from public.users
    where public.normalize_phone(phone) is not null
    group by 1 having count(*) > 1
  ) d;
  if dup is not null then
    raise exception 'Duplicate phone numbers, fix these first: %', dup;
  end if;
end $$;

create unique index if not exists users_phone_unique
  on public.users (public.normalize_phone(phone))
  where public.normalize_phone(phone) is not null;

-- Lets the app tell a person "this number is already used" before they type a whole
-- profile or ask for an SMS code. Answers only yes or no, never whose number it is.
create or replace function public.phone_available(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.users u
    where public.normalize_phone(u.phone) is not null
      and public.normalize_phone(u.phone) = public.normalize_phone(p)
      and u.id is distinct from auth.uid()
  )
$$;
revoke all on function public.phone_available(text) from public, anon;
grant execute on function public.phone_available(text) to authenticated;
