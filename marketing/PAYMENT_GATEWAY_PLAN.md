# Payment gateway: decision and logistics

Updated 2026-12-08 (second pass). Razorpay rejected the website (step 1 of their dashboard): "a platform for connecting dog owners with hosts, where hosts meet dog owners and take dogs on walks falls outside the categories we currently support." No live keys, so no live card payments.

**Goal (owner): keep the original plan.** Pay at booking, money held, captured when the host accepts, refunds by the published policy, host paid 24 hours after the job.

Rule for every gateway: describe Fursday the same honest way. Never reword the business to slip past a review; a gateway that finds out later can freeze the account and the money in it.

## 1. What changed in this pass (the key finding)

**The original plan never needed a split-settlement product, and a split product is probably closed to us anyway.**

- **What is built:** the parent pays Fursday, the booking is authorised then captured when the host accepts, the host's share is held until service end + 24 hours, then it becomes "ready" and an admin marks it paid. Razorpay Route transfers were only ever a placeholder (`api/payments/[action].js`, "Phase 1: a Razorpay Route transfer ... goes here"). So Fursday is the **merchant**, and pays hosts from its own bank account.
- **Why splits are probably closed:** Razorpay's own Route FAQ says Route needs domestic turnover above Rs.40 lakh in FY25 or FY26 (Rs.5 lakh export), that no business category is exempt, and that a business below this cannot keep Route. A first-year business can send a self-declaration, but it "does not waive" the threshold. The same Rs.40 lakh figure appears in the RBI Payment Aggregator Directions 2025 for paying a third party (such as a host) straight from the aggregator's escrow. I read the RBI clause only in a secondary summary, so it is unverified, but it matches Razorpay's published rule. Fursday has no turnover yet, so any gateway's split product (Cashfree Easy Split, PayU Split Settlements, Zoho Split, Easebuzz marketplace) is likely to hit the same wall.
- **Result:** apply for a **plain payment gateway account** (Fursday is the merchant), not a split or marketplace product. That is also what the code already does, so the build is smaller.

## 2. Decision

**Model: Fursday is the merchant of record. Parents pay Fursday through a plain gateway. Fursday pays hosts itself after the job.** Keep the manual "Mark paid" payout now; automate it later with a payout API once volume justifies it.

**Gateways, in order:**

