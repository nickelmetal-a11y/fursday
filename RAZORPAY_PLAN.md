# Razorpay go-live plan + remaining money items (updated 29 Nov 2026)

**Status:**
- Everything that can be built before the keys exist is done and deployed.
- Without keys, every real booking goes out unpaid, the server alerts the host, and the admin records any UPI/cash payment under **Payouts → Not collected**.
- **With test keys**, only `@example.com` test accounts get the Razorpay checkout; real parents keep the unpaid flow, so nobody pays with fake money.
- **With live keys**, every parent pays at checkout: the card is held, then charged when the host accepts.

## Part A — what you do

**Database (5 min, Supabase → SQL Editor):** run these in order. Each is safe to run again.
1. ~~`040_booking_commission.sql`~~ run on 30 Nov.
2. ~~`041_job_runs.sql`~~ run on 30 Nov.
3. **Hourly money job (GitHub):** github.com/nickelmetal-a11y/fursday → Settings → Secrets and variables → Actions → New repository secret. Name `CRON_SECRET`, value = the same `CRON_SECRET` as in Vercel → fursday → Settings → Environment Variables. The workflow `.github/workflows/send-reminders.yml` then runs the money job every hour (late-booking and 2-hour reminders, faster refunds and payouts). Until the secret exists the run passes with a warning.

**Email (2 min):** admin site → Settings → **Send me a test email**. It tells you exactly what's wrong if email isn't working (missing key, unverified domain, emails turned off, or a test address).

**Razorpay (30–60 min, plus KYC wait):**
1. Sign up at https://dashboard.razorpay.com as Fursday. You'll need your PAN, a bank account, a business address, and a website (https://fursday.in or https://fursday.vercel.app). Test Mode works immediately; Live Mode needs KYC approval, usually 1–3 working days.
2. **Test keys:** switch to **Test Mode** → Account & Settings → **API Keys** → Generate Key. You get a Key ID (`rzp_test_…`) and a Key Secret, which is shown only once.
3. **Add them in Vercel, not in chat:** vercel.com → project **fursday** → Settings → Environment Variables → Production:
   - `RAZORPAY_KEY_ID` = the `rzp_test_…` id
   - `RAZORPAY_KEY_SECRET` = the secret
4. **Payment capture:** Account & Settings → Payment Capture → **Manual** (auto-refund uncaptured payments after 5 days). The app captures when the host accepts.
5. **Webhook:** Account & Settings → Webhooks → Add.
   - URL: **`https://fursday.vercel.app/api/razorpay-webhook`**
   - Secret: a long random string you make up.
   - Events: `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`.

   Add the same secret in Vercel as `RAZORPAY_WEBHOOK_SECRET`.
6. Tell me when steps 3–5 are done. I redeploy (new env values only reach new deployments), then we run the live test (B5 below) with a test account.
7. **Live keys** after KYC: the same steps with `rzp_live_…`, a separate live webhook with its own secret, then one real Rs.10 booking that you refund yourself.
8. **Host payouts** stay manual by UPI for now. Paying hosts automatically needs **Razorpay Route**: ask Razorpay to enable it after go-live; each host becomes a linked account with their own KYC.

## Part B — built and deployed (29 Nov)

| # | Item | What it does now |
|---|------|------------------|
| B1 | Test keys only for test accounts | `checkoutKeys()` in `api/payments/[action].js`: test-mode keys serve only `@example.com` accounts; live keys serve everyone. |
| B2 (item 2) | Server checks the price | Before any order, the parent's price must equal the host's price less the promo the database recorded, and the host's price can't be below the host's own minimum: base × nights less any long-stay discount, or a lower price the host offered on this parent's nearby request. A mismatch is refused and logged as `price_check_failed`; the parent sees "book again". Bookings made before 29 Nov are not checked. |
| B3 (item 3) | Razorpay webhook | `api/razorpay-webhook.js` checks the HMAC signature over the raw body. `payment.authorized`/`captured`/`order.paid` record a payment the app never confirmed. A wrong amount or a cancelled booking is logged for the admin, not recorded. `refund.processed` records refunds made at Razorpay; `refund.failed` makes the refund owed again. Receiving an event twice changes nothing. |
| B4 (item 11) | Abandoned checkouts | A booking with a Razorpay order but no payment is hidden from the host's Jobs. The money job cancels it after 24h and tells the parent. |
| 12 | Reminders | The day-before reminder goes out 36h–3h before the start, and a short one in the last 3h (`booking_reminder_soon`), once each. With the hourly GitHub job (Part A) every booking gets both. |
| 13 | Job run log + alerts | Every run is saved to `job_runs` (041). Admin Overview shows the last run, what it did and any problems, and warns if it hasn't run in 26h. While runs fail, admins get a `job_failed` email at most once a day. |
| 7 | Ledger at scale | The Ledger loads every booking and entry in pages of 1,000, instead of the latest 500. |
| 8 | Clearer tiles | "Owed to hosts now" (ready + late tips) vs "Owed later (on hold)". |
| 9 | Older payments | Marked "Paid outside online checkout" in the Ledger. They still count as charged: **your call** if any of those were never really paid to Fursday (correct them in the Ledger with a reason). |
| 14 | Email check | Admin → Settings → Send me a test email. |

Money scenarios: 32 (M1–M32), in `src/scenarios/money-ledger.scenario.test.js`. Data page: https://claude.ai/artifact/J8d8n85kmQmwbPFgJTHM8j

## Part C — still to do

| # | Item | Needs | Plan |
|---|------|-------|------|
| B5 | Live test-mode run | Your test keys + webhook (Part A 2–5) | Together: pay with Razorpay's test card or UPI `success@razorpay` as a test account, accept, cancel at each policy tier, check the refunds in the Razorpay dashboard and the Ledger, and confirm the webhook reaches us (Razorpay dashboard → Webhooks → deliveries). About 1 hour. |
| 15 | Tests on a real database | A second free Supabase project (staging) from you | You: create a project "fursday-staging" in the same Supabase org and send me its URL and **anon** key (not the service-role key). Me: run all migrations there, seed test accounts, point a Vercel preview at it, and run the money scenarios against real database rules and triggers. About 2–3 hours. |
