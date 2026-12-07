# Fursday Launch Plan

Drafted 2026-12-07. Hosts first, then parents. Dates are targets, move them when a gate is not met.
Wording rule: users see "host" and "walker", never "sitter" (see CLAUDE.md).

## The idea in one line
A parent who opens the app and sees no host never comes back. So: get a small, complete, trusted set of hosts in ONE area, then invite parents to that area only, then widen.

## Gates (do not start the next phase until the gate is met)
| Gate | Needed to start | Measure |
|---|---|---|
| G0 Ready to take real people | Phase 1 | Every item in the Phase 0 checklist is ticked |
| G1 Enough hosts | Phase 2 (parents) | 10 to 15 approved hosts with complete profiles in the launch area, at least 3 offering walks and 3 offering boarding or daycare |
| G2 It works with real money | Phase 2 | One real Rs.10 booking paid, accepted, completed and refunded end to end |
| G3 Parents are booking | Phase 3 (public) | 20 first bookings completed, cancellation rate under 15%, no unresolved complaint |

## Phase 0: Go live (8 to 12 Dec). Mostly your steps.
Run in Supabase SQL Editor, in this order: migration 049, 050 (clear the duplicate phone first if it stops), 051, 052, then `supabase/setup/2026-12-07_launch_promo.sql`.

- [ ] **BLOCKED 2026-12-08: Razorpay rejected the website as an unsupported category (dog owners meeting hosts who take dogs on walks).** Decide: appeal, second gateway, or launch with pay-the-host-directly (then gate G2 below becomes "a real booking paid host-direct and recorded in Payouts"). Original step: Razorpay: generate live keys, create the webhook (`https://app.fursday.in/api/razorpay-webhook`), replace the three Vercel env vars (key id, key secret, webhook secret), redeploy, tell Claude to verify live checkout.
- [ ] Supabase: "Confirm sign up" email template contains `{{ .Token }}`; email rate limit raised; OTP expiry back to 3600.
- [ ] Phone verification (Twilio Verify through Supabase, needs India SMS registration, which can take days). The Rs.50 profile-complete bonus needs a verified phone, so start this now. Fallback if it is late: approve hosts without it and switch the bonus rule to "approved" only (tell Claude).
- [ ] Delete test accounts (Admin -> People -> Delete all test accounts), so hosts and parents never see "TEST".
- [ ] Add a public phone or WhatsApp number to the Contact page (Razorpay wants one) and a full Grievance Officer name.
- [ ] Turn on GoDaddy auto-renew; back up the Android keystore outside this folder.
- [ ] Decide the launch area (below).
- [ ] Do a full rehearsal with 2 real phones: sign up as a host, get approved, sign up as a parent, book, accept, complete, review, tip, refund.

### Choose the launch area
Pick ONE city and 3 to 5 adjacent localities where you personally know people (for example a cluster of Gurgaon sectors, or Pune Baner, Aundh and Wakad). Close the other zones in Admin -> Zones until G3. Density beats coverage: a parent should see hosts a few km away.

## Phase 1: Recruit hosts (13 to 31 Dec). Target: 15 approved, 10 with a first booking ready.
**Offer (say it in every message):** the first 10 hosts pay 0% commission for 3 months and the next 10 pay 5% for 3 months (Founding Host), then the normal 15%; Rs.50 bonus for finishing your profile; badges and more bonuses as you earn; you set your prices and your days; every job has the parent's 4-digit start code and a report.

| Channel | Action | Target |
|---|---|---|
| Your own network | WhatsApp 30 people who love pets or know someone who does, using the host message and flyer in `marketing/` | 8 hosts |
| Dog parks, vets, groomers, pet shops | Leave the host flyer, ask the owner to introduce 2 people | 5 hosts |
| RWA and pet-parent WhatsApp groups | One post: "looking for trusted walkers and home boarders" | 5 hosts |
| Instagram `fursday4u` | 2 reels: "Earn with pets" and "Meet a Fursday host" (posting guardrails in `instagram-growth/STRATEGY.md`) | awareness |
| Students, retired people, home-based dog lovers | Walks suit them best; mention flexible hours | 4 hosts |

