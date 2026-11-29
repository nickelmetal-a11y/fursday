-- 041: a record of every run of the money job (/api/payments/sweep), so the
-- admin can see when it last ran and what went wrong.
-- Safe to run more than once. Run after 040.

create table if not exists public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  trigger text,                 -- 'cron' (Vercel / pg_cron) or 'admin' (Run release check)
  ok boolean not null,
  summary jsonb,
  errors text[],
  created_at timestamptz not null default now()
);
create index if not exists job_runs_job_created on public.job_runs (job, created_at desc);

-- Only admins read it; only the server (service role, which skips RLS) writes it.
alter table public.job_runs enable row level security;
drop policy if exists "Admins read job runs" on public.job_runs;
create policy "Admins read job runs" on public.job_runs for select using (public.is_admin_user());

notify pgrst, 'reload schema';
