# Fursday owner guide: run it without Claude

Plain steps for the changes you will actually make. No passwords or keys are written here; they live in the tools listed in section 1.

## 1. Where everything lives

| What | Where | Sign in with |
|---|---|---|
| Customer app (live) | https://app.fursday.in | any user |
| Admin site | https://fursday-admin.vercel.app | your admin email, email code, then authenticator app |
| Database, logins, files | https://supabase.com/dashboard (project `fursday`) | your Supabase account |
| Hosting, deploys, env vars | https://vercel.com (projects `fursday`, `fursday-admin`, `fursday-website`) | nikhilmathur@mac.com |
| Code | GitHub repo, and the folder `SynologyDrive\Home Project\fursday` | your GitHub account |
| Emails sent by the app | https://resend.com | your Resend account |
| Mailboxes (hello@, support@, admin@, grievance@) | https://mail.zoho.in | each mailbox's own password |
| Domain and DNS | GoDaddy (`fursday.in`; auto-renew is OFF, turn it on) | your GoDaddy account |
| Payments | Razorpay dashboard (in Leela Mathur's name) | her account |

## 2. Everyday work you can do with no code (Admin site)

- **Approve, ask for changes, reject, suspend, reinstate, delete a host:** Hosts and Pending tabs.
- **Block a parent, make or remove an admin, delete a test account:** People tab.
- **Cancel or reassign a booking, add a note:** Bookings tab.
- **Pay hosts, mark refunds sent, fix a payment record (with a reason):** Payouts and Ledger tabs.
- **Promo codes and the home banner:** Promotions tab.
- **Open or close a service area:** Zones tab.
- **Support phone and WhatsApp number, send yourself a test email:** Settings tab.
- **Announcement to hosts or parents:** Messages tab.
- **Read feedback:** Insights, then Feedback.

## 3. Change some wording or a label (needs code)

Almost every word the user sees is in `src/i18n.js`, once for English and once for Hindi (same key name in both).

1. Search the file for the old words, for example `Home Boarding`.
2. Change the English line, then the Hindi line with the same key.
3. Test and ship (section 5).

Prices, commission and rules live in code, so ask a developer (or Claude) for those: commission 15% is in `src/adminInsights.js` and migration 040; cancellation refunds are in `CancellationPolicyModal.js` and `api/payments`.

## 4. Change the database (migrations)

Any change to tables or access rules is a numbered SQL file in `supabase/migrations/` (next number: 048).

1. Open Supabase, SQL Editor, New query.
2. Paste the file's contents and press Run. "Success. No rows returned" is normal.
3. Run migrations in number order, and never run one twice unless it says it is safe to repeat.
4. Always deploy the code first when a file says so at the top.

Never share or paste the Supabase **service role** key anywhere. The app does not need it on your computer.

## 5. Ship a code change to the live app

One-time setup on a computer: install Node.js, Git and the Vercel CLI (`npm i -g vercel`), run `vercel login`, and open the project folder.

```powershell
npm install
CI=true npx react-scripts test --watchAll=false
npm run build
git add -A
git commit -m "describe the change"
git push origin master
vercel --prod --yes
npm run deploy:admin
```

- Run the tests first; a red test means something broke. The build line must say "Compiled successfully".
- `vercel --prod` updates the customer app. `npm run deploy:admin` updates the admin site. Only run the one you changed.
- To see changes on your own computer first, run `npm start` and open http://localhost:3000.

## 6. Undo a bad release in one minute

Vercel dashboard, project `fursday`, Deployments, pick the last good one, then the three-dot menu, Promote to Production. Do the same on `fursday-admin`. The database is not rolled back by this.

## 7. When something breaks

| Symptom | First check |
|---|---|
| "Could not save ... row-level security" | Supabase, SQL Editor: `select policyname, cmd, qual, with_check from pg_policies where tablename = 'THE_TABLE';` A rule is missing for that action. |
| A screen is empty for one kind of user | Same check: the user can't read the rows. |
| Error text in brackets on a screen | That is the database's own message; search the repo for the key words. |
| Sign-in code not arriving | Spam folder; Supabase, Authentication, Logs; Resend dashboard, Logs. |
| Hourly job warning on Admin Overview | Run `select * from cron.job_run_details order by start_time desc limit 5;` in Supabase. A 401 means the secret differs (section 8). |
| Admin lists empty after two-step sign-in | Sign out, sign in again with the authenticator code. |
| Lost the authenticator app | Run `supabase/setup/admin_2fa_recovery.sql` (put your email in it) in the SQL Editor, then sign in and set up a new one. |
| Need to see what went wrong in a deploy | Vercel, Deployments, the failed one, Build Logs. |

## 8. Secrets and keys (never put them in chat, email or code)

- **CRON_SECRET** must be identical in three places: Vercel environment variables (then redeploy), GitHub repo, Settings, Secrets, Actions, and Supabase Vault `fursday_cron_secret`. A mismatch shows as 401 "Session expired".
- **Razorpay keys and webhook secret, Resend key, Firebase file:** only in Vercel, Settings, Environment Variables. Change one there, then redeploy.
- **Android signing key** (`android/keystore/` and `android/key.properties`): back this up now to two places outside the project. If it is lost you can never update the Play Store app.
- Rotate any key you ever pasted in a chat.

## 9. Make yourself an admin or fix an account from the SQL Editor

```sql
update public.users set is_admin = true where id = (select id from auth.users where lower(email) = lower('someone@example.com'));
```

Only the SQL Editor can make or remove the **super admin** (the account no one can delete or block).

## 10. Before launch you still have to do

Razorpay live KYC and keys, Supabase SMTP via Resend and a higher email limit, code expiry back to 3600, Grievance Officer full name, Google Play account with 12+ testers, back up the Android key, delete test accounts, turn on GoDaddy auto-renew.

## 11. Working with Claude Code later

Open the project folder in Claude Code. It reads `CLAUDE.md` first, which holds the rules and the current state. Say what you want in plain words, ask it to run the tests, build and deploy, and ask it to update `CLAUDE.md` when it finishes. If you only want an answer, tell it not to change files.

## 12. Money and compliance you must keep an eye on

- Each Monday check Admin, Ledger: any row flagged "doesn't add up" needs a look.
- Payouts are paid by you manually after the 24-hour hold; mark them paid in Admin, Payouts.
- A deletion request has a 30-day deadline (Admin, People).
