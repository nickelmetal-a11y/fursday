-- Bug (owner, 2026-12-04): the parent and the host could not see each other's
-- booking chat history. The old "view their booking messages" read rule was
-- written in the dashboard (not in a migration) and compares bookings.sitter_id,
-- a host PROFILE id, in a way that never matches the host's login id.
-- This replaces it with one rule that covers both people on the booking, plus
-- admins. Read access only: sending is unchanged.

drop policy if exists "Users can view their booking messages" on public.messages;
create policy "Users can view their booking messages" on public.messages
  for select to authenticated
  using (
    booking_id in (
      select b.id from public.bookings b
      where b.pet_parent_id = auth.uid()
         or b.sitter_id in (select sp.id from public.sitter_profiles sp where sp.user_id = auth.uid())
    )
    or public.is_admin_user()
  );

notify pgrst, 'reload schema';
