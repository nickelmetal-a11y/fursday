# Fursday System Manual

Last updated: 2026-12-08. Update this file after every major change, together with `CLAUDE.md`. Then run `node scripts/build-manual.js` to refresh the designed version, `marketing/FURSDAY_MANUAL.html` (open it in any browser; it needs no internet).

**No passwords, API keys, secrets or third-party contact details are written in this manual, on purpose.** The GitHub repo is **public**, so everything in git can be read by anyone. Each section says *where* a login or key lives, so you can open that tool and read or reset it. Keep the values in a password manager, and private notes in `marketing/PRIVATE_LOGINS.md` (kept out of git).

---

# Part A. Start here

## 1. What Fursday is
Fursday is a pet care marketplace for **Delhi NCR and Pune**. Pet parents book independent **hosts** for walks, boarding (home stays), daycare and drop-in visits. The app is a web app (React) wrapped for iOS and Android with Capacitor, backed by Supabase and hosted on Vercel.

- **Wording rule (owner, 2026-11-28):** users never see "sitter". Say **host** (Hindi होस्ट) for anyone offering care, **walker** (वॉकर) only for walk-specific copy, and "Fursday Friends" in marketing only. Code names such as `sitter_profiles` stay as they are.
- **Wording rule (owner, 2026-12-18) — marketing copy only:** never say "dog" in English or "कुत्ता" in Hindi in any marketing material (flyers, booklets, Instagram, video scripts, ads). Use the pet's own name where one is given in the piece, or a warm generic term instead: "fur-baby" / "fur-kid", "pet", "four-legged friend", Hindi equivalents like **प्यारा दोस्त** or the pet's name. This is a marketing-copy rule only — in-app product strings, the Terms/Privacy legal pages, and code/table names are unaffected and keep saying "dog" where accurate.
- **Operator:** the business is run as a sole proprietorship in the name of Leela Mathur. The payment and tax accounts are hers.
- **Registration:** Udyam Registration **UDYAM-HR-05-0219448**, enterprise name Fursday, type **Micro**, major activity **Services**, NIC 63121 (web portals), registered **2026-12-09**, official address in Gurugram, Haryana. It is shown on every public legal page (Terms, Privacy, Refund, About, Contact) as the operator line. The certificate PDF is kept in the project folder `Govt Certificate/`, which is git-ignored and excluded from Vercel uploads because it carries a home address and phone number. The street address is not published anywhere; only "Gurugram, Haryana" is.
- **Cities:** Delhi NCR (key `Gurgaon` in code) and Pune. GPS picks the city; a city chosen by hand wins.

## 2. Where things stand (2026-12-08)
| Area | State |
|---|---|
| Customer app | **Live** at https://app.fursday.in. Phase 0 (preparation): no real customers yet |
| Admin site | **Live**, with email code plus authenticator 2FA |
| Online card payments | **Keys granted 2026-12-10.** Razorpay approved app.fursday.in. Live keys and webhook still to be added in Vercel, then a real Rs.10 test (card and UPI) before the Online payment switch is turned on. Test keys still sit in Vercel until then |
| Pilot payment mode | **Pay the host directly** (UPI or cash). The app already supports it; see section 17 |
| Emails (app and sign-in) | Working through Resend. Welcome-email delivery not yet confirmed |
| Push notifications | Browser alerts live 2027-01-01 (not yet tried on a real phone); phone-app alerts need Firebase |
| Phone verification | Not set up (needs Twilio Verify in Supabase) |
| iOS and Android | iOS runs on a real device; Android debug build works. Store submission not done |
| Legal pages | Terms, Privacy, Refund, Contact, About are public. Review by the lawyer and CA is pending |
| Host ID | PAN, driving licence or voter ID; only the type and last four characters are kept (migration 053 run 2026-12-08) |
| Launch | Hosts first, in one area, then invite-only parents (see section 38) |

## 3. Who does what
| Person | Role |
|---|---|
| **Pet parent** | Books hosts, pays, reviews. Has a parent mode in the app |
| **Host** | Offers services, accepts jobs, sends walk reports, gets paid. Has a host mode (green theme) |
| **Admin** | Approves hosts, handles disputes and money, messages people. Signs in on the admin site with 2FA |
| **Super admin** | An admin who cannot be deleted, blocked or demoted (set only in the Supabase SQL Editor) |
| **Owner** | Nikhil Mathur. Owns the accounts and decisions; Claude builds and records |
| **Lawyer** | Gunjan Pathak (first answers by WhatsApp) |
| **Lawyer and CA** | Neha Pathak at the same firm: Terms, Privacy, Host Agreement, GST, TDS, income tax. See section 35 |

---

# Part B. The tools

