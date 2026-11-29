-- Run the money job every hour (Vercel's free plan only allows once a day).
-- Hourly runs give next-day reminders for late bookings, a reminder 2-3 hours
-- before each booking, faster payout releases and faster no-reply refunds.
--
-- NOT a migration: it holds a secret. Before running it in the Supabase SQL
-- Editor, replace PASTE_CRON_SECRET_HERE with the CRON_SECRET value from
-- Vercel → fursday → Settings → Environment Variables. Safe to run again: it
-- replaces the schedule. To stop it: select cron.unschedule('fursday-money-job');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('fursday-money-job') where exists (select 1 from cron.job where jobname = 'fursday-money-job');
select cron.schedule('fursday-money-job', '7 * * * *', $job$
  select net.http_get(
    url := 'https://fursday.vercel.app/api/payments/sweep',
    headers := jsonb_build_object('Authorization', 'Bearer PASTE_CRON_SECRET_HERE'),
    timeout_milliseconds := 55000
  );
$job$);
