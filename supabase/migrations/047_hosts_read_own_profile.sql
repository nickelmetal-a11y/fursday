-- Bug (owner, 2026-12-04): finishing host signup failed with "new row violates
-- row-level security policy for table sitter_profiles". The only SELECT rule
-- was "anyone can read ACTIVE hosts", so a host could not read their own
-- draft/pending/needs_changes/suspended profile. The final signup step saves
-- the profile as pending and reads it back (upsert ... select), and that read
-- was refused. Admins had no read rule either.
-- Only adds read access: a host sees their own row, an admin sees every row.

drop policy if exists "Hosts read own profile" on public.sitter_profiles;
create policy "Hosts read own profile" on public.sitter_profiles
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "Admins read host profiles" on public.sitter_profiles;
create policy "Admins read host profiles" on public.sitter_profiles
  for select to authenticated using (public.is_admin_user());

notify pgrst, 'reload schema';
