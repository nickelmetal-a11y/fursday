# Fursday System Manual

Last updated: 2026-12-07. Update this file after every major change, together with `CLAUDE.md`.

**No passwords, API keys or secrets are written in this manual, on purpose.** This file sits in a synced folder and in git. Each section says *where* a login or key lives, so you can open that tool and read or reset it. Keep the actual values in a password manager.

---

## 1. Which app does what

| Job | Tool | Address | What it holds |
|---|---|---|---|
| Customer app (parents and hosts) | Vercel project `fursday` | https://app.fursday.in | The React web app plus the `/api/*` server functions |
| Admin site | Vercel project `fursday-admin` | https://fursday-admin.vercel.app | Admin-only build of the same code |
| Marketing website | Vercel project `fursday-website` | https://fursday.in and www | Separate site, not in this repo |
| Database, logins, file storage | Supabase | https://supabase.com/dashboard | All data, user accounts, photo buckets, sign-in codes |
| Sign-in code emails (OTP) | Supabase Auth, sent through Resend SMTP | Supabase → Authentication → Emails | The email carrying the 6-digit code |
| App emails (bookings, reminders, welcome) | Resend, called from `api/notify.js` | https://resend.com | Booking, reminder, welcome and payout emails from `hello@fursday.in` |
| Mailboxes (receive mail) | Zoho Mail | https://mail.zoho.in | `admin@`, `support@`, `hello@`, `grievance@` fursday.in |
| Domain and DNS | GoDaddy | https://dcc.godaddy.com | `fursday.in` records. Auto-renew is OFF, turn it on |
| Payments | Razorpay | https://dashboard.razorpay.com | Account is in the name of Leela Mathur, Individual |
| Source code | GitHub | `origin/master` | Code, and the hourly GitHub Action backup |
| Hourly money job | Supabase pg_cron (main), GitHub Action (backup) | | Calls `/api/payments/sweep` |
| Push notifications | Firebase (not set up yet) | | Needs `FIREBASE_SERVICE_ACCOUNT` |
| Phone number OTP | Twilio Verify via Supabase (not set up yet) | | Needs Twilio in Supabase → Auth → Phone |
| Instagram growth | Instagram `fursday4u` (support@fursday.in) | | Records in `instagram-growth/` |

