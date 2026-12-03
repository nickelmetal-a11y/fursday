-- One-off cleanup (2026-12-03), before real-world testing: delete EVERY
-- booking and everything linked to it (payment history, chat messages,
-- reviews, walk photos, stay updates, disputes, promo uses, weekly plans...).
-- Accounts, hosts, pets, addresses, promos and settings stay.
-- Needs migration 042 (it uses its delete helper). Not a migration: run by hand.
--
-- Refuses to run if any booking has a live (real money) payment.
--
-- STEP 1: run as it is. NOTHING is deleted; it shows how many rows each
--         table would lose.
-- STEP 2: change 'count' to 'delete' on the line marked >>> and run again.
--         All or nothing: if any step fails, nothing changes.

create or replace function pg_temp.clear_bookings(mode text) returns table(item text, rows_affected bigint) language plpgsql as $$
declare rep jsonb := '{}';
begin
  if exists (select 1 from public.bookings where payment_mode = 'live' and payment_status in ('held', 'paid', 'partially_refunded', 'refunded')) then
    raise exception 'Some bookings have real payments. Their records must be kept, so nothing was deleted.';
  end if;
  begin
    rep := public._purge_rows('public.bookings', 'true', 0);
    if to_regclass('public.booking_series') is not null then
      rep := public._add_counts(rep, public._purge_rows('public.booking_series', 'true', 0));
    end if;
    if mode <> 'delete' then raise exception 'fursday_dry_run'; end if;
  exception when others then
    if sqlerrm <> 'fursday_dry_run' then raise; end if;
  end;
  return query
    select (case when mode = 'delete' then 'deleted: ' else 'would delete: ' end) || key, value::bigint
    from jsonb_each_text(rep) order by value::bigint desc;
end $$;

-- >>> change 'count' to 'delete' for STEP 2
select * from pg_temp.clear_bookings('count');
