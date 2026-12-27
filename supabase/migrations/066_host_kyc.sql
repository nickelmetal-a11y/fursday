-- Host KYC: a host sends a photo of a government ID and a selfie, a Fursday admin compares them,
-- then approves or asks for another try. The two photos live in a private bucket that only the host
-- (upload) and admins (view, delete) can touch, and they are deleted as soon as the decision is made.
-- "KYC verified" on a profile is sitter_profiles.aadhaar_verified (the column keeps its old name).

create table if not exists public.host_kyc (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references public.users(id) on delete cascade,
  id_type text not null check (id_type in ('pan', 'driving_licence', 'voter_id', 'aadhaar')),
  id_last4 text,
  doc_path text,
  selfie_path text,
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  reason text,
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.users(id),
  files_removed_at timestamptz
);

create unique index if not exists host_kyc_one_open on public.host_kyc (host_user_id) where status = 'submitted';
create index if not exists host_kyc_host on public.host_kyc (host_user_id, submitted_at desc);

alter table public.host_kyc enable row level security;
grant select, insert, update on public.host_kyc to authenticated;

drop policy if exists host_kyc_read on public.host_kyc;
create policy host_kyc_read on public.host_kyc for select to authenticated
  using (host_user_id = auth.uid() or public.is_admin_user());

drop policy if exists host_kyc_insert_own on public.host_kyc;
create policy host_kyc_insert_own on public.host_kyc for insert to authenticated
  with check (host_user_id = auth.uid() and status = 'submitted' and decided_at is null and decided_by is null and reason is null);

drop policy if exists host_kyc_admin_update on public.host_kyc;
create policy host_kyc_admin_update on public.host_kyc for update to authenticated
  using (public.is_admin_user()) with check (public.is_admin_user());

-- Private bucket for the two photos.
insert into storage.buckets (id, name, public) values ('kyc', 'kyc', false) on conflict (id) do nothing;

drop policy if exists kyc_host_upload on storage.objects;
create policy kyc_host_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'kyc' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists kyc_admin_read on storage.objects;
create policy kyc_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'kyc' and public.is_admin_user());

drop policy if exists kyc_admin_delete on storage.objects;
create policy kyc_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'kyc' and public.is_admin_user());

-- The decision. Approving marks the host KYC verified (the badge parents see); rejecting keeps the
-- reason for the host. Only an admin can call it.
create or replace function public.admin_decide_kyc(p_id uuid, p_approve boolean, p_reason text default null)
returns public.host_kyc language plpgsql security definer set search_path = public as $$
declare r public.host_kyc;
begin
  if not public.is_admin_user() then raise exception 'Only admins can decide KYC' using errcode = '42501'; end if;
  if not p_approve and length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'Give the host a reason of at least 10 characters' using errcode = '22023';
  end if;
  update public.host_kyc
     set status = case when p_approve then 'approved' else 'rejected' end,
         reason = case when p_approve then null else trim(p_reason) end,
         decided_at = now(), decided_by = auth.uid()
   where id = p_id and status = 'submitted'
   returning * into r;
  if r.id is null then raise exception 'This KYC submission is not waiting for a decision' using errcode = '22023'; end if;
  if p_approve then
    update public.sitter_profiles set aadhaar_verified = true, aadhaar_verified_at = now() where user_id = r.host_user_id;
  end if;
  return r;
end $$;
grant execute on function public.admin_decide_kyc(uuid, boolean, text) to authenticated;

-- Until now the badge meant "ID number typed and looked at". It becomes KYC verified only after the
-- photo check above, so every host starts again from not verified.
update public.sitter_profiles set aadhaar_verified = false, aadhaar_verified_at = null where aadhaar_verified;

notify pgrst, 'reload schema';

select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'host_kyc') as table_ok,
  (select count(*) from storage.buckets where id = 'kyc' and public = false) as private_bucket,
  (select count(*) from pg_proc where proname = 'admin_decide_kyc') as rpc_ok,
  (select count(*) from pg_policies where (schemaname = 'public' and tablename = 'host_kyc') or (schemaname = 'storage' and policyname like 'kyc_%')) as policies,
  (select count(*) from public.sitter_profiles where aadhaar_verified) as hosts_still_verified;
