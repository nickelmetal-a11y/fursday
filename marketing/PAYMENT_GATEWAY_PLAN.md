# Payment gateway: decision and logistics

Updated 2026-12-08. Razorpay rejected the website (step 1 of their dashboard): "a platform for connecting dog owners with hosts, where hosts meet dog owners and take dogs on walks falls outside the categories we currently support." No live keys, so no live card payments.

**Goal (owner, 2026-12-08): keep the original plan** — pay at booking, money held, captured when the host accepts, refunds by the published policy, host paid 24 hours after the job. That needs a gateway with split settlements. All the rules for it are already built and tested; only the Razorpay-specific files change.

Rule for every gateway: describe Fursday the same honest way. Never reword the business to slip past a review; a gateway that finds out later can freeze the account and the money in it.

## 1. Decision

**Apply in parallel, first written "yes" wins, then build.** Nothing is built before a gateway confirms in writing.

| Order | Gateway | Why |
|---|---|---|
| 1 | **Cashfree (Easy Split)** | Easiest to set up. Self-serve signup, public docs with a test sandbox, a written sole-proprietorship path, published split pricing. Split is switched on by a support request. |
| 2 | **Zoho Payments (Split)** | We already use Zoho (mail, domain), so signup is quick. Split has a sandbox and connected accounts for sellers; Zoho enables it on request. Eligibility for an individual or a marketplace like ours is not published. |
| 3 | **PayU (Split Settlements)** | Sub-merchant onboarding is a signed form plus a bank letter, activated in about 2 working days. Sales-led; pricing is quoted. |
| 3 | **Easebuzz (Marketplace)** | Says it is an RBI-authorised payment aggregator and has a sub-merchant onboarding API. Starts at 1.5%; marketplace pricing is quoted. |
| in parallel | **Razorpay appeal** | Keeps the work already built. Ask for a human review. |

I could not confirm for any of them whether a pet-care marketplace is accepted. None lists pet care or dog walking as prohibited (Cashfree's public examples are adult services, alcohol, tobacco, dropshipping; Zoho's list is mostly gambling and illegal goods), but the lists are not complete and the decision is the gateway's.

## 2. What we found (vendor pages and a law-firm note; confirm everything with the gateway)

| | Cashfree | Zoho Payments | PayU | Easebuzz |
|---|---|---|---|---|
| Split product | Easy Split | Split | Split Settlements | Slices / marketplace |
| Sellers on board | Vendors added by API, bank and KYC checks | Connected accounts, verified before payouts | Child merchants: signed Schedule C plus bank letter, ~2 working days | Express Onboarding API |
| Test mode | Sandbox | Sandbox | Test environment | Not checked |
| Fees (headline) | Easy Split about 0.2 to 0.25% of order value on top of normal collection fees (the 1.95% rate and any 0% offer: check the live page) | 0.5% platform fee listed, mainly UPI; split fee not published | Quoted | From 1.5%; marketplace quoted |
| Refunds | Easy Split handles refunds and adjusts vendor settlements | Transfers can be reversed | Not checked | Not checked |
| Switch on split | Support form or account manager | Contact Zoho | Activate Split Settlements request | Sales |

**Cashfree for a sole proprietor (their docs):** the owner's own PAN, Aadhaar matching the PAN, a bank account in the owner's name, a live website with Terms and About pages or a published app, and at least two proofs of business (such as Udyam, Shop and Establishment, or an MSME certificate).

## 3. The real risk (why a rejection could repeat)

The RBI Payment Aggregator Directions 2025 (in force from September 2025) say a payment aggregator holds customers' money in escrow and settles to merchants. A law-firm note reads them as allowing split settlement (commission to the marketplace, the rest to the seller) only for "selected merchants and in selected cases", because settlement on a merchant's instruction is limited to entities that deal directly with the customer. This is one lawyer's reading, not the rule text. It may be part of why a gateway is cautious about a marketplace where hosts, not Fursday, provide the service.

What this means for us:
- Ask every gateway the same plain question: "Do you support split settlement to individual service providers (our hosts) for a services marketplace, under your RBI authorisation?"
- Get the answer in writing before building anything.
- If every gateway refuses split, the fallback that avoids the question is for Fursday to charge only its own fee through the gateway (a booking fee or host commission) while the host is paid directly. That changes the original plan, so it is the owner's call and not started.

## 4. Logistics (who does what)

| # | Step | Who | Time |
|---|---|---|---|
| 1 | **Udyam registration** (free, udyamregistration.gov.in, needs Aadhaar and PAN of the account holder, Leela Mathur). This moves the business from Individual to Proprietorship and gives one of the two business proofs. | Owner | About 1 day |
| 2 | **Second business proof** (Shop and Establishment, GST, or an MSME certificate; Udyam may count as the MSME one, ask Cashfree) | Owner | 1 to 3 days |
| 3 | **Bank account in Leela Mathur's name**, ideally a current account named for the business. Have a cancelled cheque photo ready. | Owner | Same day |
| 4 | **Website pages**: Terms, Privacy, Refund, Contact exist; **About page added 2026-12-08** (`app.fursday.in/about`) | Done | |
| 5 | **Open Cashfree and Zoho Payments accounts**, upload the documents, ask for split to be switched on (email in section 5) | Owner signs up and uploads; Claude drafts everything | 1 day, then their review |
| 6 | **Send the PayU and Easebuzz emails** and the Razorpay appeal | Owner | 1 day |
| 7 | **Decide**: the first gateway that confirms in writing (category, split to individuals, entity type, fees, settlement time, test keys) wins. Put a 7-day limit on waiting; after that, pick the best written answer. | Owner and Claude | Day 7 |
| 8 | **Build**: put the gateway behind one switch so a second one can be added later (see section 6), connect create-order, verify, capture, cancel, refund, webhook and host vendor onboarding, then test with their keys | Claude | A few days |
| 9 | **Go live checks**: one real Rs.10 booking end to end (pay, host accepts, capture, cancel with refund, payout), webhook secret set, reconcile in Admin → Ledger | Owner and Claude | 1 day |