### Sign-in code (OTP) in detail
1. The app calls `supabase.auth.signInWithOtp` (`src/LoginScreen.js`).
2. Supabase creates the code and sends the email through **Resend SMTP** (`smtp.resend.com`, port 465, username `resend`, password = a Resend API key, sender `noreply@fursday.in`).
3. **First-time users get a different email template from returning users.** A brand-new address gets the "Confirm sign up" template. An existing address gets the "Magic Link" template. Both templates must contain the code token `{{ .Token }}`, or a new user receives a link and no code.
4. The Resend log (https://resend.com/emails) shows each message as Delivered or Bounced. A bounce usually means the address has a typo.

---

## 2. Where each login and key lives (no values here)

| Item | Where to find or reset it |
|---|---|
| Supabase login | https://supabase.com/dashboard (owner account) |
| Supabase URL and public (publishable) key | `src/supabase.js`. The public key is meant to be in the browser |
| Supabase service-role key | Supabase → Project Settings → API. Server only. Used as `SUPABASE_SERVICE_ROLE_KEY` in Vercel. **Never put in chat or code** |
| Vercel login | https://vercel.com, account `nikhilmathur-4671`, email nikhilmathur@mac.com |
| Vercel env vars | Vercel → project `fursday` → Settings → Environment Variables (Production) |
| Resend login | https://resend.com (team name `nickelmetal`). API keys at https://resend.com/api-keys |
| Razorpay login | https://dashboard.razorpay.com. Keys at Account & Settings → API Keys |
| Zoho mailbox logins | Listed in `marketing/PRIVATE_LOGINS.md` (kept out of git because the repo is public). Reset in the Zoho admin console (https://mail.zoho.in). `admin@fursday.in` is the super administrator |
| GoDaddy login | https://godaddy.com (owner account) |
| GitHub | The account that owns the Fursday repo |
| Admin site sign-in | Email code to an `is_admin` account, then an authenticator-app code (2FA) |
| Android release keystore | `android/keystore/` and `android/key.properties`. **Back it up outside this folder** |
| Authenticator lost | `supabase/setup/admin_2fa_recovery.sql` |

### Environment variables (names only)
| Name | Used for | Set in |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Server functions reading and writing the database | Vercel |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Checkout, capture, refunds | Vercel |
| `RAZORPAY_WEBHOOK_SECRET` | Verifying Razorpay webhooks | Vercel |
| `RESEND_API_KEY` | App emails from `api/notify.js` | Vercel |
| `CRON_SECRET` | Protects `/api/payments/sweep`. Must match in Vercel, GitHub Actions and Supabase Vault (`fursday_cron_secret`) | Three places |
| `FIREBASE_SERVICE_ACCOUNT` | Closed-app push notifications | Vercel (not set yet) |
| `ADMIN_REQUIRE_2FA` | Server side of admin two-step sign-in | Vercel (set to `true`) |
| `REACT_APP_TARGET` | `app` or `admin`, picks which build | `.env` and build scripts |
| `REACT_APP_ADMIN_REQUIRE_2FA` | Admin build asks for the authenticator code | `package.json` build:admin |

---

## 3. API reference (server functions in `api/`)

All are Vercel functions on https://app.fursday.in. `/api/*` also answers on fursday.vercel.app.

| Endpoint | Method | Who can call it | What it does |
|---|---|---|---|
| `/api/notify` | POST | Signed-in user | Sends the email and push for a notification row. Email types are listed in `EMAIL_TYPES` |
| `/api/payments/create-order` | POST | Parent | Checks the price, opens Razorpay checkout, alerts the host when no checkout opens |
| `/api/payments/verify` | POST | Parent | Confirms a Razorpay payment |
| `/api/payments/simulate` | POST | Test accounts and admins | Simulated payment while keys are test keys |
| `/api/payments/capture` | POST | Host accepting | Captures the held card payment. Refuses paused plans and suspended hosts |
| `/api/payments/release-hold` | POST | System | Voids an uncaptured payment |
| `/api/payments/cancel` | POST | Parent, host, admin | Cancels and recomputes the refund on the server |
| `/api/payments/adjust` | POST | Admin only | Corrects money fields. Needs a reason. Writes a ledger entry and an audit row |
| `/api/payments/release-payout` | POST | Admin only | Releases a held payout early |
| `/api/payments/sweep` | GET or POST with `Bearer CRON_SECRET` | Cron | Reminders, expiries, payout release, host alerts, job log |
| `/api/razorpay-webhook` | POST | Razorpay | Payment and refund events. HMAC-checked with the webhook secret |

Database changes are in `supabase/migrations/` (latest is **052**, next is **053**). Run new ones in Supabase → SQL Editor.

---

## 3b. Host approval checklist (Admin → Pending or Hosts)
1. A new host signs up and lands in **Pending**.
2. Open their card. The **Checklist** shows each item as done or missing. Required: profile photo, bio, ID document (PAN, driving licence or voter ID; only the type and last four characters are kept), UPI ID, a priced service, base area. Optional: phone verified, headline, experience, languages, home details and photos (boarding hosts).
3. **Approve** stays disabled until all required items are done.
4. If something is missing, click **Request missing items**. The message is prefilled; edit it if you like. The host gets an in-app alert and an email, sees the reason on their Edit Profile screen, and the status becomes **Needs changes**.
5. When the host fixes it and resubmits, review again and approve.
6. In **Hosts**, use the "Missing required details" filter to list every host with gaps; the "N missing" badge shows the count.
No ID-document photo is collected today, only the ID type and its last four characters. Aadhaar is no longer collected (migration 053 erases stored Aadhaar numbers; run it once in Supabase).

## 3b2. Referrals (Rs.100 each) and reminder emails
- **Referral:** a member shares their code (Account → Refer and earn). A new member enters it and gets a Rs.100 single-use code that checkout applies by itself. When that new member's first booking is completed, the friend gets their own Rs.100 code. Amounts are `referral_signup_rs` and `referral_reward_rs` in Admin → Settings. Needs migration 049 run in Supabase once.
- **Reminder emails:** three emails, about a day apart, from hello@fursday.in to anyone who started signing up and stopped (parents who never added a name, hosts left on draft). Sent by the hourly money job. Stops when they finish, switch emails off, or after the third.

## 3b3. One phone number per account
No two accounts can share a phone number, however it is written (+91, spaces, leading 0). Settings, host signup and phone verification say "already used" before anything is saved. Needs migration 050 run once in Supabase; it stops with a list if two accounts already share a number, so clear one of them first.

## 3b4. Host badges and bonuses
Hosts climb a ladder, shown on their Earnings screen ("Your journey") and as badges on host cards.
| Step | When | Reward |
|---|---|---|
| Profile complete | Approved and phone verified | Badge, ranking tie-break, Rs.50 bonus (locked) |
| First job done, Loved by pets | First completed job, first 5-star review | Badge |
| Rising host | Rs.500 of bookings through Fursday | Badge, unlocks the locked bonus |
| Regular host | Rs.2,000 | Badge, Rs.50 |
| Trusted host | Rs.7,000, no open dispute, rating 4.3 or more once reviewed | Badge, Rs.100 |
| Star host | Rs.15,000 | Badge, Rs.150, you are told to feature them on Instagram |
"Bookings" means the host's own price before commission, tips excluded, for completed jobs whose payout is ready or paid. Bonuses expire after 120 days if they are not unlocked. Change the Rs.500 and 120 days in Admin -> Settings -> Host bonuses. Pay unlocked bonuses in Admin -> Payouts -> Bonuses to pay (send to the host UPI, then Mark bonus paid). Needs migration 051 run once in Supabase.

## 3b5. Founding Hosts (timed commission)
Early hosts pay less commission for 3 months, then the normal 15%. Batch 1 is the first 10 hosts at 0%, batch 2 is the next 10 at 5%. In Admin -> Hosts open a host and press **Make Founding Host**: it picks the first batch with a free slot, copies the rate and end date onto the host (3 months from that day) and tells them. The host's Earnings screen shows "Founding Host: 5% commission until 10 Mar 2027", and after that date a note that the standard 15% applies. Each booking keeps the rate it was made with. A host whose period has ended still uses up their slot; **Remove Founding** frees it. Change the slots, rates and months in Admin -> Settings -> Founding Hosts (applies to hosts you grant afterwards). Needs migration 052 run once in Supabase.

## 3b6. Messages (Admin -> Messages)
Three views. **Group message** sends an announcement to all hosts, all parents or everyone (optionally one city). **One person** finds someone by name and sends them a message: it lands in their notification bell and banner and, by their own settings, as an email and a phone alert. After sending you see what was delivered (for example "email: they turned emails off"). **Sent messages** lists every message with In app / Email / Phone alert receipts and "Not read yet" or "Read <time>" (read means they tapped it in the bell), plus each group announcement with how many people it reached and how many read it. No SQL needed.

## 3b7. Hosts and Parents tables (Admin -> Hosts, Admin -> Parents)
**Hosts** shows, per host: type and area, status, checks (phone, ID, UPI), services and prices, what they earned (their share after commission), commission now (with the end date for Founding hosts), open requests, last job, joined, plus Done, Rating, Accepts, Cancels and Flags. **Parents** is the same view for pet parents: phone verified, pets, bookings, completed, cancelled, booked value, open bookings, last booking, joined. Search by name (or pet name), filter by city, "No bookings yet", "Has open bookings" or "Blocked". Open a row for contact details, pets, recent bookings and admin history. Buttons: **Message** (opens Messages with that person chosen), **Block / Unblock** (asks for a reason, needs migration 044) and **Delete account** (needs 042). Booking numbers use the latest 500 bookings. No SQL needed.

## 3c. Public pages (for Razorpay and visitors)
`app.fursday.in/terms`, `/privacy`, `/refund`, `/contact`, `/about`. Built by `node scripts/build-legal-pages.js` from the in-app legal text. Re-run it after changing `TermsAndConditions.js` or `PrivacyPolicy.js`, then deploy.

## 4. Money flow in one line
Parent pays at booking (card held) → host accepts (captured) → payout `on_hold` until service end + 24h → `ready` → admin marks paid. Commission is 15%, less for Founding hosts for their first 3 months (see 3b5), fixed per booking by migration 040.

## 5. Day-to-day tasks
| Task | How |
|---|---|
| Deploy the customer app | `git push origin master`, then `vercel --prod` |
| Deploy the admin site | `npm run deploy:admin` |
| Run a migration | Supabase → SQL Editor, paste the file, Run |
| Check a sign-in email | Resend → Emails (Delivered or Bounced) |
| Check the money job | Admin → Overview → job status |
| Make someone an admin | People tab → Make admin (needs an existing admin) |
| Delete test accounts | Admin → People → Delete all test accounts |

## 6. Open owner items (as of 2026-12-07)
- Razorpay: website review, then live keys, live webhook, redeploy. Test with one real Rs.10 booking.
- Supabase SQL Editor, in this order: migration 049 (referrals), 050 (one phone per account; clear a duplicate number first if it stops), 051 (host milestones), 052 (Founding Host tiers), then `supabase/setup/2026-12-07_launch_promo.sql` (launch promo).
- Supabase: set the "Confirm sign up" email template to include the code. Raise the email rate limit. OTP expiry back to 3600.
- Firebase push, Twilio phone verify, Grievance Officer full name, parent Aadhaar decision, Android keystore backup, GoDaddy auto-renew, migration 045 and test-account cleanup.

---

## 7. Mind map
The picture version is `marketing/mindmap/fursday-system-mindmap.html` (open it in a browser). The same map as text:

```mermaid
mindmap
  root((Fursday))
    Apps
      Customer app app.fursday.in
        Parent mode
        Host mode
      Admin site fursday-admin.vercel.app
        2FA authenticator
      Marketing site fursday.in
      Native iOS and Android via Capacitor
    Backend
      Supabase
        Postgres and RLS
        Auth and sign-in codes
        Storage photos
        Realtime chat and alerts
        pg_cron hourly job
      Vercel functions api
        notify
        payments actions
        razorpay-webhook
    Email
      Sign-in code
        Supabase Auth
        Resend SMTP noreply
      App emails
        Resend API hello
      Mailboxes
        Zoho Mail
    Money
      Razorpay
        Test keys now
        Live keys after review
        Webhook
      Ledger and payouts
      Commission 15 percent
    Domain
      GoDaddy DNS
        app CNAME to Vercel
        MX SPF DKIM for Zoho and Resend
    Growth
      Instagram fursday4u
      Flyers and booklets
    Safety
      RLS on every table
      Admin 2FA
      Secrets only in Vercel Supabase GitHub
```
