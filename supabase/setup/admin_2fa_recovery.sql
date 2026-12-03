-- Break-glass: an admin lost their authenticator app (new phone, app deleted).
-- Run in Supabase → SQL Editor. Only someone who can sign in to the Supabase
-- dashboard can do this, which is what keeps it safe.
--
-- Replace PASTE_EMAIL_HERE with the admin's email. This removes their
-- authenticator; the next admin-site sign-in (emailed code) asks them to set
-- up a new one. Nothing else about the account changes.

delete from auth.mfa_factors
 where user_id = (select id from auth.users where lower(email) = lower('PASTE_EMAIL_HERE'));

-- Check: should list no factors for that email now.
select u.email, f.factor_type, f.status, f.created_at
  from auth.users u left join auth.mfa_factors f on f.user_id = u.id
 where lower(u.email) = lower('PASTE_EMAIL_HERE');
