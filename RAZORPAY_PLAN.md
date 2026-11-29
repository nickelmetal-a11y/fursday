# Razorpay go-live plan + remaining money items (29 Nov 2026)

Today the app runs with **no Razorpay keys**. Every real booking goes out unpaid, the host is alerted by the server, and the admin records any UPI/cash payment under **Payouts → Not collected**. The day keys are added, every real booking pays at checkout: the card is held, then charged when the host accepts.

## Part A — what you do (about 30–60 min, plus Razorpay's KYC wait)

1. **Sign up** at https://dashboard.razorpay.com as Fursday. You'll need your PAN, a bank account, a business address, and a website (https://fursday.in or https://fursday.vercel.app). Test Mode works immediately. Live Mode needs KYC approval, usually 1–3 working days.
2. **Test keys:** Dashboard → top bar switch to **Test Mode** → Account & Settings → **API Keys** → Generate Key. You get a Key ID (`rzp_test_…`) and a Key Secret, which is shown only once.
3. **Put the keys in Vercel, not in chat.** vercel.com → project **fursday** → Settings → Environment Variables → Production:
   - `RAZORPAY_KEY_ID` = the `rzp_test_…` id
   - `RAZORPAY_KEY_SECRET` = the secret

   Tell me when that's done. I redeploy, because new env values only reach new deployments.
4. **Payment capture:** Account & Settings → Payment Capture → **Manual** (auto-refund uncaptured after 5 days). The app captures when the host accepts, so it must not be automatic.
5. **Webhook** (once I tell you the endpoint is live): Account & Settings → Webhooks → Add.
   - URL: `https://fursday.vercel.app/api/payments/webhook`
   - Secret: a long random string you make up.
   - Events: `payment.authorized`, `payment.failed`, `payment.captured`, `refund.processed`, `refund.failed`.

   Add the same secret in Vercel as `RAZORPAY_WEBHOOK_SECRET`.
6. **Live keys** come later: after KYC, and after we've tested in test mode. Same steps with `rzp_live_…`, and a separate live webhook with its own secret.
7. **Host payouts** stay manual by UPI for now. Paying hosts automatically needs **Razorpay Route** (each host becomes a "linked account" with their own KYC). Ask Razorpay to enable Route after go-live.

## Part B — what I build today, in order (about 4–5 hours)

| # | Item | Why | Time |
|---|------|-----|------|
| B1 | **Test keys only for test accounts.** In test mode only `@example.com` accounts get checkout; real parents keep the unpaid flow. | Without this, test keys on production would let real parents "pay" with fake test money, and the hosts would expect payouts. | 15 min |
| B2 | **The server decides the price** (list item 2). Move `priceFor` into a shared file the server can use; `create-order` recomputes each booking's price from the host's prices, pricing rules and promo, and refuses a mismatch. | Today the browser sends the amount, so a tampered request could book for Rs.1. | 1.5–2 h |
| B3 | **Webhook** (list item 3). `/api/payments/webhook` checks Razorpay's signature. `payment.authorized` marks a booking paid even if the parent's app closed; refund events confirm refunds; it's safe to receive the same event twice. | A paid booking can otherwise stay "unpaid" and the host is never told. | 1.5 h |
| B4 | **Hide abandoned checkouts from hosts** (list item 11). With payments on, a host only sees a request once the card hold exists; the daily job cancels unpaid bookings older than a day. | Hosts would accept bookings nobody paid for. | 45 min |
| B5 | **End-to-end test with real test mode**, together with you: pay with Razorpay test card/UPI (`success@razorpay`), accept, cancel at each policy tier, check refunds in the Razorpay dashboard and the Ledger. | First run against the real gateway (list item 15, partly). | 1 h |

When B1–B5 pass and KYC is approved: switch to live keys and do one real Rs.1–10 booking that you refund yourself.

## Part C — the rest of the list (not needed for Razorpay day)

| # | Item | Plan | Time |
|---|------|------|------|
| 7 | Ledger sees only the latest 500 bookings / 5,000 entries | Load the totals with a database query (RPC) and page the rows. Only matters past ~500 bookings. | 1 h |
| 8 | "Owed to hosts" mixes due-now with on-hold | Split into two tiles: "Due now" and "On hold". | 10 min |
| 9 | Older payments counted as "Charged" | Tag them "Paid before online checkout". **Your call:** were those really paid to Fursday? | 15 min |
| 12 | Reminders miss evening and same-day bookings | Vercel's free plan allows one job a day. Use Supabase's free `pg_cron` to call the job hourly instead: next-day reminders for late bookings, plus a 2-hours-before reminder. | 1 h |
| 13 | Nobody notices if the daily job fails | Each run saves a row (time, counts, errors); Admin Overview shows "last run"; errors email admin@fursday.in. | 45 min |
| 14 | Email sending unconfirmed | **You:** Resend dashboard → Domains → check `fursday.in` is Verified, and that the API key in Vercel belongs to that account. Then a booking on your own (non-test) account should email you. | 5 min |
| 15 | Tests run on a fake database | A free second Supabase project as staging, so the money scenarios run against real database rules and triggers. | 2–3 h |

## Before any of this: run migration 040

`supabase/migrations/040_booking_commission.sql` fixes the commission on each booking when it's made. Paste it into the Supabase SQL Editor and Run. The app works before it runs: old bookings fall back to the host's current Founding status.
