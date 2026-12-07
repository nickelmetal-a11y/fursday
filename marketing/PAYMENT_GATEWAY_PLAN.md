# Payment gateway: what to do after Razorpay's rejection

Written 2026-12-08. Razorpay rejected the website (dashboard, step 1) because "a platform for connecting dog owners with hosts, where hosts meet dog owners and take dogs on walks falls outside the categories we currently support." No live keys, so no live card payments yet.

Rule: describe Fursday the same honest way to every gateway. Do not reword the business to slip past a review; a gateway that finds out later can freeze the account and the money in it.

## 1. Reply to Razorpay (send from the Razorpay dashboard: Help & Support, or reply to the rejection email)

Subject: Request for review of website rejection: Fursday (app.fursday.in), pet-care services marketplace

> Hello Razorpay team,
>
> My website app.fursday.in was rejected with the note that a platform connecting dog owners with hosts who take dogs on walks is outside your supported categories. I would like to ask for a manual review and for guidance, because I think the description was too narrow.
>
> **What Fursday is.** Fursday is a service marketplace for pet care in Delhi NCR and Pune, in the same way a home-services marketplace works. Pet parents book a verified local host for a dog walk, a daycare visit, a drop-in visit or an overnight stay. The pet is cared for by an individual host; Fursday does not sell goods and does not transport animals.
>
> **How it is made safe and accountable.**
> - Every host applies, is reviewed by our team, and is approved only with a complete profile and an Aadhaar-verified identity. Hosts can be suspended.
> - Each job starts with a 4-digit code that the pet parent gives the host, and the host sends a report with photos.
> - There is an SOS button, a support line and a dispute process, and a written cancellation and refund policy: https://app.fursday.in/refund
> - Terms: https://app.fursday.in/terms, Privacy: https://app.fursday.in/privacy, Contact: https://app.fursday.in/contact
>
> **How money would flow.** The pet parent pays at booking. We authorise the payment, capture it when the host accepts, and hold the host's share until 24 hours after the service is complete, then pay the host. Refunds follow the published policy. Fursday keeps a fixed commission (15%, lower for a few early hosts). This is the kind of marketplace payout model that Razorpay Route is built for, and I would like to use it if you can approve it.
>
> **Operator.** The account is held by Leela Mathur (individual; KYC already approved on 5 Dec 2026).
>
> Could you please tell me:
> 1. Which business category you classify this under, and whether it can be supported with a different category or account type?
> 2. If a marketplace needs a different onboarding (for example Route), what extra documents or conditions you need?
> 3. Who I can speak to for a human review of the rejection?
>
> Thank you,
> Nikhil Mathur (for Fursday)
> support@fursday.in

Send it, then also try one call or chat through Help & Support so a person reads it. Do not resubmit a changed website link until they answer.

## 2. Ask other gateways the same question before building anything

All three below sell marketplace split payments. None of the pages I read says whether a pet-care services marketplace is accepted, so ask each, with the same text as above (replace the first paragraph with "I am looking for a payment gateway with split settlements for my pet-care services marketplace, app.fursday.in. Do you support this category?").

| Gateway | Marketplace product | What the docs say | Check with them |
|---|---|---|---|
| Cashfree | Easy Split (vendors created by API, KYC for each vendor, commission deducted, per-vendor settlement schedule) | https://www.cashfree.com/docs/payments/split/overview | Is a pet-services marketplace an allowed category? Is vendor KYC needed for each host (individuals)? |
| PayU | Split settlements (parent aggregator merchant, child merchants) | https://docs.payu.in/docs/split-settlments | Sub-merchant onboarding steps and fees; I found the split API but not the onboarding or pricing |
| Easebuzz | Marketplace and sub-aggregator model, Express Onboarding API | https://easebuzz.in/use-cases/marketplace/ | RBI-authorised payment aggregator per their site; ask about category and sub-merchant KYC |
| PhonePe | Split settlements | https://business.phonepe.com/split-settlements | Not read in detail |

Important: these are vendor pages, so nothing here is a promise. A gateway's yes or no comes only from their sales or onboarding team.

## 3. What switching costs in the code

Not a key swap. The Razorpay-specific parts are the server (`api/payments/_lib.js` order, capture, refund and signature helpers; `api/payments/[action].js` create-order, verify, capture and cancel), the webhook (`api/razorpay-webhook.js`), the checkout screen (`src/PaymentScreen.js`) and the admin ledger wording. The booking rules, refunds math, payout holds, ledger and tests stay. Realistic estimate: a few focused days once a gateway says yes and gives test keys. Do not start before then.

## 4. Meanwhile: launch without online payment

The app already supports a booking that is not paid online: the host is alerted, and the admin records the payment afterwards (Admin -> Payouts -> Not collected -> Record payment, with the UPI or cash reference). Hosts see "Not paid through Fursday". For the first invite-only hosts and parents this works: the parent pays the host directly by UPI, and we record it. Costs: no card hold, no automatic refund, and Fursday's commission must be collected from the host afterwards. Keep gate G2 in `LAUNCH_PLAN.md` as "a real booking paid host-direct and recorded in Payouts" until a gateway is live.