## 4. Which tool does what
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
| Payments | Razorpay (website approved 2026-12-10, live keys not yet in Vercel) | https://dashboard.razorpay.com | Account in the name of Leela Mathur. Test keys in Vercel; live keys to be generated |
| Source code | GitHub (public repo) | `origin/master` | Code, and the hourly GitHub Action backup |
| Hourly money job | Supabase pg_cron (main), GitHub Action (backup) | | Calls `/api/payments/sweep` |
| Push notifications | Web Push (VAPID, live 2027-01-01) and Firebase (phone apps, not set up) | | Browser: `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are set. Phone app: needs `FIREBASE_SERVICE_ACCOUNT` |
| Phone number OTP | Twilio Verify via Supabase (not set up yet) | | Needs Twilio in Supabase → Auth → Phone |
| Instagram growth | Instagram `fursday4u` (support@fursday.in) | | Records in `instagram-growth/` |

## 5. Sign-in code (OTP) in detail
1. The app calls `supabase.auth.signInWithOtp` (`src/LoginScreen.js`). The screen catches email typos such as `gmail.comm` and suggests the fix.
2. Supabase creates the code and sends the email through **Resend SMTP** (`smtp.resend.com`, port 465, username `resend`, password = a Resend API key, sender `noreply@fursday.in`).
3. **First-time users get a different email template from returning users.** A brand-new address gets the "Confirm sign up" template. An existing address gets the "Magic Link" template. Both templates must contain the code token `{{ .Token }}`, or a new user receives a link and no code.
4. The Resend log (https://resend.com/emails) shows each message as Delivered or Bounced. A bounce usually means the address has a typo.
5. Still to do in Supabase: raise the emails-per-hour rate limit, and set the OTP expiry back to 3600 seconds.

## 6. Where each login and key lives (no values here)
| Item | Where to find or reset it |
|---|---|
| Supabase login | https://supabase.com/dashboard (owner account) |
| Supabase URL and public (publishable) key | `src/supabase.js`. The public key is meant to be in the browser |
| Supabase service-role key | Supabase → Project Settings → API. Server only. Used as `SUPABASE_SERVICE_ROLE_KEY` in Vercel. **Never put in chat or code** |
| Vercel login | https://vercel.com, account `nikhilmathur-4671`, email nikhilmathur@mac.com |
| Vercel env vars | Vercel → project `fursday` → Settings → Environment Variables (Production) |
| Resend login | https://resend.com (team name `nickelmetal`). API keys at https://resend.com/api-keys |
| Razorpay login | https://dashboard.razorpay.com. Keys at Account & Settings → API Keys |
| Zoho mailbox logins | Listed in `marketing/PRIVATE_LOGINS.md` (kept out of git because the repo is public). Reset in the Zoho admin console. `admin@fursday.in` is the super administrator |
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
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Browser push alerts (optional `VAPID_SUBJECT`) | Vercel Production (set 2027-01-01) |
| `FIREBASE_SERVICE_ACCOUNT` | Closed-app push notifications in the phone apps | Vercel (not set yet) |
| `ADMIN_REQUIRE_2FA` | Server side of admin two-step sign-in | Vercel (set to `true`) |
| `REACT_APP_TARGET` | `app` or `admin`, picks which build. Must stay defined in `.env` | `.env` and build scripts |
| `REACT_APP_ADMIN_REQUIRE_2FA` | Admin build asks for the authenticator code | `package.json` build:admin |

## 7. API reference (server functions in `api/`)
All are Vercel functions on https://app.fursday.in. `/api/*` also answers on fursday.vercel.app.

| Endpoint | Method | Who can call it | What it does |
|---|---|---|---|
| `/api/notify` | POST | Signed-in user | Sends the email and push (phone app and browsers) for a notification row. Email types are listed in `EMAIL_TYPES`. `GET ?vapid=1` (no sign-in) returns the browser push public key |
| `/api/payments/create-order` | POST | Parent | Checks the price, opens Razorpay checkout, alerts the host when no checkout opens |
| `/api/payments/verify` | POST | Parent | Confirms a Razorpay payment |
| `/api/payments/simulate` | POST | Test accounts and admins | Simulated payment while keys are test keys |
| `/api/payments/capture` | POST | Host accepting | Captures the held card payment. Refuses paused plans and suspended hosts |
| `/api/payments/release-hold` | POST | System | Voids an uncaptured payment |
| `/api/payments/cancel` | POST | Parent, host, admin | Cancels and recomputes the refund on the server. A paid, accepted booking is refused (409 `needs_request`) for parent and host: they use `request-cancel` |
| `/api/payments/request-cancel` | POST | Parent or host of the booking | Asks Fursday to cancel a paid, accepted booking. Admins are told; the booking stays on |
| `/api/payments/decide-cancel` | POST | Admin only | Confirms (refund by policy for a parent, in full for a host) or declines a cancellation request |
| `/api/payments/check-payment` | POST | Parent | Asks Razorpay whether the order was paid (UPI can finish after the checkout window closes) and records it |
| `/api/payments/adjust` | POST | Admin only | Corrects money fields. Needs a reason. Writes a ledger entry and an audit row |
| `/api/payments/release-payout` | POST | Admin only | Releases a held payout early |
| `/api/payments/message-send`, `message-list` | POST | Admin only | One-person messages with delivery and read receipts |
| `/api/payments/sweep` | GET or POST with `Bearer CRON_SECRET` | Cron | Reminders, expiries, payout release, host alerts, milestones, onboarding emails, job log |
| `/api/razorpay-webhook` | POST | Razorpay | Payment and refund events. HMAC-checked with the webhook secret |

## 8. Database and migrations
Schema changes live in `supabase/migrations/` (`NNN_description.sql`). Run each new one once in Supabase → SQL Editor. **Latest run is 060 (payment status values, 2026-12-11); 059 (reschedule, no-show, full-stay guard, instant book on) was run on 2026-12-11; 061 (host confirms a payout arrived) is written and waits for the owner to run it; the next free number is 062.** Every table has row-level security (RLS) from the day it is created. `DATABASE_MIGRATIONS.md` has the older history.

| Migration | What it does | Run on prod? |
|---|---|---|
| 008 to 029 | Core tables, admin auth, contact privacy, reviews, promo codes | Applied in sessions 9 to 12 |
| 030 to 034 | Server-side promo use, users privacy lock, account deletion, `is_admin` guard, 2FA rule | Not individually confirmed; check in Supabase |
| 035 | Zones, saved addresses, host service area and radius | **Run 2026-12-10** (trimmed copy; tables and 6 columns confirmed) |
| 036 | Push token columns | Yes (2026-11-29) |
| 037, 038 | Feedback, boarding hosts, nearby requests, held payments, pro tools | Not individually confirmed; check in Supabase |
| 039 | Tip payouts, notification policy | Yes |
| 040 | Commission fixed per booking | Yes (2026-11-30) |
| 041 | Money job run log | Yes (2026-11-30) |
| 042 | Admin delete account | Yes (2026-12-03) |
| 043, 044 | Admin edits really saved; suspend with reason, block people, manage admins | Run 043 then 044. Not confirmed; check in Supabase |
| 045 | Listed as an owner item with the test-account cleanup | Owner item: confirm |
| 046 | Super admin | Yes (2026-12-03) |
| 047 | Hosts read their own profile | Yes |
| 048 | Chat history readable by both sides | Yes |
| 049 | Referral credits become real promo codes | **Run 2026-12-10** |
| 050 | One phone number per account | **Run 2026-12-10** |
| 051 | Host milestones, badges, bonuses | **Run 2026-12-10** |
| 052 | Founding Host tiers | **Run 2026-12-10** (its settings rows are in place) |
| 053 | Host ID: type and last four only; erases stored Aadhaar numbers | Yes (2026-12-08) |
| 054 | `bookings.end_verified_at`, `end_code_skipped_at`: the finish-code check shown to admins | **Run 2026-12-10** |
| 055 | Host availability calendar: creates the table if missing and sets its access rules (hosts write their own days, everyone can read, so blocked days show to parents) | **Run 2026-12-10** (owner confirmed the four rules: read, add, change, delete; a check beforehand had found none) |
| 062 | Markup pricing: `bookings.service_fee_pct`, the commission trigger and promo function that honour it | **Owner to run** (written 2026-12-16; then Admin, Settings, Markup pricing) |
| 066 | Host KYC: private `kyc` bucket, `host_kyc`, `admin_decide_kyc`; resets every host's verified badge | **Run 2026-12-27** |
| 069 | Browser push alerts: `push_subscriptions`, `save_push_subscription` | **Run 2027-01-01** (owner's yes, through the CLI) |
| 068 | Admin authenticator switch: `app_settings.admin_require_2fa` read by `is_admin_user()` | **Run 2026-12-28** (owner's yes; set to `off` for now; turn on with `update public.app_settings set value = 'on' where key = 'admin_require_2fa';`) |
| 067 | Checked by Fursday: `home_photos_reviewed_at`, pet `reviewed_at`/`reviewed_by`, `admin_review_pet`, guards | **Run 2026-12-28** (owner's yes, through the CLI; check row: 1 host column, 2 pet columns, 2 functions, 1 trigger) |
| 056 | Report and block: `user_blocks`, `content_reports`, and a trigger that stops messages and new bookings between two people when either has blocked the other | **Run 2026-12-10** (owner reported done; the check row was not seen) |

Also in `supabase/setup/`: `2026-12-07_launch_promo.sql` (launch promo), `2026-12-03_hourly_money_job.sql` (pg_cron job), `admin_2fa_recovery.sql`. In `supabase/cleanup/`: delete test accounts, delete all bookings.

---

# Part C. How the product works

## 9. The parent journey
1. Open the app (visitors can browse hosts without signing in; booking asks them to sign in and then resumes).
2. Sign in with an email code, add a name and optionally a pet (one screen).
3. Pick a service and host from Home or Explore (filters, map, nearest, top rated, lowest price). With dates chosen under Filters, each host shows "Free on your dates" or "Busy on your dates"; busy hosts and hosts who paused bookings ("Not taking bookings right now") stay in the list but greyed and last, and a paused host cannot be booked. A host's profile shows a read-only 60-day calendar (free or busy).
4. Choose pets, date and time (60-day calendar), address, notes; confirm the dog-behaviour disclosure and heat advisory.
5. Pay (online when available, otherwise directly to the host; see section 17).
6. The host accepts. The parent gets a **4-digit start code** to give the host at the door. The code card shows the booked service in its own words (walk, visit, drop-off, stay at home) and the host's photo, name and "ID reviewed by Fursday" (or "ID not reviewed yet"), so the parent can check it is the right person before sharing the code. The host types the code to start a walk, visit or drop-off, and also to check a stay in (boarding, house sitting). **The same code is used again at the finish:** the host enters it when the dog is handed back (walk, visit, daycare pick-up, stay check-out). If the parent is not there the host can finish without it, and that is recorded as skipped. **Admin → Bookings** shows both checks (a Codes column and, in the booking drawer, "Start code" and "Finish code": matched with the time, skipped, or not checked). The Terms say the code must be given before the service begins and that Fursday is not responsible for what happens when it is not given, not checked or shared.
7. Walk report with photos, tip, review. Repeat booking and favourites bring them back.

## 10. The host journey
1. Apply through an 8-step signup (profile, services and prices, area, ID document, UPI). Progress is saved as a draft and resumed later.
2. Admin reviews against the checklist (section 27). The host is Pending, Needs changes, Active, Suspended or Rejected.
3. Once active, the host sees Jobs, Earnings, Messages, Profile and Account.
4. Accepts a request, enters the parent's 4-digit code to start, sends photos and a report after the service.
5. Is paid (section 15), earns badges and bonuses (section 21), and can pause their profile.
6. Controls when they can work: Profile → Edit profile → Availability → **Open calendar** blocks or limits one day at a time, or **Block several days at once** (from and to dates). **Pause bookings** on the Jobs screen stops new bookings and nearby requests until the host takes bookings again. All of this needs migration 055 on the database.

## 11. Nearby requests
A parent can broadcast a request. Matching (`broadcastMatching.js`) considers service, calendar, dog size and radius, and invites hosts in waves of 5, 8 and 12 km every 15 minutes (top 8). Requests starting more than 24 hours away stay open until the service starts (maximum 7 days) and widen one wave a day. Hosts see requests under Jobs → Nearby; the parent compares offers and chooses one, which opens booking with the agreed time and price.

## 12. Trust and safety
- Every host passes **KYC** before going live: the ID type and last four characters, plus a photo of the ID and a selfie that a team member compares by hand (not a government-database check). The photos are deleted after the decision. Parents see the result on the **Checked by Fursday** card on every host profile: KYC, phone verified, home photos reviewed (boarding hosts), and the blue tick for a visit by the team. Anything not done says "Not yet". There is no background check, and the app says so nowhere.
- **Pet profiles** can be marked reviewed by an admin (Admin, Parents, "Pets to review"), shown to the parent as "Reviewed by Fursday" or "Under review by Fursday". It never blocks a booking.
- The **4-digit start code**, walk photo reports, ratings and reviews (only from completed bookings), and two-way reviews (hosts rate parents and dogs).
- **SOS** (call, WhatsApp with GPS, 112, nearest vet) for everyone. Fursday does not currently provide insurance.
- **Disputes** from a booking within 24 hours; Fursday decides within 72 hours and may refund, withhold or redistribute payments.
- **Suspend** a host (with a reason; upcoming bookings are cancelled with a full refund), **block** a parent, delete test accounts. Blocked people can sign in but cannot book, request, message or review.
- Admin accounts need 2FA; every admin sign-in and money action is logged.

### Why this host fits, Get ready and Care guides (2026-12-27)
- **Why this host fits {pet}.** Signed-in parents with a pet see up to two plain reasons and one "worth asking" line on Explore cards, a full card on the host profile, and a **Best match** sort. Only facts we already store are used (vaccination rule, size, puppy or senior, medication, quiet home, other pets, garden). Nothing shows when nothing overlaps; visitors see nothing.
- **Get ready.** A three-row checklist on a confirmed booking that has not started; ticks stay on the device.
- **Care guides.** Nine short guides (the same text as the public /guides pages) in the app: Home teaser, Settings row, Help link. English only; rebuild the data with `node scripts/export-guides.js` after editing `scripts/content-data.js`.

### Visitor Home pet matcher, no-host alert, admin authenticator switch (2026-12-28)
- **Pet matcher (signed-out visitors only):** under the search bar a visitor taps four things about their pet (size, energy, with new people, age) and sees up to four real hosts that fit, each with the plain reasons it fits. The answers stay in the visitor's browser (`fursday_guest_pet`) and are never sent. A card nearby shows what the 4-digit start code looks like (marked Example). Code: `src/ui/PetMatcher.js`, `HandshakeCard.js`, `HostPhoto.js`.
- **No host available:** when a search finds no host (the matcher, or Explore with no hosts in the area) every admin gets an `admin_no_host` alert (in the app and by email), at most one every 12 hours, with the count of such searches in the last day, the city, the service and the pet traits. The parent sees "The Fursday team has been told and is working on it." The server action is `no-host` (public, no sign-in); the event is logged in `app_events` as `no_host`.
- **Admin authenticator is a switch:** `app_settings.admin_require_2fa`. `off` (the value now, migration 068) lets the emailed code alone open admin; `on`, any other value or a missing row asks for the authenticator. The database, the server and the admin site all read it. Turn it back on before launch: `update public.app_settings set value = 'on' where key = 'admin_require_2fa';`

### Website layout for computers (2026-12-28)
The same app, database, theme and languages also work as a website. On a screen at least 960px wide the app shows a top bar instead of the phone bottom bar and wider pages; phones are unchanged.
- **Visitors** see a landing page with real dog photos (free Unsplash licence, marked as stock), carousels, the real hosts from the database, trust cards, FAQ and a host call to action.
- **Find care** has the filters in a side panel, hosts as photo cards and a map view. **A host profile** has a sticky booking panel on the right.
- **Web addresses:** `/find`, `/bookings`, `/pets`, `/account`, `/host/jobs`, `/host/earnings`, `/host/messages`, `/host/profile`, `/host/account`. Refresh, shared links and the browser Back button work. Visitors can only open the front page and `/find`.
- **Install app or stay on the website (phones and tablets):** a small card on parent Home and host Jobs offers **Install app** (Android: the browser's install prompt; iPhone and iPad: steps for Share, Add to Home Screen) or **Stay on website**. Staying hides the card for 30 days. It installs the web app; there is no link to a native store app yet because none is published. **On a computer** the same choice is a quiet **Install app** link in the top bar, shown while Chrome or Edge can install the app (Safari and Firefox on a computer cannot, so they show nothing).
- **First-screen intro for visitors (phone layout, and the left column of the computer landing page since 2026-12-31):** above the matcher, one line fades through four short phrases (what Fursday is, meet your host first for free, walks / boarding / daycare, every host is KYC-checked) and three chips, Find, Meet, Book, light up once and then rest. Only opacity and colour change, so nothing jumps; people who prefer reduced motion get no pop; screen readers read the four lines once. Signed-in parents and the computer layout do not show it.
- **Service tiles on Home** (Walk, Boarding, Daycare, Ask all hosts) show an Indian dog photo each, on phone and computer (2026-12-31). The photographers are credited at `app.fursday.in/photo-credits` (footer link on every public page).
- **Look:** it uses the app's own theme (Inter only, navy and cream, small saffron highlights, 12px buttons, 16 to 20px cards) so the website and the app feel like one product.
- **Live since 2026-12-30:** branch `website` is merged into master and deployed to **app.fursday.in** (all the addresses above answer; `robots.txt` keeps the signed-in paths out of search). **`fursday.in` still shows the old marketing site** (a separate Vercel project, `fursday-website`): it is out of date (it still claims ID checks by Aadhaar and Rs.25,000 insurance) and must not be redeployed. Pointing `fursday.in` at this app, or redirecting it to app.fursday.in, is the owner's step.
- **fursday.in and www.fursday.in redirect to app.fursday.in (2026-12-30)**, so the website is the web app: people can browse and book in the browser without installing anything, and the hero says so. The footer and public pages show no operator or Udyam line, only "Last updated" (owner rule); the operator name still sits in the body of About, Contact and Terms.
- **Signed-in and host pages on a computer (2026-12-30):** a wider 1160px page with two columns. Parent Home has the services and top hosts on the left and the nearby request, refer, offer and trust badges on the right; Bookings shows cards two across; My pets has the profile and account on the left and the pets on the right; Account is two columns of cards. Host Jobs has requests on the left and tour, refer, bring-your-families and pause on the right; Earnings is two columns; host Profile has Profile, Services, Schedule and Payout as a side menu. Phones are unchanged.
- **Not done:** booking, payment and chat screens still use the centred 760px column, and the Messages list is not widened. Narrow tablet widths (768px) show the phone layout, since the website layout applies only at 960px and wider.
- Code is under `src/web/`; tests are `web-landing`, `web-find-care` and `useTabUrl`.

## 13. Notifications and emails
Every important event writes a `notifications` row (bell, in-app banner with sound, red unread badges) and, by the person's settings, an email from `hello@fursday.in` and a phone alert (once Firebase is set up). Types include booking requests, confirmations, reminders (day before and last 3 hours), reviews, payouts, milestones, bonuses, admin messages, welcome emails and onboarding reminder emails. Notification and email bodies stay in English on purpose. Tapping a notification opens the right screen.

## 14. Language and home-screen touches
A global English / Hindi toggle works on every screen. Dropdowns store English values but show translated labels. Legal text stays English; Hindi screens say so.

### Care level, tour and Refer & earn (2026-12-08)
Three quiet touches on the two home screens (parent Home, host Jobs). No migration needed.
- **Care level.** A thin five-step strip and the level name under the greeting (parent) or in the green header (host). Tap it to see all five levels and what is left to the next one. Parents climb with completed bookings (Pup 0, 1, 3, 8, 15 completed). Hosts climb with completed jobs (Bronze 0, then 25, 75, 150, 300). It is recognition only and never changes commission. Code: `src/careLevel.js`, `src/ui/CareLevel.js`.
- **Tour.** A six-step walkthrough, one set for parents and one for hosts. A one-time card on Home or Jobs offers "Start tour" or "Not now" (remembered per person on that device in `fursday_tour_<role>_<userId>`). It can be reopened any time from Account → Take a tour. Code: `src/ui/Tour.js`.
- **Refer & earn.** A card on Home and on Jobs, and the existing Account row, all open the same referral screen (section 19). Note that the referral reward is a promo code used on a booking as a parent, so a host earns it only when someone they referred completes a first booking.
- The old Bronze/Silver "Pro" bar in the host header was replaced by the care level. The host badge and bonus ladder (section 21) is separate and unchanged.

---

# Part D. Money

## 15. Money flow when online payment is live (the design)
1. Parent pays at booking; the card is **authorised** (held), not charged.
2. Host accepts: payment is **captured**. Host declines or does not reply in 24 hours: the hold is voided, full release.
3. The host's share is `on_hold` until service end plus 24 hours, then `ready`, then an admin marks it **paid** (UPI or bank transfer).
4. Cancellation by the parent: 100% refund at 72 hours or more, 75% at 24 to 72 hours, 0% under 24 hours. Host cancels or no-shows: 100% to the parent. A late cancel still pays the host their share of what is not refunded.
5. **Fee model.** Two models, chosen by Admin → Settings → Markup pricing and fixed on each booking when it is made. Off (today): Fursday takes **15% commission** out of the host's price (migration 040). On (built 2026-12-16, migration 062): the host keeps **100% of the price they set** and the parent pays that price **plus a 15% service fee** (whole rupees; Rs.1000 becomes Rs.1150), shown as its own line before booking and on the receipt; Fursday keeps the fee, less any promo. Turn it on only when online payment is live. Founding hosts get a lower rate for 3 months (section 22; with markup on, their parents pay 0% or 5% and the host still keeps 100%). Tips go 100% to the host, with no commission. Promo codes are paid by Fursday and never reduce the host's share. Gateway fees are absorbed by Fursday.
6. Server checks: the price must match the host's price list less promo; unsafe admin corrections are refused; every money change writes a ledger entry.

## 16. Admin money tools
- **Ledger** (Admin → Ledger): per booking, charged, refunded, refund owed, host share, paid to host and what Fursday keeps. Rows that do not add up are flagged. Two CSV downloads. The drawer shows the full payment history.
- **Corrections** go through `/api/payments/adjust` with a reason of at least 5 characters. A correction changes the record only; no money moves at the gateway.
- **Payouts**: grouped by host. "Release now" pays early. **Not collected** lists completed jobs without a charged payment; **Record payment** marks them paid with a UPI or cash reference. **Tips to pay** and **Bonuses to pay** are separate lists.
- **Money job**: runs hourly (Supabase pg_cron at minute 37, GitHub Action as backup). Overview shows "job status" and warns after 26 hours. Admins are told if it fails.

### 16b. After payment: what each person sees and how a paid booking ends (2026-12-10)
1. **Paid.** The parent is told the money is held; the host is told "paid, accept to confirm the time" (or "paid and confirmed" if already accepted) and how much they earn. The host card shows a green notice; the parent card shows a progress strip (Requested, Paid and held, Accepted, Started, Done). If the parent's page still says "payment due" after a UPI payment, the app re-checks Razorpay by itself on load and the **I already paid: check again** button does the same.
2. **Start and finish.** The parent's 4-digit code starts the job and is given again at hand-back. A "happening now" banner and the Active tab show anything in progress.
3. **Cancel.** Once a booking is paid and accepted, the parent or host presses **Request cancellation** (not an instant cancel). Admins get `admin_cancel_request`; Admin → Bookings → filter **Cancellation requests** → **Confirm cancellation** (refund by policy for a parent, in full for a host) or **Decline**. Both people are told the result. Bookings that are unpaid, or paid but not yet accepted, still cancel at once.
4. **Not finished by the end time.** The hourly job sends one reminder once the end time passes; two hours after the end it marks an `active` booking completed (finish code recorded as skipped) and tells host and parent. The 24-hour payout hold then starts.
5. **Admin pays the host.** When the hold ends the payout is `ready` and every admin gets `admin_payout_due` ("Pay {host} Rs.N"). Transfer by UPI (Admin → Payouts), then **Mark paid**, which tells the host.
6. **owner checks:** confirm the Razorpay webhook secret equals `RAZORPAY_WEBHOOK_SECRET` in Vercel and look at Razorpay's webhook delivery log; keep the Online payment switch OFF until a real card and a real UPI booking pass accept, cancel, refund and Ledger reconcile.
7. **Extras a parent expects after paying (2026-12-10).**
   - **Add to calendar** on every accepted booking (parent and host): a Google Calendar link, and an .ics file on the web with a 1-hour reminder. The entry never contains the start code.
   - **Receipt as soon as it is paid:** the booking card has a **Receipt** button once money is held; it shows when it was paid, the payment reference and "Fursday is holding this payment". After the service it says the service is complete.
   - **Refund status:** a cancelled booking shows Cancelled, then "Refund sent" (or "being sent") and the date a bank usually shows it (7 working days after cancelling).
   - **Host on the way:** when the host taps **On my way** or **Arrived**, the parent's card shows it with the time.
   - **Need help?** on every booking opens WhatsApp support with the booking reference already typed.
   - **Rating prompt:** a finished, unrated booking shows "How did it go?" for 14 days; the hourly job also sends a one-time notification 6 to 48 hours after the end. Completed bookings say a dispute can be raised within 24 hours.
   - **Admin nudge:** a cancellation request nobody answers gets an admin reminder after 4 hours and another after 24 hours (emailed).
   - **Paused or busy host (migration 058, run 2026-12-10):** the database itself refuses a new booking for a paused host or on a day the host blocked, as well as the app.
8. **Moving a booking, no-shows and a full stay (2026-12-10; needs migration 059).** The app settles clear cases itself and sends only disputed ones to an admin.
   - **Change date or time:** either side asks from the booking card (parent needs 24 hours' notice, host any time before the start, up to 3 moves). The other side answers Accept or Decline. An unanswered request lapses after 24 hours or at the old start time and the booking stays as it was. The new slot is checked again at accept time (paused host, blocked day, full stay). A move never touches the money; the host's payout date moves with the booking, and the reminders restart for the new time. Paid bookings can no longer be moved by the chat "Propose a time" box.
   - **Host did not come:** the parent can report it from 30 minutes after the start. If the host never tapped **Arrived**, the booking is cancelled and the parent is refunded in full at once, and the host gets a strike (a second strike alerts admins). If the host did tap Arrived, an admin decides (Admin → Bookings → "No-shows to review").
   - **Parent not there:** the host can report it from 30 minutes after the start, after tapping **Arrived** at least 15 minutes earlier (walks, drop-ins and house sitting; stays and daycare need no arrival mark). The booking closes, nothing is refunded, and the host keeps the fee through the normal payout hold. Admins can overturn it.
   - **Nudges:** an unstarted confirmed booking sends the host a reminder at +15 minutes, tells the parent at +30, and alerts admins at +45.
   - **Full stay:** the database refuses a booking that would put more dogs than the host's limit on any night, even if two parents book at the same moment.
   - **Instant book** is on by default for hosts (it only skips the wait for parents who have booked that host before).
   - **Gateway alerts:** admins are emailed (once per 6 hours) when Razorpay rejects our keys or the webhook signature fails, so a payment that is not being recorded is noticed straight away.
   - **Payment connection check (Admin → Settings → Payment connection):** press **Check payment connection**. It says whether Razorpay accepts our keys (and live or test mode), whether the webhook secret is set and when Razorpay's last signed message reached us, and lists any booking whose payment page was opened but whose payment is not recorded. **Check these with Razorpay now** records any payment Razorpay already holds and tells the host and parent. No key or secret is ever shown.
   - **Self-healing:** every hour the job asks Razorpay about each unrecorded checkout (not only after a day), so a payment held at Razorpay but missed by the app is recorded within the hour once the keys work. A checkout with no payment is still cancelled after 24 hours.
   - **Where did a held payment go?** A payment Razorpay shows as "Authorized" is a hold on the payer's money, not yet taken. If we never capture it, Razorpay returns it to the payer automatically when the capture window ends (set to 48 hours on every order). Nothing is lost; the booking just isn't confirmed until the payment is recorded.
9. **Manual capture, finished (2026-12-13).** Fursday keeps Manual capture: the parent's payment is a hold until the host accepts.
   - **Hold length:** every order asks Razorpay to keep the hold for 48 hours (`HOLD_HOURS`). The host has 24 hours to answer, so a normal accept always finds the hold alive.
   - **Declined or unanswered request:** nothing is charged. Razorpay cannot be told to release an authorised payment early, so it returns it by itself. The parent is told the date (paid time plus 48 hours) and that the bank can take 5 to 7 working days after that to show it. (Capturing and then refunding would be faster for the parent but the gateway fee is not returned, so it is not used.)
   - **Host accepts after the hold ended:** nothing is taken. The booking's payment goes back to "Hold released", the ledger shows "Hold ended before the host accepted", the parent is emailed to pay again, and the host sees "The parent's payment hold has ended, so this cannot be accepted yet". When the parent pays again the host gets a new "paid request". The hourly job handles an already-accepted booking the same way.
10. **Host confirms the payout arrived (2026-12-11; migration 061).** After an admin presses Mark paid, the host's Earnings page asks **Did your payout arrive?** with **Received** and **Not received**. Not received alerts every admin (emailed, and a critical Needs-attention item) and Admin → Payouts lists it under "Host says the money did not arrive" with **Paid again**. If the host does not answer, the hourly job asks once after 24 hours and tells the admins once after 48 hours. Only payouts paid on or after 2026-12-11 are chased.

## 17. Pilot payment mode: pay the host directly (use this until a gateway says yes)
Today real parents never reach checkout. The booking is saved, nothing is charged, and the screen says *"Your host will confirm how to pay."*
1. Parent books; host accepts; the host tells the parent how to pay (UPI or cash). The host's UPI ID is on their profile.
2. After the job, an admin records the payment: Admin → Payouts → **Not collected** → **Record payment**.
3. The host's Earnings screen shows **"Not paid through Fursday"** for that job.
4. Terms, Help and the Refund page say that Fursday does not hold or refund a payment made directly to a host, and helps mediate (updated 2026-12-08).
- **The Pay button is switched by Admin → Settings → Online payment** (default off). Off: the parent's accepted booking says "Pay Rs.X to the host directly (UPI or cash) when you meet. Nothing is charged in the app" and shows no Pay button. On: the Pay button shows. Turn it on only after a gateway is live, or to test checkout with a test account; the server still decides who gets a real checkout.
- **What is lost:** no hold, no automatic refund, no enforced cancellation tiers. Reviews, the start code and photo reports carry the trust.
- **Open owner decision:** how Fursday gets its commission on directly paid bookings. For the pilot the Founding rates (0% for the first 10 hosts, 5% for the next 10, for 3 months) make this small. The Terms say Fursday will tell hosts beforehand how it is settled.
- **Launch gate G2** ("a real Rs.10 booking") becomes "one real booking paid host-direct and recorded in Payouts" while there is no gateway.

## 18. Payment gateway plan and next steps
**Payment gate (2026-12-10):** Gate added 2026-12-10: `checkoutKeys` (api/payments) now gives a checkout only to admins and @example.com accounts, or to everyone when live keys exist AND `app_settings.online_payments` is on. Before this, live keys served every parent at booking time whatever the switch said. `useOnlinePayments` returns true for admins, so an admin account sees the Pay button with the switch off (admin@fursday.in can test the real flow while real parents still see the direct-pay card). Owner added the live keys and webhook (steps A to E) the same day; Razorpay capture is Manual, 2 days.

**Update 2026-12-10: Razorpay granted API keys for app.fursday.in** (the dashboard shows the website step done and the payment gateway step Live). Next: generate the live key, add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in Vercel, create the live webhook (`https://app.fursday.in/api/razorpay-webhook`, six events, new `RAZORPAY_WEBHOOK_SECRET`), set Payment Capture to Manual, redeploy, then one real Rs.10 booking by card and by UPI. Keep the Online payment switch OFF until that passes, because live keys serve every parent. The history below is why we planned alternatives and stays as the fallback.
Razorpay rejected the website on 2026-12-08: a "platform connecting dog owners with hosts" is outside its supported categories. The decision (full detail in `marketing/PAYMENT_GATEWAY_PLAN.md`):
- Fursday is the **merchant of record**: parents pay Fursday, Fursday pays hosts from its own account. So we need a **plain payment gateway account, not a split or marketplace product** (split products need Rs.40 lakh turnover).
- Order: **Cashfree** first, then **Zoho Payments**, **PayU**, **Easebuzz**, plus the **Razorpay appeal** as a plain-gateway request. First written yes wins (category, sole-proprietor entity, authorise then capture, fees, test keys); 7-day limit. Never reword the business to slip past a review.
- **The razorpay.me link:** it works today, but until Razorpay answers in writing (the appeal asks), take no real parent money through it. It is receive-only: no API or webhook, so the app cannot match a payment to a booking, and there is no hold, capture or automatic refund. Host payouts would be manual, parents see Leela's personal name, and Razorpay could hold or freeze the account given the category rejection. A "Pay via link" mode (parent pays, taps "I've paid" with the payment ID or UTR, admin confirms in Payouts → Record payment) is possible but **not built**.
- **Razorpay's reply (2026-12-09, ticket #22305290):** this category is not supported for Individual accounts; switch to a registered account or create a new one. Not an approval. For a Sole Proprietorship Razorpay asks for any two of Udyam certificate, GST, Shop and Establishment, IEC or a postpaid mobile bill, plus the proprietor's PAN, address proof of the same person, and a bank account. Next step: reply on the ticket asking whether the existing account can be converted and whether the category is approved for a proprietorship, before opening a new account.
- **Razorpay's second reply (2026-12-09, ticket #22308646):** the existing account can be converted to Sole Proprietorship with the same Merchant ID, and the razorpay.me page may keep being used for bookings during this period. They need Udyam (we have it) plus one utility bill (electricity, internet or postpaid mobile). They did not say the category will be approved after the conversion: ask for that in writing.

| # | Step | Who |
|---|---|---|
| 1 | **Udyam registration done 2026-12-09** for Leela Mathur (Micro, Services; number in section 1). Still to do: a bank account in her name, and a second business proof (ask Cashfree whether Udyam alone is enough) | Owner |
| 2 | Send the Razorpay appeal (Dashboard → Help and Support → Contact Us; text ready in the plan, section 5a, with your Merchant ID and submission date filled in); open Cashfree and Zoho accounts; send the eligibility email to PayU and Easebuzz (texts in the plan, sections 5a and 5b) | Owner |
| 3 | Ask Neha the GST, TDS and money-holding questions | Owner |
| 4 | Pick the first gateway that says yes in writing | Owner and Claude |
| 5 | Build the gateway behind one setting: create order, verify, capture, void or refund, webhook. If it cannot hold then capture, charge at booking and refund in full on decline | Claude |
| 6 | One real Rs.10 booking end to end, webhook secret in Vercel, reconcile in Admin → Ledger | Both |
| 7 | If every gateway refuses: UPI collection by Fursday with an admin check of the UTR, or Fursday collects only its own fee | Owner and Claude |

Nothing is built until a gateway says yes.

---

# Part E. People, growth and rewards

## 19. Referrals (Rs.100 each)
A member shares their code (Account → Refer and earn). A new member enters it and gets a Rs.100 single-use code that checkout applies by itself. When that new member's first booking is completed, the friend gets their own Rs.100 code. Amounts are `referral_signup_rs` and `referral_reward_rs` in Admin → Settings. Only people with no booking yet can use a code. Needs migration 049. Known gap: a second email address can still claim a welcome credit.

## 20. Onboarding reminder emails
Three emails, about a day apart, from hello@fursday.in to anyone who started signing up and stopped (parents who never added a name, hosts left on draft). Sent by the hourly job. Stops when they finish, switch emails off, or after the third. Skips test accounts and admins.

### Weekly message to hosts and rebook nudge to parents
- **Hosts:** once a week (10:00 to 19:59 IST) a host with something waiting gets one message in the bell and by email: an unfinished application, changes our team asked for, booking requests nobody answered, or a payout not yet confirmed. Nothing waiting, no message. It stops after 8.
- **Parents:** one week after a finished booking, a "Book {host} again?" message that opens the booking for the same host in one tap. Not sent if they already booked that host again, and at most one every 14 days.

### Where people come from (the Growth page)
Give every link you post its own tag: `app.fursday.in/?src=wa-society-dlfphase3`. Whatever tag a person opens first is saved on their account at signup, together with their answer to "How did you hear about Fursday?". Admin, Growth shows, for 7, 30 or 90 days: how many opened the app, looked at a host, sent a request, opened checkout, paid and were accepted; how fast hosts answer; which tag brought whom; why parents picked their host; how many families booked again. People on the team (admins, family, test accounts) are left out: add family and friends under "Team accounts" on that page. A host's own link (Jobs screen, "Bring your own families") is tagged `host-<name>`. The public page `app.fursday.in/new-year-boarding` (31 Dec to 2 Jan) opens Explore on boarding for those dates; use `?src=` on the link you share. Needs migration 065.

The table "Against the pass and kill lines" lists H1 to H13 with the live number, the pass line, the kill line and a reading (Pass, Kill or Keep testing). Under 100 people the reading is a range, and a verdict is shown only when the whole range is past a line. Lower is better for leakage (H10) and cost per family (H13). Type what you spent on a tag in the Spend (Rs) box in the Sources table and the page shows the cost per paying family. The two survey lines (H1, H8) show no verdict; backup cover (H11) cannot be tested yet.

### Signing in with a password (optional)
The emailed code is the default. In Account, "Password for sign-in (optional)" lets anyone set a password (8 characters or more). The sign-in screen then shows "Have a password? Sign in with it"; "Forgot it? Use the email code instead" is the way back and also the way to reset. The admin site still needs the code plus the authenticator.

### Instagram and Facebook links (2026-12-26)
A small "Follow us" row with the Instagram icon (https://www.instagram.com/fursday4u/) shows on the sign-in screen, parent Home, host Jobs, Account and Help. The public pages (/terms, /privacy, /refund, /contact, /about, /delete-account, /new-year-boarding) carry an Instagram link in their footer row, and the footer of every email (alerts and welcome emails) says "Follow us on Instagram". The addresses live in one file, `src/socialLinks.js`; **Facebook is built but hidden until `FACEBOOK_URL` is filled in there** (the owner has no Facebook page address yet). After editing it, run `node scripts/build-legal-pages.js` and change `INSTAGRAM_URL` in `api/notify.js` if the Instagram address ever changes, then deploy.

## 21. Host badges and bonuses
Shown on the host's Earnings screen ("Your journey") and as badges on host cards.
| Step | When | Reward |
|---|---|---|
| Profile complete | Approved and phone verified | Badge, ranking tie-break, Rs.50 bonus (locked) |
| First job done, Loved by pets | First completed job, first 5-star review | Badge |
| Rising host | Rs.500 of bookings through Fursday | Badge, unlocks the locked bonus |
| Regular host | Rs.2,000 | Badge, Rs.50 |
| Trusted host | Rs.7,000, no open dispute, rating 4.3 or more once reviewed | Badge, Rs.100 |
| Star host | Rs.15,000 | Badge, Rs.150; you are told to feature them on Instagram |
"Bookings" means the host's own price before commission, tips excluded, for completed jobs whose payout is ready or paid. Bonuses expire after 120 days if not unlocked. Change the Rs.500 and 120 days in Admin → Settings → Host bonuses. Pay unlocked bonuses in Admin → Payouts → Bonuses to pay, then press Mark bonus paid. A bonus is a promotional credit, not a wallet: it cannot be withdrawn on its own. Needs migration 051.

## 22. Founding Hosts (timed commission)
Batch 1 is the first 10 hosts at 0%, batch 2 the next 10 at 5%, each for 3 months from the day an admin presses **Make Founding Host** (Admin → Hosts → open a host). The host's Earnings screen shows the rate and end date, then a note that the standard 15% applies. A host whose period ended still uses up their slot; **Remove Founding** frees it. Change slots, rates and months in Admin → Settings → Founding Hosts (applies to later grants). Each booking keeps the rate it was made with. Needs migration 052.

## 23. One phone number per account
No two accounts can share a phone number, however it is written. Settings, host signup and phone verification say "already used" before saving. Needs migration 050; it stops with a list if two accounts already share a number, so clear one first.

## 24. Promotions
Admin → Promotions creates codes (flat Rs. or percent, minimum amount, expiry, usage cap), shows one on the home banner, and warns when a discount exceeds the 15% commission. Codes are redeemed on the server, once per person. The launch promo script is `supabase/setup/2026-12-07_launch_promo.sql` (WELCOME100: Rs.40 off, minimum Rs.300, 100 uses, 60 days).

---

# Part F. Running the admin

## 25. Admin tabs at a glance
| Tab | What it is for |
|---|---|
| Overview | This week against last, job status, **Needs attention** list (no-shows, silent hosts, unpaid, payouts over 48 hours, disputes, applications) |
| Pending | New host applications with the checklist |
| Hosts | Every host: scorecard, commission, earnings, suspend, Founding, delete, message |
| Parents | Every parent: bookings, pets, block, delete, message |
| Bookings | Search, cancel with full refund, reassign host, admin notes |
| Payouts | Payouts by host, not-collected list, tips and bonuses to pay |
| Ledger | Money per booking, corrections, CSV |
| Disputes | Open, resolve with refund and notes |
| Promotions, Referrals | Codes and referral credits |
| Zones | Open or close areas, waitlist demand |
| Messages | Group, one person, sent messages with read receipts |
| Reports | GMV, revenue, refunds, cancellations, weekly table, CSV |
| People | Role filter, deletion requests (30-day deadline), make or remove admin, delete test accounts |
| Insights → Feedback | Triage the feedback tab |
| Settings | Support phone, Founding tiers, bonuses, referral amounts, **Email check** |
| Audit logs | Everything admins did |

## 26. Making admins and recovering access
There is no in-app way to make the first admin: set `is_admin` for the email in the SQL Editor. After that, People → Make admin. Lost authenticator: `supabase/setup/admin_2fa_recovery.sql`. The admin site asks for the code only on a new browser, after Sign out, or after 14 days away.

## 27. Host approval checklist (Admin → Pending or Hosts)
1. A new host signs up and lands in **Pending**.
2. Open their card. The **Checklist** shows each item as done or missing. Required: profile photo, bio of 20+ characters, ID document (PAN, driving licence or voter ID; only the type and last four characters are kept), UPI ID, a priced service, base area. Optional: phone verified, headline, experience, languages, home details and photos (boarding hosts).
3. **Approve** stays disabled until all required items are done.
4. If something is missing, click **Request missing items**. The host gets an in-app alert and an email, sees the reason on Edit Profile, and the status becomes **Needs changes**.
5. When the host fixes it and resubmits, review again and approve.
6. In **Hosts**, the "Missing required details" filter lists every host with gaps.
**KYC review (Admin, Hosts, host drawer, Review KYC):** the photos open through 60-second links. Tick four checks (name matches, face matches, ID not expired and not a screen photo, type and last four match), then Approve KYC or Ask for another try (a reason of at least 10 characters, shown to the host). Approve (go live) stays disabled until KYC is approved. For boarding hosts you can also press **Mark home photos reviewed** after checking their photos or visiting, and the blue tick is **Give Fursday Verified** after a visit; each needs a short note.

## 28. Hosts and Parents tables
**Hosts** shows type and area, status, checks (phone, ID, UPI), services and prices, earned (host share after commission), commission now, open requests, last job, joined, Done, Rating, Accepts, Cancels and Flags. **Parents** shows phone verified, pets, bookings, completed, cancelled, booked value, open bookings, last booking and joined. Open a row for contact details, pets, recent bookings and admin history. Buttons: **Message**, **Block / Unblock** (needs a reason; migration 044) and **Delete account** (migration 042; refuses admins, yourself and accounts with live charged bookings). Booking numbers use the latest 500 bookings.

## 29. Messages (Admin → Messages)
**Group message** to all hosts, all parents or everyone (optionally one city). **One person** finds someone and sends a message that lands in their bell and banner and, by their settings, as an email and phone alert; you see what was delivered. **Sent messages** lists receipts: In app, Email, Phone alert, and Not read yet or Read (time).

---

# Part G. Apps, domain and email

## 30. Mobile apps (iOS and Android)
- **App icon (locked):** a glossy navy paw on a saffron, white and green wash. Source `design/app-icon/fursday-icon-navy-confirmed.svg`; flattened `design/app-icon/fursday-icon-FINAL-1024.png`. iOS has it; Android launcher icons are still to do (decide on an adaptive icon split).
- **Rebuild for a device:** `npm run build`, then `npx cap sync ios`, then `cd ios/App && LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install`, then open `App.xcworkspace` (not `.xcodeproj`) in Xcode and Run. Always re-sync after any change the owner will test natively, or the phone shows an old build.
- **Xcode sandbox error** (`Sandbox: bash deny(1) file-read-data`): set **User Script Sandboxing** to **No** (App target → Build Settings), for Debug and Release. It has reverted once; check it first.
- **Android:** needs JDK 21 and the Android SDK. `$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot"; $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"; cd android; .\gradlew.bat assembleDebug`. The release keystore is in `android/keystore/`: back it up outside the folder.
- Camera uses `@capacitor/camera`; Android back button, share and push are wired. Pushes need Firebase files and an APNs key (not done).
- A web deploy does **not** update installed phone apps; native builds bundle their own copy of the web app.
- **Store rules and the places Fursday can fail** (reviewer sign-in, report and block, deletion page, web-wrapper risk, account owner): section 45.

## 31. Domain, DNS and the three sites
`fursday.in` is registered at GoDaddy (auto-renew OFF; turn it on). `fursday.in` and `www` point to the marketing project. `app` is a CNAME to Vercel for the customer app. `admin.fursday.in` is parked; the admin site lives at `fursday-admin.vercel.app`. Records for Resend (sending) and Zoho (receiving) sit on the root and subdomains: if DNS ever moves, recreate every record or mail breaks. The customer app redirects `fursday.vercel.app` pages to `app.fursday.in`; `/api/*` answers on both.

## 32. Mailboxes (Zoho Mail, free plan)
Sign in at https://mail.zoho.in with the full address: `admin@` (super administrator), `support@` (support, grievance contact, reply-to), `hello@` (app emails sender) and `grievance@`. Passwords are in `marketing/PRIVATE_LOGINS.md`, never in git. Zoho DNS records (3 MX, SPF, DKIM) are at GoDaddy.

---

# Part H. Legal, tax and public pages

## 33. Public pages
`app.fursday.in/terms`, `/privacy`, `/refund`, `/contact`, `/about`. Built by `node scripts/build-legal-pages.js` from the in-app legal text (`TermsAndConditions.js`, `PrivacyPolicy.js`). Re-run it after editing either file, then deploy. The Contact page still needs a public phone or WhatsApp number, and the Grievance Officer name is a placeholder ("Neha") until a full name is set.

## 34. Host ID, not Aadhaar (2026-12-08)
After the 2018 Puttaswamy ruling private firms should not collect Aadhaar numbers, and a typed number verified nothing. Hosts now give a PAN, driving licence or voter ID. The host types the full number; only `{id_type, id_last4}` is sent and stored (`sitter_pii`). Old column and flag names stay; `aadhaar_verified` now means "ID details reviewed and approved". Migration 053 erased stored Aadhaar numbers, keeping the last four digits. Not built: real verification (a KYC provider), parent ID. **TDS filing needs a host's full PAN:** if a host nears the limit, collect it then, in a separate protected step.

## 35. Lawyer and CA: status
| Who | Role | Status |
|---|---|---|
| **Gunjan Pathak** | Lawyer; first answers by WhatsApp | Answered (verbal): no RBI approval needed; no GST until Rs.20 lakh turnover; TDS above Rs.30,000; hosts are not gig workers; sole proprietorship is fine to start. Fees: ask Neha |
| **Neha Pathak** | Lawyer and Chartered Accountant at Gunjan's firm | Email sent by the owner from Gmail on 2026-12-08. Waiting for her reply, fee and timeline. Her address is kept out of this public repo |

- The email is `marketing/LEGAL_EMAIL_NEHA_PATHAK.md`. It asks her to review the Terms and Privacy Policy (including the data protection law), draft a Host Agreement and the injury clause, advise on GST, TDS and income tax, and say whether she can take on filings and books.
- **Her open questions:** seller or intermediary; the claims we make ("reviewed", "ID checked", "held safely"); whether referral credits and host bonuses count as a prepaid wallet; home-boarding licences; GST turnover basis (full booking value or commission) and rate; TDS section (194-O or 194C), limit per payment or per year, and consent wording to collect a full PAN later; how the sole proprietor books money held for hosts; a written note that no RBI approval is needed.
- **Not answered by Gunjan:** the GST turnover basis and the TDS per-payment or per-year question. No written advice yet.
- **Direct-payment wording** in Terms, Help and Refund was added 2026-12-08; she should review it.

## 36. Privacy and data
Phone and email are private: the `users` table exposes only public columns, and contact details come through `get_user_contact()` for the person, an admin or a booking counterpart. Sensitive host data (ID type and last four, UPI) sits in `sitter_pii`. Sitter locations are stored only as a locality centre, never a raw GPS fix. Account deletion is requested in Settings and processed within 30 days (admin queue in People). Payment records the law requires are kept.

---

# Part I. Launch and growth

## 37. Instagram growth
Account `fursday4u` (Creator, support@fursday.in). Records in `instagram-growth/`: **read `STRATEGY.md` first** (standing guardrails: geography focus, no cold DMs, follow pace of 5 per cycle, no branding yet), then `PERFORMANCE_TRACKER.md`, `DECISION_LOG.md`, `CONTENT_CALENDAR.md`. The diagnosis: 21+ follows and no follow-backs, so the lever is Reels and engagement, not follows. The Reel pipeline (Pexels clip, ffmpeg, a text PNG overlay) is in `instagram-growth/tools/`. Open: Meta Business Suite needs a linked Facebook account, which is an owner decision. Flyers and booklets are in `marketing/flyers/`.

## 38. Launch plan
Full plan: `marketing/LAUNCH_PLAN.md`. Hosts first, in **one** area, then invite-only parents, then public.
| Gate | Needed to start | Measure |
|---|---|---|
| G0 Ready | Phase 1 | Every Phase 0 checklist item ticked |
| G1 Enough hosts | Phase 2 (parents) | 10 to 15 approved hosts with complete profiles, at least 3 walking and 3 boarding or daycare |
| G2 It works with real money | Phase 2 | One real Rs.10 booking paid, accepted, completed and refunded (or host-direct and recorded while there is no gateway) |
| G3 Parents booking | Phase 3 (public) | 20 first bookings done, cancellations under 15%, no open complaint |

Phase 0 checklist (owner): migrations 049 to 052 and the promo script, payment gateway, Supabase email template and limits, Twilio phone verification, delete test accounts, public contact phone, Grievance Officer name, GoDaddy auto-renew, Android keystore backup.

---

# Part J. Working on the project

## 39. Day-to-day tasks
| Task | How |
|---|---|
| Deploy the customer app | `git push origin master`, then `npx vercel deploy --prod --yes`. If `vercel --prod` says "Not authorized", use `vercel deploy --prod --yes`; `vercel whoami` should say `nikhilmathur-4671` |
| Deploy the admin site | `npm run deploy:admin` |
| Run a migration | Supabase → SQL Editor, paste the file, Run |
| Run the tests | `CI=true npx react-scripts test --watchAll=false` (about 160 seconds, 806 tests). Never run two Jest runs at once on this drive |
| Check the build before committing | `npm run build` (tests passing does not mean the build passes) |
| Check a sign-in email | Resend → Emails (Delivered or Bounced) |
| Check the money job | Admin → Overview → job status |
| Make someone an admin | People → Make admin (needs an existing admin) |
| Delete test accounts | Admin → People → Delete all test accounts |
| Rebuild the public legal pages | `node scripts/build-legal-pages.js`, then deploy |
| Refresh this manual's designed version | `node scripts/build-manual.js` |
| Mac session after code changes | `npm run build`, `npx cap sync ios`, `pod install`, run in Xcode |

## 40. When something breaks
| Symptom | Likely cause and fix |
|---|---|
| Xcode: `Sandbox: bash deny(1)` | User Script Sandboxing must be **No** |
| Phone shows raw keys like `explore_filterAll` or old behaviour | Stale bundled web build: `npm run build`, `npx cap sync ios` |
| Sweep returns 401 "Session expired" | `CRON_SECRET` differs between Vercel, GitHub and Supabase Vault; make all three match and redeploy |
| No sign-in code arrives | Resend log; typo in the address; new users need `{{ .Token }}` in the Confirm sign up template; Supabase email rate limit |
| "Asked for the code every time" | The browser is clearing site data; nothing to fix in the app |
| `vercel --prod` "Not authorized" | Use `vercel deploy --prod --yes` |
| Saving the host ID fails | Migration 053 not run |
| Admin shows "Finish: not checked" on every job | Migration 054 not run, or the host finished without the code |
| Migration 050 stops with a list | Two accounts share a phone number; clear one (`update users set phone = null where id = ...`) |
| Money row flagged in the Ledger | Open the drawer, read the payment history; fix with an admin correction and a reason |
| Lost authenticator | `supabase/setup/admin_2fa_recovery.sql` |
| Tests time out under load | Run them one at a time; `admin-trust` S7 times out only under full load |
| Android build: `invalid source release: 21` | JAVA_HOME must point at JDK 21 |
| Admin edit "not saved" | Row security refused it; migrations 043 and 044 must be run |

## 41. Rules the team follows
1. Read `CLAUDE.md` first, every session; update it and this manual after every major change, then commit.
2. Never write passwords, keys or third-party contact details in any file (the repo is public).
3. After a verified batch: commit, `git push origin master`, deploy both sites.
4. Every new table has RLS; every new string is in English and Hindi; no emoji icons; use the `color.*` tokens (`src/ui/DESIGN.md`).
5. For every development effort, publish a % progress tracker.
6. No city names hardcoded outside `CITY_CONFIG`; no dead code; no premature abstractions.

## 42. Key decisions (newest first)
| Date | Decision |
|---|---|
| 2027-01-01 | Push alerts work on the website through the browser's own Web Push (no Firebase account needed): people turn them on in Account, one row per browser, the server sends with VAPID keys, tapping an alert opens the right screen. iPhone needs Fursday on the Home Screen first. Firebase stays for the store apps. Migration 069 run, VAPID keys set in Vercel and deployed the same day; still to try on a real phone |
| 2026-12-31 | Booking, payment and chat have a computer layout: the booking form has a summary beside it (host, choices, price, total), payment has a sticky Pay panel, chat sits in a centred panel and pop-up sheets open as centred dialogs; phones are unchanged. The host go-live list is now exactly seven items: profile photo, phone number, ID details, KYC approved, UPI ID, one priced service, base area (the bio is optional; the phone is a number on file, not an OTP-verified one) |
| 2026-12-31 | The Home and host Jobs pet strip also keeps changing while the page stays open: every 10 to 21 seconds the scene lifts away and fades, the next rises in, inside a fixed-height stage so nothing moves below it |
| 2026-12-31 | Home pet strip: on every refresh a random scene (a dog dragging its person, napping on the sofa, by the fireplace, beside the heater, or a short real clip) on parent Home and host Jobs; drawn dogs got a real silhouette and shading; paw trails bolder; hosts get a one-tap "Switch to pet parent view" card on Jobs and a top-bar link on computers |
| 2026-12-31 | Home paw trails v2: dog, cat, puppy and big-dog prints in seven colours and different sizes, kept behind the text; the visitor pet-matcher heading now reads "For your pet, see if we have" with the last words changing (a host, a walker, a daycare, a stay); Indian dog photos on the Home service tiles; STORE_RELEASE.md hand-off for Android and Apple |
| 2026-12-30 | The website layout went live on app.fursday.in (branch merged into master, deployed on the owner's yes). fursday.in itself still serves the old site until the owner repoints it |
| 2026-12-28 | The website is the same React app with a computer layout (top bar at 960px and wider), not a separate site: one database, one theme, one set of translations; fursday.in switches to it only on the owner's go-ahead |
| 2026-12-27 | Trust card is named "Checked by Fursday" (not "Trust Passport"); the old "Background checked" line was removed because no such check exists; in-app guides are called "Care guides" and live on Home, Settings and Help, not a fifth tab |
| 2026-12-27 | Host KYC replaces the typed ID as the go-live gate: ID photo and selfie compared by hand, photos deleted after the decision |
| 2026-12-16 | Markup pricing: hosts keep exactly what they quote, parents pay +15% on top (built behind an Admin switch, off until migration 062 is run and online payment is live; a promo comes off the parent's total, never the host's price) |
| 2026-12-15 | Parent Home gets random paw trails walking across the screen (owner picked skin 11 of 14 previews; loading screen unchanged) |
| 2026-12-16 | Paw trails made fainter and added to the host Jobs screen (forest green there) |
| 2026-12-18 | Parents see one all-in price (host price plus Fursday's fee folded in, no separate fee line anywhere); wording rule: never "dog" or "kutta", say the pet's name or "your baby" (sweep of old copy not done yet) |
| 2026-12-19 | Fursday Verified blue tick: only an admin can give it (Admin, Hosts, drawer) after visiting the host or home, with a written note kept in the admin history; parents see a small blue tick beside the name on Home, Explore and the profile. Migration 063 run on production |
| 2026-12-20 | Growth measurement: link tags, team flag, Admin Growth funnel, rebook nudge after a week, weekly message to hosts with something waiting, host family link, New Year boarding page (migration 065 run on prod 2026-12-20); hourly job bug fixed (notifications has sent_at, not created_at) |
| 2026-12-19 | Android release build works again with JDK 21, but only from a local copy (Synology placeholder files break Gradle inside the synced folder); signed .aab and .apk built, versionCode still 1 |
| 2026-12-20 | A promo can never lose money: a code is cut down to what Fursday earns on the booking less the gateway cost (migration 064, live); default host prices shown at signup are 25% lower (hosts can raise them) |
| 2026-12-08 | Added a subtle care level, a start-tour option and Refer & earn entry points for both parents and hosts |
| 2026-12-08 | Razorpay rejected the website. Plan: plain gateway, Fursday is merchant of record; pilot with direct payment; Terms, Help and Refund reworded |
| 2026-12-08 | Hosts give PAN, licence or voter ID; only type and last four kept. Lawyer's first answers recorded; Neha Pathak (lawyer and CA) emailed |
| 2026-12-07 | Referral credits are real promo codes; onboarding reminder emails; one phone per account; host milestones and bonuses; Founding tiers 10 at 0% and 10 at 5%; launch plan |
| 2026-12-03 | Admin 2FA on; test tools removed; super admin; hourly job moved to Supabase pg_cron |
| 2026-11-30 | Customer app moved to `app.fursday.in`; Zoho mailboxes live; Razorpay account in Leela Mathur's name |
| 2026-11-28 | "Host" and "walker" wording; end-to-end test suites |
| 2026-11-26 | Design A redesign; Delhi NCR and Pune only; phase plan (Phase 0 prepare, Phase 1 before launch) |
| 2026-11-25 | App icon locked; admin became its own website; "keep deploying, git push, update docs" workflow |

## 43. Glossary
| Word | Meaning |
|---|---|
| Host | A person offering pet care (code: `sitter`) |
| Walker | A host doing walks |
| Founding Host | An early host with a lower commission for 3 months |
| Authorise and capture | Holding money on a card, then taking it when the host accepts |
| On hold, ready, paid | The payout stages of a host's share |
| Ledger | Admin's per-booking money record |
| Sweep | The hourly server job (reminders, expiries, payouts, alerts) |
| RLS | Row-level security: the database rule that decides who can read or write each row |
| Merchant of record | The business that sells to the customer and holds the money (Fursday) |
| DPDP Act | India's Digital Personal Data Protection Act, 2023 |

## 44. Where the other documents are
| File | What it holds |
|---|---|
| `CLAUDE.md` | The shared rulebook and the dated history of every decision |
| `OWNER_GUIDE.md` | Owner steps that are not code |
| `marketing/PAYMENT_GATEWAY_PLAN.md` | Gateway decision, appeal and eligibility emails |
| `marketing/LEGAL_EMAIL_NEHA_PATHAK.md` | The email sent to the lawyer and CA |
| `marketing/LAUNCH_PLAN.md` | Launch phases, gates and checklist |
| `RAZORPAY_PLAN.md` | The earlier Razorpay build plan (now on hold) |
| `E2E_SCENARIOS.md`, `TEST_SCENARIOS.md` | Test scenario lists |
| `src/ui/DESIGN.md` | Design rules for every screen |
| `DATABASE_MIGRATIONS.md` | Older migration history |
| `instagram-growth/` | Instagram strategy, tracker, calendar, Reel tools |
| `marketing/flyers/`, `marketing/*.pdf` | Flyers and booklets |
| `marketing/mindmap/fursday-system-mindmap.html` (also `.svg`, `.png`, `.pdf`, `.md`) | The system mind map, in every format. Source is `fursday-system-mindmap.txt`; rebuild with `node scripts/build-mindmap.js` |
| `STORE_RELEASE.md` | Android and Apple release handoff: who does what (Windows Claude, Mac Claude, owner), build steps, still-to-fix list, release log |
| `marketing/hindi-transcript/` | Every Hindi sentence in the app, screen by screen (PDF to read, CSV with keys for corrections, HTML). Rebuild with `node scripts/export-hindi-transcript.js` after any Hindi copy change |

---

# Part K. App stores

## 45. Google Play and Apple App Store: the rules, and where Fursday can fail

*Release handoff (2026-12-31): the owner is setting up Google Play now and starts Apple next. The working steps for both, and which Claude instance does what (Apple runs on a Mac with its own instance), are in `STORE_RELEASE.md`; this section is the research behind them.*
Researched on 2026-12-10 from the official Google and Apple pages (links at the end). Stores change their rules often: re-read the linked pages the week you submit. Anything marked "unverified" could not be confirmed on an official page.

### What each store asks for
| Topic | Google Play | Apple App Store |
|---|---|---|
| Developer account | US$25 once. 18 or older. A government ID and a credit card in the legal name. A personal account must also verify a real Android device with the Play Console app. | US$99 a year (about Rs.8,700 by forum reports; Apple shows the rupee price only at enrollment). In India, enrollment is only through the Apple Developer app. A sole proprietor enrolls as an **individual**, and their personal legal name shows as the seller. An organization needs a D-U-N-S number and a legal entity: trade names are refused. |
| Testing before launch | A personal account created after 13 Nov 2023 must run a **closed test with at least 12 testers opted in for 14 days in a row** before it can ask for production. Production review usually takes 7 days or less. Organization accounts appear exempt by the wording (not stated outright) but need a D-U-N-S number (up to 30 days). | No required test period. TestFlight external testing sends the first build to Beta App Review. |
| Build rules | New apps and updates must target **Android 16 (API 36)** from 31 Aug 2026. Fursday is already on 36. Upload an Android App Bundle (.aab) and accept Play App Signing. From 1 Feb 2027, updates must support 16 KB memory pages (matters for native plugins). | Uploads need **Xcode 26 / iOS 26 SDK** since 28 Apr 2026. The next step is the iOS 27 SDK in April 2027. Capacitor 8 targets iOS 15. |
| Privacy policy | Required, in the Console and inside the app. Public URL, not a PDF. Names the developer, the data collected, who it is shared with, how long it is kept and how to delete it. | Required in App Store Connect and inside the app, covering the same points. |
| Data forms | **Data safety form** (also asks how users can request deletion). A mismatch with real behaviour can block updates or remove the app. | **App Privacy details** ("nutrition label"). Include what third-party tools collect (Supabase, Resend, Razorpay, Firebase, Twilio). |
| Account deletion | An in-app way to request deletion **and a public web page** where a person can request it without opening the app. The page loads without error and shows the app or developer name. | Deletion must be possible **in the app** (5.1.1(v)). Deactivating is not enough. A manual process is fine if you say how long it takes and confirm when done. Do not make people phone or email. |
| User-generated content | Accept terms before posting. Define and ban objectionable content. Ongoing moderation. An **in-app way to report and to block** users, especially where there is one-to-one messaging. | **1.2:** filter objectionable content, a report button with timely replies, **block abusive users**, and published contact details. |
| Payments | Play Billing is **not** required for physical services or person-to-person payments. | **3.1.3(e):** services used outside the app can use other payment methods. No in-app purchase needed. |
| Permissions | Photo and video access (`READ_MEDIA_IMAGES`) is for gallery-style apps only. Others use the system photo picker. Ask for the least location needed, foreground only. | Clear purpose strings. Offer another way if location is refused (5.1.1(iv)). Push must not be required, and promotional push needs an opt-in (4.5.4). |
| Reviewer sign-in | App content → **App access**: give working credentials (up to 5 sets) and an "Any other instructions" box for OTP or MFA. | **2.1(a):** a working demo account. If sign-in needs a code, put it in the Review Notes. Otherwise a call may be needed, usually 3 to 5 business days. A fixed code being accepted is not stated. A built-in demo mode needs Apple's approval first. |
| Sign in with Apple | Not applicable. | Required only if you offer Google, Facebook or similar login. Email-code login on your own backend is exempt. Adding Google login later would trigger it. |
| Website wrappers | Apps whose main purpose is a webview of a website are not allowed. "Limited functionality" apps are refused. | **4.2:** must be more than a repackaged website. Real native features and explanatory review notes help. |
| Listing | Icon 512x512 PNG. Feature graphic 1024x500. 2 to 8 phone screenshots. Name 30, short description 80, full description 4,000 characters. Content rating questionnaire. **Financial features declaration** is mandatory (even to say "none"). Trader status declaration. | Name 30, subtitle 30, description 4,000, keywords 100 bytes. Screenshots for the 6.1" and 6.9" iPhone classes, plus iPad if the app runs on iPad. Support URL with real contact details. Age rating questions (new in 2026). Export compliance. Privacy manifest. EU trader status declaration. |
| Review time | Production access review: usually 7 days or less. | Half of reviews in under 24 hours, 90% in under 48. New or sensitive apps can take longer. |

### Where Fursday can fail
**Critical (likely rejection or a blocked launch)**
- **1. Reviewers cannot sign in.** Sign-in is an emailed code only, and neither store's reviewer can read our inbox. Both stores need a working demo login. *Built 2026-12-10:* the sign-in screen has a small "App review or test account? Sign in with a password" link. The owner creates two reviewer accounts in Supabase (Authentication, Users, Add user, with a password and auto-confirm), completes their profiles in the app and approves the host in Admin, then gives the email and password to Google (App content, App access) and Apple (Review Notes). Fix: one or two reviewer accounts (a parent and a host) that sign in without an emailed code (for example a password sign-in checked on the server for a short allowlist of demo emails), a demo pet and booking in each, and the details in each store's notes.
- **2. No report or block between people, and no content filter.** Today a parent can report a host and a host can file a complaint, and admins can block people, but chat, reviews and profiles have no in-app **Report** or **Block** for users, no filter for abusive text, and no "I accept the terms" step before posting. Both stores require report and block for apps with chat and reviews (Apple 1.2, Google UGC policy). *Built 2026-12-10 (needs migration 056):* Report and Block on chats, reviews and host profiles, Account, Blocked people, a word filter on chat, reviews and parent notes, Terms section 9 (community rules, 24-hour review), and Admin, Safety reports. Fix: Report and Block on chat, reviews and profiles, a blocked-users list honoured by chat and booking, a basic word filter, and terms acceptance at sign-up.
- **3. No public web page for account deletion.** Google needs a URL; the in-app request (30 days, email when done) already exists and meets Apple. *Built 2026-12-10:* `app.fursday.in/delete-account` (generated by `scripts/build-legal-pages.js`, linked in the footer of every public page). Paste that URL into the Play Console deletion field. Fix: a public `app.fursday.in/delete-account` page that says "Fursday" as on the listing, explains the 30-day process and what is kept for law, and lets someone ask by email without opening the app.
- **4. Thin web wrapper (Apple 4.2, Google webview policy).** The app is the website inside a native shell. Native parts today: camera and photo picker, location, share. Push is **not** working (no Firebase key, no iOS push entitlement). Fix: finish push, keep the native features, and explain in the review notes what the app does that the website does not.
- **5. Account owner.** Fursday is Leela Mathur's sole proprietorship. Apple enrolls a sole proprietor as an individual and shows the legal name; Google personal accounts need that person's ID, card and a real Android device. The owner must decide whose name goes on both stores (consistent with Razorpay, Udyam and the Terms: Leela Mathur). Google also adds **at least two weeks** for the 12-tester closed test.

**High (fix before submitting)**
- **6. Android launcher icon is still the Capacitor default** (CLAUDE.md lists this as not done). The 512 px Play listing icon is a separate file.
- **7. `READ_MEDIA_IMAGES` is in the Android manifest.** Remove it and use the photo picker, or Google will ask you to justify it.
- **8. No public phone number.** Apple's support URL should show real contact details, including a phone number if local law needs one. Our Contact page has an email and city only.
- **9. iPad.** The iOS project supports iPad, so iPad screenshots are needed and the layouts must look right. Either switch iPad off or test it.
- **10. Privacy manifest and export answers.** There is no app-level `PrivacyInfo.xcprivacy`. Check the Capacitor pods' manifests at the first upload, and set `ITSAppUsesNonExemptEncryption` to NO (HTTPS only).
- **11. Privacy answers must match the real app:** name, email, phone, address area, precise location, photos, chat messages, push token, payment records; sent to Supabase, Resend, Razorpay, Firebase and Twilio. A mismatch can remove the app.
- **12. Trust claims.** "Reviewed", "ID checked", "held safely" must be true as written (Google's misleading-claims rule, Apple 2.3). We already softened "verified" to "ID reviewed".
- **13. Financial features declaration (Google).** Referral credits and host bonuses may count as "Rewards/points/incentives", and held payments need an honest answer. Ask Neha Pathak to review.
- **14. Push promises.** Do not say push works in the listing until it does (Apple 4.5.4).
- **15. Age rating (Apple).** New questions apply in 2026. The SOS "send my GPS on WhatsApp" feature probably counts as "Shared Location" (answer by 12 Jan 2027).

**Not a problem**
- Target API: already 36. No in-app purchase or Play Billing is needed for walks and stays. Sign in with Apple is not needed. App Tracking Transparency is not needed (no ad tracking). Visitors can browse without logging in.

### Suggested order
1. Decide whose name goes on both accounts, then create the accounts (Google first, because of the 14-day test).
2. Build fixes 1 to 3 and 6 to 8; add Firebase and the iOS push entitlement (4, 14).
3. Start the Google closed test with 12 real testers (hosts and parents you already know).
4. Upload to TestFlight, test on a real iPhone, then submit to Apple with the reviewer logins in the notes.
5. After 14 days, apply for Google production access.

### Unverified (could not be confirmed on an official page)
Apple's rupee fee. Whether Google exempts organization accounts in words. Whether Apple accepts a fixed code for reviewers. How strict 4.2 is for Capacitor apps in practice. The next Google target-API deadline after API 36. Whether Google's fine-location declaration applies to apps on API 36. Whether Google's tablet-screenshot minimum blocks publishing.

### Sources
Google: [closed testing](https://support.google.com/googleplay/android-developer/answer/14151465), [create a developer account](https://support.google.com/googleplay/android-developer/answer/6112435), [target API level](https://support.google.com/googleplay/android-developer/answer/11926878), [data safety](https://support.google.com/googleplay/android-developer/answer/10787469), [app content and app access](https://support.google.com/googleplay/android-developer/answer/9859455), [account deletion](https://support.google.com/googleplay/android-developer/answer/13327111), [user-generated content](https://support.google.com/googleplay/android-developer/answer/9876937), [payments](https://support.google.com/googleplay/android-developer/answer/10281818), [photo and video permissions](https://support.google.com/googleplay/android-developer/answer/14115180), [store listing assets](https://support.google.com/googleplay/android-developer/answer/9866151), [webviews and spam](https://support.google.com/googleplay/android-developer/answer/9899034).
Apple: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [upcoming requirements](https://developer.apple.com/news/upcoming-requirements/), [enrollment in India](https://developer.apple.com/support/enrollment/), [account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/), [app privacy details](https://developer.apple.com/app-store/app-privacy-details/), [screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/), [review status and times](https://developer.apple.com/help/app-review/after-submitting-for-review/review-status), [age ratings](https://developer.apple.com/help/app-store-connect/reference/age-ratings), [complete review (demo account and codes)](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review).

---

# Part L. Mind map
The same map as a picture is in `marketing/mindmap/`: `fursday-system-mindmap.html` (opens offline; click a box to open or close it), plus `.svg`, `.png`, `.pdf` and `.md`. To change it, edit `fursday-system-mindmap.txt` and run `node scripts/build-mindmap.js`. As text:

```mermaid
mindmap
  root((Fursday))
    Apps
      Customer app app.fursday.in
        Parent mode
        Parents see busy and paused hosts greyed, plus each host calendar
        Host mode
        Host blocks days or a range, or pauses bookings (needs migration 055)
        Care level, tour, Refer and earn on both home screens
        Website layout on computers (live on app.fursday.in 2026-12-30): top bar, landing page with real photos in the app theme, Find care side panel, host profile booking panel, two-column signed-in and host pages, web addresses /find /bookings /pets /account
        Booking, payment and chat on computers: booking summary beside the form, sticky Pay panel, centred chat panel, centred pop-up dialogs
        Install card on phones, Install app link in the computer top bar, or Stay on website
        First-screen intro for visitors: rotating line and Find, Meet, Book chips
        Home pet strip: a random dog scene on every refresh (walk with its person, sofa, fireplace, heater, real clip); also on host Jobs; keeps changing every 10 to 21 seconds with a fade and rise
        Host to parent switch: card on host Jobs and a link in the computer top bar
        Visitor Home: pet matcher (4 taps, real hosts that fit and why), example of the 4-digit start code
        No host found: admins alerted at most every 12 hours, the parent is told the team is working on it
        Why this host fits your pet, Best match sort, Get ready checklist, Care guides
      Admin site fursday-admin.vercel.app
        Authenticator is a switch (off for now, turn on before launch; migration 068)
        Hosts and Parents tables
        Growth page: funnel, link tags, spend per tag, H1-H13 pass/kill lines, team accounts, host reply time (migration 065)
        Fursday Verified blue tick: admin gives it after visiting a host (migration 063)
        Host KYC: ID photo and selfie compared by an admin, photos deleted after (migration 066)
        Host go-live list (all seven needed): profile photo, phone number, ID details, KYC approved, UPI ID, one priced service, base area
        Checked by Fursday card on every host profile; pet profile review (migration 067, run 2026-12-28)
        Host ID: PAN, licence or voter ID, last 4 only
        Messages to one person
      Marketing site fursday.in and www.fursday.in redirect to app.fursday.in (2026-12-30); the old orange site is retired (stale claims)
      Native iOS and Android via Capacitor
        Store rules: reviewer login, report and block, deletion page, 14-day Google test
        Release handoff in STORE_RELEASE.md: Android (owner setting up Play Console, built on Windows), Apple (Mac plus its own Claude instance, Xcode and upload)
    Backend
      Supabase
        Postgres and RLS
        Auth and sign-in codes
        Storage photos
        Realtime chat and alerts
        pg_cron hourly job
      Vercel functions api
        notify (email, browser push with VAPID keys, phone push with Firebase)
        payments actions incl. request-cancel, decide-cancel, check-payment
        hourly sweep also nudges admins on unanswered cancel requests and asks parents for a rating
        payments actions incl. request-reschedule, decide-reschedule, report-no-show, decide-no-show
        sweep nudges late starts and lapses stale move requests
        weekly message to hosts with something waiting
        razorpay-webhook
      Database guard 058: no booking for a paused host or a blocked day
      Database guard 059: full stay refused under a lock, paid bookings cannot be moved from chat
    Email
      Sign-in code
        Supabase Auth
        Resend SMTP noreply
      App emails
        Resend API hello
      Mailboxes
        Zoho Mail
    Money
      Pilot now: parent pays host directly
        Admin Settings: Online payment on/off, off hides the Pay button
        Udyam registered 2026-12-09 (Micro, Services), next: bank account, gateway emails
        Admin records payment in Payouts
        Commission on direct bookings is an open decision
      Razorpay
        Test keys now
        Live keys after review
        Rejected 8 Dec, appeal sent 9 Dec
        Reply 9 Dec: convert to proprietorship, same Merchant ID. 10 Dec: API keys granted for app.fursday.in; add live keys, then Rs.10 test
        Category approval after conversion not yet confirmed in writing
        razorpay.me link: no parent money until Razorpay answers
        Applying to Cashfree Zoho PayU Easebuzz
        Webhook
      Ledger and payouts
      Paid booking lifecycle 10 Dec
        Paid: host and parent told, progress strip, re-check payment
        Cancel by request, admin confirms or declines
        Auto-complete 2h after end, admin told to pay host
        Reschedule: ask, other side accepts or declines, lapses after 24h, max 3 moves
        No-show: host never arrived means auto refund and strike, else admin decides
        Parent no-show: host marks arrived then reports, closes with no refund
      Manual capture 13 Dec
        Hold is 48h at Razorpay, host has 24h to answer
        Declined: nothing charged, parent told the return date
        Accept after hold ended: voided, parent pays again, host told why
        Host confirms payout Received or Not received (migration 061)
      Commission 15 percent
        Markup pricing switch: host keeps 100, parent pays plus 15 percent (migration 062)
        Founding hosts 0 or 5 percent for 3 months
    Advisers
      Gunjan Pathak lawyer
      Neha Pathak lawyer and CA
        Terms Privacy host agreement
        GST TDS income tax
    Domain
      GoDaddy DNS
        app CNAME to Vercel
        MX SPF DKIM for Zoho and Resend
    Growth
      Instagram fursday4u
        Follow link on app, emails, public pages
      Flyers and booklets
    Safety
      RLS on every table
      Admin 2FA
      Secrets only in Vercel Supabase GitHub
```