Passwords, API keys and webhook secrets are never put in chat or in files: the owner pastes them straight into Vercel's environment settings.

## 5. Emails to send

### 5a. Razorpay (Help and Support, or reply to the rejection email)

Subject: Request for review of website rejection: Fursday (app.fursday.in), pet-care services marketplace

> Hello Razorpay team,
>
> My website app.fursday.in was rejected with the note that a platform connecting dog owners with hosts who take dogs on walks is outside your supported categories. I would like to ask for a manual review and for guidance, because I think the description was too narrow.
>
> **What Fursday is.** A service marketplace for pet care in Delhi NCR and Pune, in the same way a home-services marketplace works. Pet parents book an independent local host for a dog walk, daycare, a drop-in visit or an overnight stay. Fursday does not sell goods and does not transport animals.
>
> **How it is made safe and accountable.**
> - Every host applies and is reviewed by our team. A host is approved only with a complete profile, a phone number, an Aadhaar number and payout details on file. Hosts can be suspended.
> - Each walk starts with a 4-digit code that the pet parent gives the host, and the host sends a photo report.
> - There is an SOS button, a support line, a dispute process, and a written cancellation and refund policy.
> - Pages: https://app.fursday.in/about, /terms, /privacy, /refund, /contact
>
> **How money would flow.** The pet parent pays at booking. We authorise the payment, capture it when the host accepts, and hold the host's share until 24 hours after the service, then pay the host. Refunds follow the published policy. Fursday keeps a fixed commission (15%, lower for a few early hosts).
>
> **Operator.** Leela Mathur (KYC approved on 5 Dec 2026); I am registering Udyam so the account becomes a proprietorship.
>
> Could you tell me:
> 1. Which category you classify this under, and whether it can be supported under a different category or account type?
> 2. If a marketplace needs different onboarding (for example Route), what documents or conditions you need?
> 3. Who I can speak to for a human review?
>
> Thank you,
> Nikhil Mathur (for Fursday), support@fursday.in

### 5b. Cashfree, Zoho Payments, PayU, Easebuzz (same email, change the first line)

Subject: Marketplace split payments for a pet-care services platform (India): eligibility check

> Hello,
>
> I run Fursday (https://app.fursday.in, About page at /about), a pet-care services marketplace in Delhi NCR and Pune. Pet parents book independent local hosts for dog walks, daycare, drop-in visits and overnight stays. The pet parent pays at booking; the payment is held until the host accepts and until 24 hours after the service; Fursday keeps a fixed commission and the rest goes to the host. Fursday sells no goods and does not transport animals.
>
> Before I integrate, I need a written answer to these:
> 1. Is this business category supported for a live account?
> 2. Can you split a payment to individual service providers (our hosts), with a delayed release, under your RBI authorisation? Please name the product.
> 3. The account holder is Leela Mathur; she is registering Udyam to become a proprietorship. Is that enough, or do you need a company? What documents do you need for her and for each host?
> 4. Fees: gateway rate for UPI and cards, the split fee, the host payout fee, and any monthly or setup fee.
> 5. Settlement time to Fursday and to hosts, and how refunds are handled after a split.
> 6. Can I have sandbox or test keys now, and how long does live approval take?
>
> Thank you,
> Nikhil Mathur (for Fursday), support@fursday.in

## 6. What the build looks like after a "yes"

Today the Razorpay-specific parts are `api/payments/_lib.js` (order, capture, refund and signature helpers), `api/payments/[action].js` (create-order, verify, capture, cancel), `api/razorpay-webhook.js` and `src/PaymentScreen.js`. The booking rules, refund maths, payout holds, ledger and tests stay.

To avoid facing this again: build the next gateway behind a single interface (create order, verify, capture, void, refund, vendor onboarding, webhook), so the Razorpay code becomes one plug-in and a second gateway can be added or swapped by changing one setting. Admin → Settings would show which gateway is live. Not started: it waits for the first written "yes".

## 7. Meanwhile: bookings without online payment

A booking that is not paid online still works: the host is alerted, and the admin records the payment afterwards (Admin → Payouts → Not collected → Record payment, with the UPI or cash reference). Hosts see "Not paid through Fursday". The payment screen tells the parent "Online payment isn't available yet. Your host will confirm how to pay." Gate G2 in `LAUNCH_PLAN.md` becomes "a real booking paid outside the app and recorded in Payouts" until a gateway is live.

## Sources (vendor and public pages, read 2026-12-08, not confirmed by the gateways)

- Cashfree: Easy Split docs and billing (https://www.cashfree.com/docs/payments/split/billing/configuration), onboarding FAQ, account activation checklist (https://docs.cashfree.com/docs/cashfree-payments-account-checklist)
- Zoho Payments split: https://www.zoho.com/in/payments/help/split and https://www.zoho.com/in/payments/developerdocs/split/
- PayU split settlements: https://docs.payu.in/docs/split-settlments and https://docs.payu.in/docs/add-a-sub-account
- Easebuzz marketplace: https://easebuzz.in/use-cases/marketplace/
- RBI Payment Aggregator Directions 2025: https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12896 and the Ikigai Law note on Mondaq (https://www.mondaq.com/india/financial-services/1681402/rbi-rewrites-the-payment-aggregator-rulebook)