| Order | Gateway | Why |
|---|---|---|
| 1 | **Cashfree Payment Gateway** | Easiest to set up: self-serve signup, public docs and sandbox, a written sole-proprietor path (owner's PAN, Aadhaar, bank account, Udyam plus a second business proof, a website with Terms and About pages). |
| 2 | **Zoho Payments** | Already our Zoho account; quick signup. Eligibility for our category is not published. |
| 3 | **PayU, Easebuzz** | Sales-led, quoted pricing. Ask the same questions. |
| in parallel | **Razorpay appeal, as a plain payment gateway account** | The integration already exists. Ask them for a plain account, not Route. |

First gateway to confirm in writing wins; wait at most 7 days; nothing is built before that.

**If every gateway refuses the category:** the same merchant model works without a gateway. Fursday collects by UPI (a dynamic QR or UPI link to a Fursday business account), the parent enters the UTR, an admin verifies it, and the rest of the flow (hold, refunds, payout) stays. It has no auto-hold or auto-refund, so use it only as the fallback. The other fallback is Fursday collecting only its own fee online while the parent pays the host directly.

**One paid check before go-live:** an hour with a CA for (1) GST when Fursday collects the full amount and pays hosts (principal or agent), (2) TDS on host payouts, (3) whether holding customer money for hosts needs anything beyond a normal merchant account. I cannot answer these and neither can a gateway.

## 3. What we know about each gateway (vendor pages, read 2026-12-08; confirm in writing)

| | Cashfree | Zoho Payments | PayU | Easebuzz |
|---|---|---|---|---|
| Plain gateway | Yes | Yes | Yes | Yes, "from 1.5%" |
| Test mode | Sandbox | Sandbox | Test environment | Not checked |
| Sole proprietor | Written path: personal PAN, Aadhaar, bank account in owner's name, 2 business proofs (Udyam, Shop and Establishment, MSME), website with Terms and About or a published app | Not checked | PAN of signing authority plus checklist | Not checked |
| Prohibited list | Adult services, alcohol, tobacco, dropshipping and others (full list in their terms) | Mostly illegal goods and gambling; pet care not listed | Not checked | Not checked |
| Auth then capture (hold until host accepts) | Not checked: ask | Not checked: ask | Not checked: ask | Not checked: ask |

None lists pet care or dog walking as prohibited, but the lists are incomplete and only the gateway can say yes.

## 4. Logistics (who does what)

| # | Step | Who | Time |
|---|---|---|---|
| 1 | **DONE 2026-12-09: Udyam registration** (free, udyamregistration.gov.in, Leela Mathur's Aadhaar and PAN). Moves the business from Individual to Proprietorship and is one of the two business proofs. | Owner | About 1 day |
| 2 | **Second business proof** (Shop and Establishment or GST; ask Cashfree whether Udyam counts as the MSME proof) | Owner | 1 to 3 days |
| 3 | **Bank account in Leela Mathur's name**, ideally a current account; cancelled cheque photo ready | Owner | Same day |
| 4 | **Website pages**: Terms, Privacy, Refund, Contact, About (all live at app.fursday.in) | Done | |
| 5 | **Send the Razorpay appeal** (section 5a), where: see section 6 | Owner | 10 min |
| 6 | **Open Cashfree and Zoho accounts**, upload documents, send the questions in section 5b | Owner | 1 day, then their review |
| 7 | **Send the PayU and Easebuzz emails** (5b) | Owner | 1 day |
| 8 | **CA hour** (section 2) | Owner | Before go-live |
| 9 | **Decide**: first written yes on category, entity type, fees, auth and capture, test keys. 7-day limit. | Owner and Claude | Day 7 |
| 10 | **Build**: gateway behind one setting so a second can be added later; connect create-order, verify, capture, void, refund and webhook; test with their keys | Claude | A few days |
| 11 | **Go-live checks**: one real Rs.10 booking end to end (pay, host accepts, capture, cancel with refund, payout recorded), webhook secret set, reconcile in Admin → Ledger | Owner and Claude | 1 day |

Passwords, API keys and webhook secrets never go in chat or in files: the owner pastes them straight into Vercel's environment settings.

## 5. Emails to send

### 5a. Razorpay appeal (plain gateway, not Route)

Subject: Request for review of website rejection: Fursday (app.fursday.in), pet-care services platform

> Hello Razorpay team,
>
> My website app.fursday.in (Merchant ID: <your Merchant ID>) was rejected with the note that a platform connecting dog owners with hosts who take dogs on walks is outside your supported categories. I would like to ask for a manual review, because I think the description was too narrow. I am asking for a standard payment gateway account only. I am not asking for Route or split payments.
>
> **What Fursday is.** A pet-care services platform for Delhi NCR and Pune. Pet parents book an independent local host for a dog walk, daycare, a drop-in visit or an overnight stay. Fursday does not sell goods and does not transport animals.
>
> **How it is made safe and accountable.**
> - Every host applies and is reviewed by our team. A host is approved only with a complete profile, a phone number, an ID document (PAN, driving licence or voter ID; we keep its type and last four characters) and payout details on file. Hosts can be suspended.
> - Every booking has a 4-digit code that the pet parent gives the host at the start and again at the hand-back. We record both matches. Walks also end with a photo report from the host.
> - There is an SOS button, a support line, a dispute process, and a written cancellation and refund policy.
> - Pages: https://app.fursday.in/about, /terms, /privacy, /refund, /contact
>
> **How money flows.** The pet parent pays Fursday at booking. We authorise the payment and capture it when the host accepts. Refunds follow the published policy. Fursday pays the host from its own bank account after the service. Until a gateway is approved, our pilot runs with parents paying the host directly (UPI or cash) and no online checkout is shown in the app.
>
> **Operator.** Leela Mathur (KYC approved 5 Dec 2026), a sole proprietor, registered under Udyam as a Micro enterprise (UDYAM-HR-05-0219448, services, registered 9 Dec 2026), Gurugram, Haryana. The Udyam certificate is available on request. Please also tell me how to change the account type from Individual to Proprietorship.
>
> Could you please tell me:
> 1. Which category you classify this under, and whether it can be supported with a plain payment gateway account under a different category?
> 2. Who I can speak to for a human review of the rejection?
> 3. I also have a razorpay.me page on this account. Am I allowed to use it to collect payments for these bookings while the review is pending? If not, please tell me so and I will not use it.
>
> Thank you,
> Nikhil Mathur (for Fursday), support@fursday.in

### 5b. Cashfree, Zoho Payments, PayU, Easebuzz (same email)

Subject: Payment gateway account for a pet-care services platform (India): eligibility check

> Hello,
>
> I run Fursday (https://app.fursday.in, About page at /about), a pet-care services platform in Delhi NCR and Pune. Pet parents book independent local hosts for dog walks, daycare, drop-in visits and overnight stays. The parent pays Fursday at booking, the payment is held until the host accepts, and Fursday pays the host from its own bank account after the service. Fursday sells no goods and does not transport animals. I need a standard payment gateway account, not a split or marketplace product.
>
> Please answer in writing:
> 1. Is this business category supported for a live account?
> 2. The account holder is Leela Mathur, a sole proprietor with Udyam registration UDYAM-HR-05-0219448 (Micro enterprise, services). Is that enough, or do you need a second business proof? Which documents do you need?
> 3. Can you authorise a payment and capture it later (hold up to 24 hours or more) on cards and on UPI? If not, what do you advise for a booking the host may decline?
> 4. Fees: UPI and cards, refunds (is the fee returned), and any monthly or setup fee.
> 5. Settlement time, and a payout API for paying our hosts if we add it later.
> 6. Can I have sandbox or test keys now, and how long does live approval take?
>
> Thank you,
> Nikhil Mathur (for Fursday), support@fursday.in

## 6. Where to send the Razorpay appeal

Razorpay publishes no appeal email. Their documented route is the dashboard ticket:
1. Log in to the Razorpay Dashboard, open **Help and Support**, check the FAQ, then press **Contact Us** and raise a ticket. (Same page is under Account and Settings, Support tickets.)
2. Paste the 5a text. Add your **Merchant ID**, the **website URL**, and the **date the website was submitted**.
3. If the ticket exists already, **reply to that ticket** instead of opening a new one, then use **Escalate** if it shows: Razorpay says an escalated ticket gets a phone call within about two hours.
4. If **live chat** shows in your dashboard (10 am to 10 pm on working days), ask the agent for a human review too.
5. Also reply to the rejection email, if one came. Do not resubmit a changed website link until they answer.

## 7. What the build looks like after a "yes"

Razorpay-specific files today: `api/payments/_lib.js` (order, capture, refund and signature helpers), `api/payments/[action].js` (create-order, verify, capture, cancel), `api/razorpay-webhook.js`, `src/PaymentScreen.js`. The booking rules, refund maths, payout holds, ledger and tests stay.

To avoid this again: build the next gateway behind one interface (create order, verify, capture, void, refund, webhook), so the Razorpay code becomes one plug-in and Admin → Settings shows which gateway is live. Not started: it waits for the first written yes.

## 8. Meanwhile: bookings without online payment

A booking that is not paid online still works: the host is alerted, and the admin records the payment afterwards (Admin → Payouts → Not collected → Record payment, with the UPI or cash reference). Hosts see "Not paid through Fursday". The payment screen tells the parent "Online payment isn't available yet. Your host will confirm how to pay." Gate G2 in `LAUNCH_PLAN.md` becomes "a real booking paid outside the app and recorded in Payouts" until a gateway is live.

## Sources (read 2026-12-08; vendor pages and secondary summaries, not confirmed by the gateways)

- Razorpay Route eligibility and turnover rule: https://razorpay.com/docs/payments/route/faqs and https://razorpay.com/docs/payments/route/
- Razorpay support tickets and escalation: https://razorpay.com/docs/payments/dashboard/support
- RBI Payment Aggregator Directions 2025: https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12896 (secondary summaries: taxguru.in, Ikigai Law on Mondaq, Cyril Amarchand Mangaldas client alert)
- Cashfree docs: https://docs.cashfree.com/docs/cashfree-payments-account-checklist and onboarding FAQ; Zoho Payments split and pricing pages; PayU docs; Easebuzz marketplace page