**Funnel to watch every week (Admin -> Hosts and Pending):** application started, submitted, approved, profile complete, first booking. The reminder emails already chase drop-offs; the admin checklist's "Request missing items" chases the rest. Approve within 24 hours, because speed is what hosts remember.

**Each host gets a personal welcome call or WhatsApp** within a day of approval, and a nudge to verify their phone and add photos (this is also what earns the Rs.50 bonus).

## Phase 2: Invite parents (about 1 to 14 Jan). Soft launch, area only, invite only.
- Switch the home banner to `WELCOME100` (Rs.40 off a first booking of Rs.300 or more, 100 uses, 60 days). Referral is Rs.25 each way.
- Invite about 50 parents by name: friends, neighbours, RWA contacts, your Instagram followers in the area. Tell them it is early and ask for feedback (the Feedback tab is in the app).
- Watch the same day: every booking request is answered within 2 hours. Chase slow hosts personally.
- Use the Messages tab for one announcement to hosts when the first parent invites go out.

## Phase 3: Public launch (from mid Jan, once G3 is met)
- Open more localities one at a time (Admin -> Zones), each only after it has 5 or more hosts.
- Instagram: 3 reels a week, one real host story a week, WhatsApp-share link for every host (`/s/<name>`).
- RWA and society tie-ups; offer a "meet your host" evening at a pet shop or park.
- Submit the iOS and Android apps to the stores (not started; needs on-device testing first). The web app is fully usable until then.
- Keep the Feb "NEWYEAR" style seasonal promos small and capped.

## Money limits (so promos cannot run away)
| Item | Cap | Worst case |
|---|---|---|
| Parent promo `WELCOME100` | 100 uses | Rs.40 each, and each booking still earns about Rs.11 for Fursday on a Rs.400 walk |
| Referral | Rs.25 each way, one per new member | about break even on the first booking |
| Founding hosts | first 10 at 0% and next 10 at 5%, 3 months each | a promo booking costs about Rs.49 with a batch 1 host and Rs.29 with a batch 2 host |
| Host bonuses | Rs.50 locked, then Rs.50, Rs.100, Rs.150 at Rs.2,000, 7,000 and 15,000 | about 15% of the commission those hosts earn |
| Flyers and printing | you decide | the only cash cost outside the app |

Review every Monday in Admin -> Reports: GMV, Fursday revenue after promos, refunds, cancellation rate. If revenue after promos goes negative for two weeks in a row, lower the promo (Admin -> Promotions) before spending more.

## Weekly scoreboard (Monday, 15 minutes)
Hosts approved, hosts profile-complete, hosts with a booking; parents signed up, first bookings, repeat bookings; response time on requests; cancellation rate; reviews and rating; promo cost; complaints open.

## Risks and what to do
| Risk | Answer |
|---|---|
| Parents sign up but no host is near | Close that zone; add "tell us your area" and use the waitlist (Admin -> Zones) to decide where to recruit next |
| Hosts slow to reply | Personal nudge; badges and the Trusted host rating gate reward good hosts; admin reassigns |
| An incident with a pet | SOS button, support WhatsApp, dispute flow; decide in advance who answers calls and how fast |
| Payments problem | Money job log in Admin -> Overview; ledger corrections; do not promote until G2 is green |
| Sign-in emails not arriving | Check Resend log; typo check is live; keep the Supabase template and rate limit fixed |

## Who does what
- You: Phase 0 steps in Supabase, Razorpay and Twilio; hosts recruiting and calls; approving hosts; Instagram posting.
- Claude: verify live checkout after keys are in, host and parent messages (WhatsApp, Instagram, email), flyers and copy, admin reports and fixes, keeping `CLAUDE.md` and this manual in step.
