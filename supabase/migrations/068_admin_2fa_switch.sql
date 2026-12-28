-- Admin two-step sign-in becomes a switch (owner asked to bypass the authenticator for now, 2026-12-28).
-- app_settings.admin_require_2fa: 'off' = the emailed code alone opens admin; anything else, or no row, = the
-- authenticator code is also required (the safe default). The database, the server (api/payments/_lib.js) and the
-- admin site (src/AdminApp.js) all read this one setting.
-- Turn it back on:  update public.app_settings set value = 'on' where key = 'admin_require_2fa';
-- Run AFTER 067. Nothing is deleted: the authenticator stays enrolled on every admin account.

insert into public.app_settings (key, value) values ('admin_require_2fa', 'off')
on conflict (key) do update set value = excluded.value;

create or replace function public.is_admin_user()
returns boolean language sql security definer stable set search_path = public as $$
  select coalesce((select is_admin from public.users where id = auth.uid()), false)
     and (
       coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
       or coalesce((select value from public.app_settings where key = 'admin_require_2fa'), 'on') = 'off'
     );
$$;

notify pgrst, 'reload schema';

select
  (select value from public.app_settings where key = 'admin_require_2fa') as setting,
  (select pg_get_functiondef('public.is_admin_user()'::regprocedure) like '%admin_require_2fa%') as function_updated;
