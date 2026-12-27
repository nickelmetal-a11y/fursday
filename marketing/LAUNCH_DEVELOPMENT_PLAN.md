# Fursday: development list and next steps before launch

Written 2026-12-27. Source: the PawSure teardown in `PAWSURE_COMPETITIVE_ANALYSIS.md` (Mac session, on-device), the public website scan, and a check of what Fursday already has in code. Business model for the new market is deliberately left for later (owner, 2026-12-27); section 4 only lists what to protect.

## 1. Verdict in five lines
- PawSure is **boarding only, app only**, and wins on **matching + visible trust steps**. Fursday already wins on breadth (walks, daycare, boarding, house-sitting, drop-ins), money safety, free meet and greet, start/finish codes, report/block, referrals, host ladder.
- The real gaps are **trust you can see** and **"why this host fits your pet"**. Both can be built on data we already store, so they are small, not a rebuild.
- Do not copy: boarding-only scope, paid meet and greet, hiding the fee, a single 72h cancel rule.
- Nothing here needs to block launch except KYC (built, waiting for one migration) and the owner steps in section 3.
- Migration note: the PawSure document assumed **066** was free. It is now `066_host_kyc.sql`. The next free number is **067**.

## 2. Development list, in build order

### Wave A: KYC (built 2026-12-27, tested, not yet live)
Host sends ID photo + selfie, an admin compares and decides, the photos are deleted, only then "KYC verified" shows. Needs migration 066 on production, then deploy. It resets the badge on the 2 existing hosts (the old flag only meant "ID number typed").

### Wave B: before launch (additive, fails open, no hard blocks). About 4 to 5 working days
| # | Feature | What it is | Uses | New data |
|---|---|---|---|---|
| B1 | **Trust Passport** on host profile and cards | Itemised, dated checks instead of one tick: KYC verified, phone verified, home photos reviewed (boarding hosts), Fursday Verified visit date, stays completed, usual reply time | `aadhaar_verified`, `phone_verified_at`, `fursday_verified_at`, bookings, reply stats | `home_photos_reviewed_at` (067) |
| B2 | **"Why this host fits {pet}"** | Short plain reasons on cards and profile, only when real signals overlap (pet energy, shy with strangers, leash, size, puppy, vaccination rule vs host rules, host home details, own pets, max pets). Nothing shown when nothing matches. "Best match" sort added, default sort unchanged | pet fields already in `pet_profiles`, host `home_details`, highlights | none (pure rules in `src/matching.js`) |
| B3 | **Pet profile review status** | "Under review, usually within 24 hours" then "Reviewed", with an admin queue; vaccination certificate upload already exists (`vaccination_cert_url`), so reuse it. Informational only, never blocks a booking | existing cert upload | `pet_profiles.reviewed_at`, `reviewed_by` (067) |
| B4 | **Pre-stay checklist** on a confirmed booking | Emergency contact current, pack the essentials, drop-off time agreed | emergency contact, chat | none (local state like `fursday_arrival_*`) |
| B5 | **Visitor Home redesign** | Gurgaon-first header, real hero promise, trust strip, larger host photos with a clean placeholder, how-it-works with example cards, guides teaser. Remove over-claims ("24x7 SOS", "Reviewed hosts") | `src/ui/DESIGN.md`, theme tokens | none |
| B6 | **Tour with realistic examples** | Same `AppTour`, steps rewritten with example cards (match reasons, chat, cancel window, pre-stay list) | `src/ui/Tour.js` | none |
| B7 | **Copy only** | Help: "Does price change with my pet?", "What happens after I report someone?", KYC explainer on host profile | `HelpScreen.js`, Terms 7 | none |

### Wave C: first 2 to 6 weeks after launch
- Host "compatibility interview" in onboarding (`hosting_preferences` JSON), pet personality tags, so B2 gets richer.
- **Daily update promise**: set the update times at booking, nudge the host, show an on-time record on the host profile.
- **Emergency card** (vet, spend limit consent already stored as `emergency_vet_consent`, emergency contact) in one screen the host sees.
- Contact reveal 24h before a stay: **audit first** (host phone is shown to the parent from the bookings screen today), then gate if safe.
- Per-host share links with their own preview card (`/s/:slug` currently serves the plain page).
- Admin demand-vs-supply panel (read only, no price changes).
- Guides linked inside the app.

### Not now
Surge or demand pricing, insurance claims, store submission (web launch first), anything that narrows us to boarding.

## 3. Launch blockers that are not code (owner)
1. Say yes to running migration 066 (KYC), then I deploy.
2. Rs.10 card booking, accepted, cancelled, refunded, matched in Admin, Ledger (the UPI test was skipped by decision).
3. Neha Pathak review of Terms and Privacy (new KYC wording added 2026-12-27) and her written note on RBI/GST.
4. Public phone or WhatsApp number (Contact page, Razorpay) and the Grievance Officer full name.
5. Supabase: sign-up email template with the code, email rate limit raised, OTP expiry back to 3600, phone verification provider.
6. Recruit 10 to 15 hosts in ONE Gurgaon cluster and run each through KYC (gate G1).
7. Decide the host-profile line "Background checked" (no background check exists today; I will replace it with the KYC wording once 066 is live).
8. Facebook page address, if wanted (the icon stays hidden until then).

## 4. The market PawSure cannot reach (protect these, build the model later)
- **Everyday care plus stays in one relationship.** PawSure sells a few boardings a year. Walks and daycare put a host in the parent's week, and the same host then gets the stay.
- **Society-by-society density in Gurgaon.** Hosts and parents in the same society; the `?src=` tags already measure it.
- **Physical proof**: start and finish codes, walk photo reports, in-person Fursday Verified visits. PawSure's KYC is online only.
- **Free meet and greet**, **all-in price**, **3-tier fair cancellation**.
- **Hindi-first**, UPI-first.
- **Host ladder** (badges, milestones, Founding tiers) that keeps supply loyal.

## 5. Order of work from now
1. Today: owner approves 066, I run it and deploy KYC, then update CLAUDE.md, manual, mind map, tracker.
2. Days 1 to 3: B1, B2, B3 (with 067), then B4 to B7.
3. Day 4 to 5: full rehearsal on two phones (host signs up, KYC, approved; parent books, pays, completes), fix what breaks.
4. Then the invite-only Gurgaon launch from `LAUNCH_PLAN.md` (gates G1 to G3).

## 6. UI direction taken from the PawSure screenshots (read 2026-12-27)
What makes their screens feel professional, and how Fursday does it in its own colours (navy and cream for parents, forest green and sage for hosts, tokens from `src/theme.js`, rules in `src/ui/DESIGN.md`, no emoji icons):
- **Editorial headlines**: a serif display face with one italic accent word ("Matched to *your pet*"). Add one serif face for page titles and hero lines only; body text stays as it is.
- **Example cards before words**: the tour and empty states show a mock card (a named pet, a named host, the reasons) instead of an icon and a paragraph. We do this in B2, B3 and B6.
- **Chip rows**: small rounded chips with a tiny icon for personality, health and host checks. Reuse them for the Trust Passport (B1) and match reasons (B2).
- **Status stamps**: "Approved", "Under review, live within 24 h". Use the same idea for host KYC and pet review.
- **One soft gradient hero card** per key screen, everything else flat and quiet.
- Do not copy their purple, their wording or their screenshots. The screenshots stay internal in `marketing/pawsure-screenshots/` and must never go on a public page.
