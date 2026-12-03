-- Runs the hourly money job (reminders, card holds, payouts, abandoned
-- checkouts) from Supabase itself. GitHub's schedule only fired about once a
-- day (30 Nov 20:08, 1 Dec 09:51, 2 Dec 07:50 UTC), so it stays as a backup.
-- Run once by hand in Supabase → SQL Editor. Safe to run again.
--
-- BEFORE RUNNING: replace PASTE_CRON_SECRET_HERE below with the CRON_SECRET
-- value from Vercel (the same one in GitHub). Do not save the file with it.
-- The value is stored encrypted in Supabase Vault, not in the job text.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare existing uuid;
begin
  select id into existing from vault.secrets where name = 'fursday_cron_secret';
  if existing is null then
    perform vault.create_secret('PASTE_CRON_SECRET_HERE', 'fursday_cron_secret', 'Bearer token for /api/payments/sweep');
  else
    perform vault.update_secret(existing, 'PASTE_CRON_SECRET_HERE');
  end if;
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'fursday-money-job';

select cron.schedule('fursday-money-job', '37 * * * *', $job$
  select net.http_get(
    url := 'https://app.fursday.in/api/payments/sweep',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'fursday_cron_secret')),
    timeout_milliseconds := 60000
  );
$job$);

-- Check: the job is listed, and after minute 37 of the next hour a new row
-- appears in job_runs (Admin → Overview shows "last run").
select jobname, schedule, active from cron.job where jobname = 'fursday-money-job';
