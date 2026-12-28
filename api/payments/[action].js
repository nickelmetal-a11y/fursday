// /api/payments/<action>: pay when booking, hold until the sitter accepts,
// release to the sitter 24h after the service. One function serves every
// action so the deployment stays inside Vercel's function limit.
//   create-order  parent   Razorpay order for one booking, or several paid together (a repeat plan)
//   verify        parent   checks Razorpay's signature, marks the money authorized (or adds a tip)
//   simulate      parent   @example.com test accounts only, while Razorpay is off
//   capture       sitter   sitter accepted: take the held money, start the payout hold
//   release-hold  sitter   declined or cancelled by the sitter: hand everything back
//   release-payout admin   moves a held or disputed payout to ready before the sweep would
//   cancel        parent   refund by the booking's cancellation policy (admin: always 100%)
//   tip           parent   checkout for a tip on a completed booking (100% to the sitter)
//   check-payment parent   asks Razorpay if this booking's order was paid (UPI can finish after the app stopped listening) and records it
//   request-cancel / decide-cancel     paid and accepted bookings are cancelled only once an admin confirms
//   request-reschedule / decide-reschedule   either side asks to move a booking, the other agrees or not
//   report-no-show / decide-no-show    nobody started it: settled by the system on clear evidence, else an admin
//   confirm-payout host    says whether a payout marked paid reached their UPI (admin: reopens a "not received" report)
//   sweep         cron     hourly: void unanswered holds, recover missed payments, complete services nobody ended, release finished payouts, reminders
//   adjust        admin    corrects a booking's money fields with a reason, kept in the ledger
//
// Several bookings paid in one order share one payment_id. Accepting any of
// them captures the whole group (see capture in _lib.js); each booking is
// still cancelled and refunded on its own, for its own share.
const L = require('./_lib');
const { hostMilestones } = require('./_milestones');

// Payouts marked paid before this day are not chased for a Received answer.
const PAYOUT_CONFIRM_FROM = '2026-12-11';

const SVC = { walk30: 'walk', walk60: 'walk', boarding: 'boarding stay', daycare: 'daycare', dropin: 'visit', housesit: 'house sit', meet_greet: 'meet & greet' };

// Tells the host about a request nobody is paying for online (no gateway yet, a
// free meet & greet), once per booking or plan. A paid request is alerted when
// the money is held (markAuthorized) instead.
async function alertHostOnce(list) {
  const b = list[0];
  const host = b.sitter_id && await L.sitterUserId(b);
  if (!host) return false;
  const ids = 'in.(' + list.map(x => encodeURIComponent(x.id)).join(',') + ')';
  const sent = await L.rest('notifications?select=id&user_id=eq.' + encodeURIComponent(host) + '&type=in.(booking_request,booking_confirmed)&booking_id=' + ids + '&limit=1');
  if (sent?.length) return false;
  const what = list.length > 1 ? list.length + ' visits from ' + b.booking_date : 'a ' + (SVC[b.service_type] || 'booking') + ' on ' + b.booking_date + ' at ' + (b.time_slot || '');
  const booked = b.status === 'confirmed';
  await L.notify(host, booked ? 'booking_confirmed' : 'booking_request', (booked ? 'New booking ' : 'New booking request ') + (b.booking_ref || ''),
    booked ? 'A parent booked ' + what + '. It is confirmed: open Fursday for the pet and address details.' : 'A parent asked for ' + what + '. Open Fursday to accept or decline.', b.id);
  return true;
}
const rupees = (paise) => 'Rs.' + Math.round((paise || 0) / 100);
const MAX_GROUP = 31;
const TIP_MIN = 2000, TIP_MAX = 200000;

async function asParent(req, b) {
  const caller = await L.callerFrom(req);
  if (b.pet_parent_id !== caller.id) throw new L.HttpError(403, 'This is not your booking', 'forbidden');
  return caller;
}
async function asSitterOrAdmin(req, b) {
  const caller = await L.callerFrom(req);
  if (caller.id && caller.id === await L.sitterUserId(b)) return { caller, admin: false };
  if (await L.isAdmin(caller)) return { caller, admin: true };
  throw new L.HttpError(403, 'Only this booking\'s host can do that', 'forbidden');
}
// A voided hold can be paid again if the booking is still going ahead.
const unpaid = (b) => !b.payment_status || ['unpaid', 'pending', 'voided'].includes(b.payment_status);
const sum = (list) => list.reduce((s, b) => s + (b.gross_amount_paise || 0), 0);

function requestedIds(body) {
  const ids = Array.isArray(body.booking_ids) ? body.booking_ids : [body.booking_id];
  if (!ids.length || ids.length > MAX_GROUP || ids.some(id => !id || typeof id !== 'string')) throw new L.HttpError(400, 'booking_id is required', 'bad_request');
  return [...new Set(ids)];
}

// The bookings one checkout covers: all the caller's, unpaid, still going ahead, same sitter.
async function payable(caller, ids) {
  const list = [];
  for (const id of ids) list.push(await L.loadBooking(id));
  if (list.some(b => b.pet_parent_id !== caller.id)) throw new L.HttpError(403, 'This is not your booking', 'forbidden');
  if (list.some(b => !['pending', 'confirmed'].includes(b.status))) throw new L.HttpError(409, 'This booking can no longer be paid', 'bad_state');
  if (list.some(b => !unpaid(b))) throw new L.HttpError(409, 'This booking is already paid', 'already_paid');
  if (new Set(list.map(b => b.sitter_id)).size > 1) throw new L.HttpError(400, 'Bookings paid together must be with the same host', 'mixed_sitters');
  const bad = await priceProblem(list);
  if (bad) {
    await L.logEvent(bad.booking.id, 'price_check_failed', bad.booking.gross_amount_paise, null, bad.why);
    throw new L.HttpError(409, 'This booking’s price doesn’t match the host’s prices. Please go back and book again.', 'price_mismatch');
  }
  return list;
}

// The app sends the price, so the server checks it before any money moves. The
// least a booking can honestly cost is the host's own price for the service (per
// night for stays, less a long-stay discount), or a lower price the host offered
// on one of this parent's nearby requests: weekend, extra dogs, size and pick-up
// only ever add to it. What the parent pays must be that price less the promo
// the database recorded (apply_promo_to_booking). Bookings made before this check
// existed are left alone.
const PRICE_CHECK_FROM = Date.parse('2026-11-29T00:00:00Z');
const DEFAULT_PRICE_PAISE = { walk30: 34900, boarding: 84900, daycare: 64900 };
const NIGHTS = ['boarding', 'housesit'];
const enc = encodeURIComponent;
const nightsOf = (b) => (b.end_date && b.booking_date
  ? Math.max(1, Math.round((Date.parse(String(b.end_date).slice(0, 10)) - Date.parse(String(b.booking_date).slice(0, 10))) / 864e5)) : 1);

async function priceFloorPaise(b) {
  if (b.service_type === 'meet_greet' || b.is_meet_greet) return 0;
  const svc = (await L.rest('sitter_services?select=price_paise&sitter_id=eq.' + enc(b.sitter_id) + '&service_type=eq.' + enc(b.service_type)) || [])[0];
  const base = svc?.price_paise > 0 ? Math.round(svc.price_paise / 100) * 100 : DEFAULT_PRICE_PAISE[b.service_type];
  if (base == null) return 0;
  let floor = base;
  if (NIGHTS.includes(b.service_type)) {
    const rules = (await L.rest('sitter_profiles?select=pricing_rules&id=eq.' + enc(b.sitter_id)) || [])[0]?.pricing_rules || {};
    const n = nightsOf(b), longNights = Math.floor(Number(rules.long_stay_nights) || 0), longPct = Math.min(100, Math.max(0, Number(rules.long_stay_pct) || 0));
    floor = base * n * (longNights && longPct && n >= longNights ? 1 - longPct / 100 : 1);
  }
  try {
    const requests = await L.rest('broadcast_requests?select=id&pet_parent_id=eq.' + enc(b.pet_parent_id)) || [];
    if (requests.length) {
      const offers = await L.rest('broadcast_responses?select=offered_price&sitter_id=eq.' + enc(b.sitter_id) + '&request_id=in.(' + requests.map(r => enc(r.id)).join(',') + ')') || [];
      offers.forEach(o => { if (o.offered_price > 0) floor = Math.min(floor, o.offered_price); });
    }
  } catch { /* before migration 037 */ }
  return Math.floor(floor);
}

async function priceProblem(list) {
  for (const b of list) {
    if (!b.created_at || Date.parse(b.created_at) < PRICE_CHECK_FROM) continue;
    const usage = await L.rest('promo_usage?select=discount_amount&booking_id=eq.' + enc(b.id)) || [];
    const discount = usage.reduce((s, u) => s + Math.round(Number(u.discount_amount || 0) * 100), 0);
    const price = b.sitter_payout_paise ?? b.gross_amount_paise ?? 0;
    const gross = b.gross_amount_paise || 0;
    const fee = Math.round(price * Number(b.service_fee_pct || 0) / 10000) * 100;
    const expected = Math.max(0, price + fee - discount);
    if (gross !== expected) return { booking: b, why: 'Parent pays ' + rupees(gross) + ' but the host price ' + rupees(price) + (fee ? ' plus the ' + rupees(fee) + ' service fee' : '') + (discount ? ' less the ' + rupees(discount) + ' promo' : '') + ' is ' + rupees(expected) };
    const floor = await priceFloorPaise(b);
    if (price + 100 < floor) return { booking: b, why: 'Host price ' + rupees(price) + ' is below the host’s own minimum ' + rupees(floor) };
  }
  return null;
}

// Admins and @example.com test accounts can always reach checkout, so the payment flow can be tested
// before anyone else sees it. Everyone else needs live keys AND Admin -> Settings -> Online payment
// switched on (app_settings.online_payments); with test keys they never "pay" with test money.
async function onlinePaymentsOn() {
  const row = (await L.rest('app_settings?select=value&key=eq.online_payments&limit=1') || [])[0];
  return String(row?.value || '').trim().toLowerCase() === 'on';
}
async function checkoutKeys(caller) {
  const keys = L.razorpayKeys();
  if (!keys) return null;
  if (L.TEST_EMAIL.test(caller.email) || await L.isAdminAccount(caller)) return keys;
  return L.gatewayMode(keys) === 'live' && await onlinePaymentsOn() ? keys : null;
}
const paymentsLive = () => { const keys = L.razorpayKeys(); return !!keys && L.gatewayMode(keys) === 'live'; };

// UPI can finish after the checkout window stopped listening, and a webhook can be missed. Ask Razorpay
// directly (with our secret key, so no signature is needed) whether this booking's order was paid.
async function reconcileOrder(b) {
  if (!b.razorpay_order_id || !unpaid(b) || !['pending', 'confirmed'].includes(b.status)) return null;
  const group = (await L.rest('bookings?select=*&razorpay_order_id=eq.' + enc(b.razorpay_order_id)) || []).filter(x => x.pet_parent_id === b.pet_parent_id);
  if (!group.length || group.some(x => !unpaid(x))) return null;
  const found = await L.razorpay('/orders/' + enc(b.razorpay_order_id) + '/payments');
  const total = sum(group);
  const isPaid = p => ['authorized', 'captured'].includes(p.status) && Number(p.amount) === total;
  let paid = (found?.items || []).find(isPaid);
  if (!paid) {
    // Opening the payment page again makes a new order, so a payment made on an earlier visit sits on an older order.
    const ids = new Set(group.map(x => x.id));
    const receipts = [...new Set(group.map(x => String((group.length > 1 ? 'plan-' : '') + (x.booking_ref || x.id)).slice(0, 40)))];
    for (const receipt of receipts) {
      const earlier = await L.razorpay('/orders?count=20&receipt=' + enc(receipt));
      for (const o of earlier?.items || []) {
        if (paid || o.id === b.razorpay_order_id || !ids.has(o.notes?.booking_id)) continue;
        const pays = await L.razorpay('/orders/' + enc(o.id) + '/payments');
        const hit = (pays?.items || []).find(isPaid);
        if (hit) { paid = hit; for (const x of group) await L.updateBooking(x.id, { razorpay_order_id: o.id }); }
      }
    }
  }
  if (!paid) return null;
  return markAuthorized(group, { payment_id: paid.id, payment_mode: L.gatewayMode(L.razorpayKeys()) });
}

async function markAuthorized(group, fields) {
  const paidAt = new Date().toISOString();
  for (const b of group) {
    await L.updateBooking(b.id, { payment_status: 'authorized', paid_at: paidAt, ...fields });
    await L.logEvent(b.id, 'authorized', b.gross_amount_paise, fields.payment_id, fields.payment_mode === 'simulated' ? 'Simulated test payment' : null);
  }
  const accepted = group.find(b => b.status === 'confirmed');
  const first = group[0];
  const what = group.length > 1 ? group.length + ' visits from ' + (first.booking_date || '') : 'a ' + (SVC[first.service_type] || 'booking') + ' on ' + (first.booking_date || '') + ' at ' + (first.time_slot || '');
  const hostUser = await L.sitterUserId(first);
  const earns = group.reduce((s, b) => s + Math.round((b.sitter_payout_paise || b.gross_amount_paise || 0) * (100 - (b.commission_pct ?? 15)) / 100), 0);
  if (accepted) {
    await L.capture({ ...accepted, ...fields, payment_status: 'authorized' });
    if (hostUser) await L.notify(hostUser, 'booking_confirmed', 'Paid and confirmed ' + (first.booking_ref || ''),
      'The parent has paid ' + rupees(sum(group)) + ' for ' + what + '. The time is confirmed and Fursday is holding the money. You earn ' + rupees(earns) + ', paid about 24 hours after the service is done.', first.id);
  } else if (hostUser) {
    await L.notify(hostUser, 'booking_request', 'New paid request ' + (first.booking_ref || ''),
      'The parent has paid ' + rupees(sum(group)) + ' for ' + what + '. Fursday is holding it: accept to confirm the time (you earn ' + rupees(earns) + '), or decline and they are not charged.', first.id);
  }
  await L.notify(first.pet_parent_id, 'booking_paid', 'Payment received ' + (first.booking_ref || ''),
    rupees(sum(group)) + ' for ' + what + ' is held safely by Fursday. ' + (accepted ? 'Your host has confirmed the time. ' : 'Your host has been asked to accept; if they decline you are not charged. ')
    + 'Fursday pays the host about 24 hours after the service is done. If you need to cancel, ask from Bookings and Fursday will confirm it.', first.id);
  const rows = [];
  for (const b of group) rows.push(await L.loadBooking(b.id));
  return rows;
}

// What an admin may correct, and how each value is checked (undefined = refused).
const MAX_PAISE = 10000000;
const paise = (v) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= MAX_PAISE && v !== '' && v !== null ? Number(v) : undefined);
const oneOf = (list) => (v) => (list.includes(v === '' ? null : v) ? (v === '' ? null : v) : undefined);
const pct = (v) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 100 && v !== '' && v !== null ? Number(v) : undefined);
// Card hold, charged, released and pending are set only by the payment flow: the
// daily sweep acts on them (a 'Card hold' on an accepted booking gets charged).
const GATEWAY_STATES = ['pending', 'authorized', 'held', 'voided'];
const ADJUSTABLE = {
  gross_amount_paise: paise, sitter_payout_paise: paise, refund_amount_paise: paise, refunded_amount_paise: paise,
  tip_paise: paise, tip_paid_out_paise: paise, refund_percentage: pct, commission_pct: pct, service_fee_pct: pct,
  payment_status: oneOf(['unpaid', 'paid', 'partially_refunded', 'refunded']),
  payout_status: oneOf([null, 'on_hold', 'ready', 'paid', 'disputed']),
};
const CHARGED = ['held', 'paid', 'partially_refunded', 'refunded'];

// Why a correction would leave the record unsafe or impossible, or null if it is fine.
function unsafeCorrection(b, fields) {
  const next = { ...b, ...fields };
  const gross = next.gross_amount_paise || 0;
  if (b.payment_status === 'authorized') return 'A card hold is in progress: let the host accept or decline it first';
  if (fields.payment_status === 'unpaid' && b.payment_id && b.payment_mode && b.payment_mode !== 'simulated') return 'This booking was paid online: refund it instead of marking it unpaid';
  if ((next.refunded_amount_paise || 0) > gross) return 'Refund sent can’t be more than the parent paid (' + show('x_paise', gross) + ')';
  if ((next.refund_amount_paise || 0) > gross) return 'Refund due can’t be more than the parent paid (' + show('x_paise', gross) + ')';
  if ((next.tip_paid_out_paise || 0) > (next.tip_paise || 0)) return 'Tip paid to the host can’t be more than the tip';
  if (next.payout_status && !CHARGED.includes(next.payment_status)) return 'The host is owed nothing until Fursday has the parent’s payment: record the payment first';
  if (next.payout_status && !(next.status === 'completed' || (next.status === 'cancelled' && payoutEarned(next)))) return 'The host is owed nothing until the job is done (or a late cancellation kept a fee)';
  return null;
}
const show = (key, v) => (v == null ? 'none' : /_paise$/.test(key) ? 'Rs.' + (v % 100 ? (v / 100).toFixed(2) : v / 100) : String(v));

const result = (b) => ({ ok: true, payment_status: b.payment_status, payout_status: b.payout_status, payout_release_at: b.payout_release_at, status: b.status });
const groupResult = (rows) => ({ ...result(rows[0]), ...(rows.length > 1 ? { booking_ids: rows.map(b => b.id), count: rows.length } : null) });

async function tippable(req, body) {
  const b = await L.loadBooking(body.booking_id);
  const caller = await asParent(req, b);
  if (!('tip_paise' in b)) throw new L.HttpError(503, 'Tips need database migration 038', 'needs_migration');
  if (b.status !== 'completed') throw new L.HttpError(409, 'You can tip once the booking is complete', 'bad_state');
  const amount = Math.round(Number(body.amount_paise));
  if (!Number.isFinite(amount) || amount < TIP_MIN || amount > TIP_MAX) throw new L.HttpError(400, 'A tip is between Rs.20 and Rs.2000', 'bad_amount');
  return { b, caller, amount };
}

// Tips go to the sitter in full: no commission is taken.
async function addTip(b, amount, ref, mode) {
  const done = await L.rest('payment_events?select=id&kind=eq.tipped&gateway_ref=eq.' + encodeURIComponent(ref));
  const fresh = await L.loadBooking(b.id);
  if (done?.length) return fresh;
  await L.rest('payment_events', 'POST', { booking_id: b.id, kind: 'tipped', amount_paise: amount, gateway_ref: ref, note: mode === 'simulated' ? 'Simulated test tip' : 'Tip for the host' }, 'return=minimal');
  const updated = await L.updateBooking(b.id, { tip_paise: (fresh.tip_paise || 0) + amount, sitter_payout_paise: (fresh.sitter_payout_paise || 0) + amount });
  if (fresh.payout_status === 'paid') await L.logEvent(b.id, 'tip_unpaid', amount, ref, 'The payout was already paid: pay this tip separately');
  await L.notify(await L.sitterUserId(b), 'tip_received', 'You got a ' + rupees(amount) + ' tip',
    'The parent tipped you ' + rupees(amount) + ' for booking ' + (b.booking_ref || '') + '. All of it goes to you with your payout.', b.id);
  return updated;
}
const tipResult = (b, amount) => ({ ok: true, purpose: 'tip', amount, tip_paise: b.tip_paise, status: b.status });

// A payout is owed once the service is done, or when a cancellation kept a fee
// for the sitter and the parent's refund has gone out.
const payoutEarned = (b) => b.status === 'completed'
  || (b.status === 'cancelled' && (b.refund_percentage ?? 100) < 100 && (b.refunded_amount_paise || 0) >= (b.refund_amount_paise || 0));

async function notifyAdmins(type, title, body, bookingId) {
  for (const a of await L.rest('users?select=id&is_admin=eq.true') || []) await L.notify(a.id, type, title, body, bookingId);
}

// An accepted booking whose money Fursday holds is cancelled only once an admin confirms it.
const needsAdminConfirm = (b) => b.status === 'confirmed' && ['authorized', 'held', 'paid'].includes(b.payment_status);

// Cancels and settles the money. An admin cancels with a full refund unless `usePolicy`
// (a parent's own request, confirmed by an admin) asks for the cancellation policy instead.
async function performCancel(b, { admin, usePolicy, reason: given }) {
  if (!['pending', 'confirmed'].includes(b.status) && !(admin && b.status === 'active')) throw new L.HttpError(409, 'This booking can no longer be cancelled', 'bad_state');
  const reason = String(given || 'Cancelled').slice(0, 300);
  const now = new Date().toISOString();
  const gross = b.gross_amount_paise || 0;
  const policy = await L.policyFor(b);
  const base = { status: 'cancelled', cancellation_reason: reason, cancelled_at: now, payout_status: null };

  if (unpaid(b) || b.payment_status === 'refunded') {
    const updated = await L.updateBooking(b.id, { ...base, refund_percentage: 0, refund_amount_paise: 0 });
    return { ...result(updated), refund_percentage: 0, refund_amount_paise: 0, policy };
  }
  if (b.payment_status === 'authorized') {
    const { booking } = await L.releaseFully(b, reason);
    return { ...result(booking), refund_percentage: 100, refund_amount_paise: gross, outcome: 'voided', policy };
  }
  const full = admin && !usePolicy;
  const pct = full ? 100 : L.refundPercent(b, policy);
  const already = b.refunded_amount_paise || 0;
  const amount = Math.max(0, Math.round(gross * pct / 100) - already);
  const r = await L.refund(b, amount, reason);
  // A refund by hand is owed, not sent: the admin marks it sent from the Bookings tab.
  const refunded = already + (r.manual ? 0 : amount);
  // What the policy keeps is the sitter's cancellation fee, on their own (pre-promo) price.
  const kept = pct < 100 && b.sitter_id
    ? { sitter_payout_paise: Math.round((b.sitter_payout_paise || gross) * (100 - pct) / 100), payout_status: 'on_hold', payout_release_at: L.payoutReleaseAt(b) }
    : null;
  const fields = {
    ...base, ...kept, refund_percentage: pct, refund_amount_paise: Math.round(gross * pct / 100), refunded_amount_paise: refunded,
    payment_status: refunded >= gross && gross > 0 ? 'refunded' : refunded > 0 ? 'partially_refunded' : b.payment_status,
  };
  const updated = await L.updateBooking(b.id, fields);
  // The ledger keeps why the money went where it did: the amount is what was kept.
  await L.logEvent(b.id, 'cancelled', gross - fields.refund_amount_paise, null, (admin ? 'Cancelled by Fursday' : 'Cancelled by the parent') + ': ' + pct + '% refund under the '
    + (full ? 'admin (full refund)' : policy + ' policy') + (kept ? '; the host keeps ' + rupees(kept.sitter_payout_paise) + ' of their price as a cancellation fee' : '') + '. ' + reason);
  if (amount > 0) await L.logEvent(b.id, r.manual ? 'refund_due' : 'refunded', amount, r.ref, (r.manual ? 'Refund by hand: ' : '') + pct + '% refund (' + policy + ' policy). ' + reason);
  return { ...result(updated), refund_percentage: pct, refund_amount_paise: fields.refund_amount_paise, policy, outcome: r.manual ? 'refund_manual' : amount > 0 ? 'refunded' : 'no_refund' };
}

// ── Moving a booking and no-shows (migration 059) ───────────────────────────────────────
// Same numbers as src/bookingChanges.js. Moving is agreed by both sides, never forced, and the
// host's calendar is checked again when the answer is yes. A no-show is settled by the system when
// the evidence is clear (the host never marked "arrived" or never started) and goes to an admin only
// when the two sides disagree.
const RESCHEDULE_MAX = 3, PARENT_NOTICE_HOURS = 24, RESCHEDULE_EXPIRY_HOURS = 24, RESCHEDULE_AHEAD_DAYS = 90;
const NO_SHOW_WAIT_MIN = 30, NO_SHOW_WINDOW_HOURS = 48, HOST_ARRIVED_WAIT_MIN = 15, LATE_NUDGE_MIN = 15, ADMIN_ALERT_MIN = 45;
const NIGHT_SERVICES = ['boarding', 'housesit'];
const TRAVEL_SERVICES = ['walk30', 'walk60', 'dropin', 'housesit'];
const SLOT = /^\d{1,2}:\d{2}(\s*[AP]M)?$/i;
const MIN = 60000;
const isoDay = (v) => String(v || '').slice(0, 10);
const dayMs = (v) => Date.parse(isoDay(v) + 'T00:00:00Z');
const addDays = (v, n) => new Date(dayMs(v) + n * 864e5).toISOString().slice(0, 10);
const nightsBetween = (from, to) => Math.max(0, Math.round((dayMs(to) - dayMs(from)) / 864e5));
const dogsIn = (b) => Math.max(1, Array.isArray(b.pet_ids) ? b.pet_ids.length : 1);
const MOVE_TEXT = { host_paused: 'This host is not taking bookings right now', host_busy: 'The host is not available on that day', host_full: 'The host has no room for those nights' };
const CLEAR_RESCHEDULE = { reschedule_requested_at: null, reschedule_requested_by: null, reschedule_new_date: null, reschedule_new_time: null, reschedule_new_end_date: null, reschedule_reason: null };

async function partyOf(b, caller) {
  if (caller.id && b.pet_parent_id === caller.id) return 'parent';
  if (b.sitter_id && caller.id && caller.id === await L.sitterUserId(b)) return 'host';
  return null;
}
const whatOf = (b) => (SVC[b.service_type] || 'booking') + ' on ' + (b.booking_date || '') + (b.time_slot ? ' at ' + b.time_slot : '');

// A notification of this type already sent for this booking since it was last moved.
async function sentSince(type, b) {
  const rows = await L.rest('notifications?select=*&type=eq.' + type + '&booking_id=eq.' + enc(b.id)) || [];
  if (!b.rescheduled_at) return rows.length > 0;
  const since = new Date(b.rescheduled_at).getTime();
  return rows.some(r => new Date(r.sent_at || r.created_at || 0).getTime() >= since);
}

// Why the host cannot take these dates, or null: paused, a blocked day, or no room on a night.
async function moveProblem(b, date, endDate) {
  const host = (await L.rest('sitter_profiles?select=*&id=eq.' + enc(b.sitter_id)))?.[0];
  if (!host) return null;
  if (host.is_paused) return 'host_paused';
  const stay = NIGHT_SERVICES.includes(b.service_type) && endDate;
  const last = stay ? addDays(endDate, -1) : date;
  try {
    const rows = await L.rest('sitter_availability?select=*&sitter_id=eq.' + enc(b.sitter_id)) || [];
    if (rows.some(a => a.is_available === false && isoDay(a.date) >= date && isoDay(a.date) <= last)) return 'host_busy';
  } catch { /* no availability table yet */ }
  if (stay) {
    const cap = Number(host.home_details?.max_dogs ?? host.max_dogs);
    if (cap > 0) {
      const others = (await L.rest('bookings?select=*&sitter_id=eq.' + enc(b.sitter_id)) || [])
        .filter(o => o.id !== b.id && NIGHT_SERVICES.includes(o.service_type) && ['pending', 'confirmed', 'active'].includes(o.status));
      for (let night = date; night < endDate; night = addDays(night, 1)) {
        const taken = others.filter(o => isoDay(o.booking_date) <= night && night < isoDay(o.end_date || addDays(o.booking_date, 1))).reduce((s, o) => s + dogsIn(o), 0);
        if (taken + dogsIn(b) > cap) return 'host_full';
      }
    }
  }
  return null;
}

// When the host pressed "I've arrived" for this booking, or null.
async function hostArrivedAt(b) {
  const rows = await L.rest('notifications?select=*&type=eq.sitter_arrived&booking_id=eq.' + enc(b.id)) || [];
  const times = rows.map(r => new Date(r.sent_at || r.created_at || 0).getTime()).filter(Boolean);
  return times.length ? new Date(Math.min(...times)) : null;
}

// A host whose second no-show lands within the records is flagged to the admins for a decision.
async function flagRepeatNoShows(b) {
  const rows = (await L.rest('bookings?select=*&sitter_id=eq.' + enc(b.sitter_id)) || []).filter(x => x.no_show_by === 'host' && ['host_refunded', 'host_confirmed'].includes(x.no_show_outcome));
  if (rows.length >= 2) await notifyAdmins('admin_host_strikes', 'Repeat no-shows: ' + rows.length + ' for one host',
    'This host now has ' + rows.length + ' recorded no-shows (latest booking ' + (b.booking_ref || '') + '). Review their account in Admin, Hosts, and decide whether to suspend.', b.id);
}

// Cancels a booking nobody started, because `absent` (host or parent) did not show.
//   host absent:   the parent gets everything back and the host gets a strike.
//   parent absent: the cancellation policy applies (the start has passed, so no refund) and the host keeps their fee.
async function closeNoShow(b, absent, { outcome, note }) {
  const ref = b.booking_ref || '';
  const hostUser = await L.sitterUserId(b);
  const what = whatOf(b);
  let out;
  if (absent === 'host') {
    out = await performCancel(b, { admin: true, reason: 'Host: no-show' + (note ? ' (' + note + ')' : '') });
  } else {
    // An accepted booking whose money is only authorized is captured first, or the host's fee would be released back.
    const cur = b.payment_status === 'authorized' ? (await L.capture(b)) || b : b;
    out = await performCancel(cur, { admin: true, usePolicy: true, reason: 'Parent no-show' + (note ? ' (' + note + ')' : '') });
  }
  await L.updateBooking(b.id, { no_show_reported_at: b.no_show_reported_at || new Date().toISOString(), no_show_by: absent, no_show_outcome: outcome });
  const refunded = out.refund_amount_paise > 0;
  if (absent === 'host') {
    await L.notify(b.pet_parent_id, 'booking_cancelled', 'Sorry, your host did not show: ' + ref,
      'We cancelled your ' + what + ' because the host never started it.' + (refunded ? ' ' + rupees(out.refund_amount_paise) + ' goes back to your original payment method in 5 to 7 working days.' : ' You were not charged.') + ' You can book another host from Explore.', b.id);
    await L.notify(hostUser, 'no_show_closed', 'Booking ' + ref + ' was cancelled: no-show',
      'You did not start ' + what + ', so Fursday cancelled it and the parent was refunded in full. Repeated no-shows can lead to suspension.', b.id);
    await flagRepeatNoShows(b);
  } else {
    await L.notify(b.pet_parent_id, 'no_show_closed', 'Booking ' + ref + ' was closed: no-show',
      'Your host was there but could not start ' + what + ', so it was closed as a no-show. No refund applies under the cancellation policy. If this is wrong, tell us within 24 hours with Need help in Bookings.', b.id);
    await L.notify(hostUser, 'no_show_closed', 'Booking ' + ref + ' closed as a parent no-show',
      'Thanks for waiting. ' + what + ' was closed and you keep your fee for it; it is paid after the usual 24-hour check.', b.id);
  }
  await notifyAdmins('admin_no_show_closed', 'No-show closed: ' + ref, 'The ' + absent + ' did not show for ' + what + '. Closed ' + (outcome === 'host_refunded' || outcome === 'parent_closed' ? 'automatically' : 'by an admin') + (note ? ' (' + note + ')' : '') + '. Nothing to do unless someone contests it.', b.id);
  return out;
}

async function releasePayout(b, note) {
  // Phase 1: a Razorpay Route transfer to the sitter's linked account goes here.
  const updated = await L.updateBooking(b.id, { payout_status: 'ready', released_at: new Date().toISOString() });
  await L.logEvent(b.id, 'released', b.sitter_payout_paise, null, note);
  await L.notify(await L.sitterUserId(b), 'payout_ready', 'Your payout is ready', 'Booking ' + (b.booking_ref || '') + (b.status === 'cancelled' ? ' was cancelled late; your cancellation fee' : ' is complete and its payout') + ' is on its way to your UPI.', b.id);
  try {
    const hostId = await L.sitterUserId(b);
    const host = hostId && (await L.rest('users?select=name&id=eq.' + enc(hostId)))?.[0]?.name || 'the host';
    const net = Math.round((b.sitter_payout_paise || 0) * (100 - (b.commission_pct ?? 15)) / 100);
    await notifyAdmins('admin_payout_due', 'Pay ' + host + ' ' + rupees(net), 'Booking ' + (b.booking_ref || '') + (b.status === 'cancelled' ? ' was cancelled late and the host keeps a fee' : ' is done and its 24-hour check has passed') + '. Transfer ' + rupees(net) + ' to ' + host + ' (UPI is in Admin, Payouts), then press Mark paid so the host is told.', b.id);
  } catch (e) { console.error('admin payout alert failed:', e.message); }
  return updated;
}

async function verifyTip(b, body) {
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = body;
  if (!L.signatureValid(orderId, paymentId, signature)) throw new L.HttpError(400, 'Payment signature is not valid', 'bad_signature');
  const order = await L.razorpay('/orders/' + encodeURIComponent(orderId));
  if (order?.notes?.purpose !== 'tip' || order?.notes?.booking_id !== b.id) throw new L.HttpError(400, 'This payment is for a different order', 'order_mismatch');
  const p = await L.razorpay('/payments/' + encodeURIComponent(paymentId));
  const amount = Number(order.amount);
  if (p.order_id !== orderId || Number(p.amount) !== amount || !['authorized', 'captured'].includes(p.status)) {
    throw new L.HttpError(400, 'Payment does not match this tip', 'payment_mismatch');
  }
  if (p.status === 'authorized') await L.razorpay('/payments/' + encodeURIComponent(paymentId) + '/capture', 'POST', { amount, currency: 'INR' });
  return tipResult(await addTip(b, amount, paymentId, L.gatewayMode(L.razorpayKeys())), amount);
}

// People who started signing up and stopped get three emails from hello@fursday.in,
// about a day apart. Parents are accounts that never added a name; hosts are drafts.
// Step N goes out once the signup is N days old (and only within 30h of that, so old
// abandoned signups are not mailed all at once), at least 20h after the previous one.
const NUDGE_DAY = 24 * L.HOUR, NUDGE_WINDOW = 30 * L.HOUR, NUDGE_GAP = 20 * L.HOUR;
const NUDGE_COPY = {
  parent: ['Finish setting up Fursday', 'Your pet is waiting. Add your name and pet to start booking.'],
  host: ['Finish your host application', 'Your progress is saved. A few minutes and you can start earning.'],
};
const sentAt = (v) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : v + 'Z').getTime();

async function onboardingNudges(now) {
  const q = encodeURIComponent;
  const recent = q(new Date(now - 5 * NUDGE_DAY).toISOString());
  const people = [];
  for (const d of await L.rest('sitter_profiles?select=user_id,created_at&status=eq.draft&created_at=gte.' + recent) || []) {
    people.push({ kind: 'host', userId: d.user_id, since: new Date(d.created_at).getTime() });
  }
  const fresh = (await L.rest('users?select=id,name,email,created_at,is_admin&created_at=gte.' + recent) || [])
    .filter(u => !u.is_admin && u.email && !L.TEST_EMAIL.test(u.email) && (!(u.name || '').trim() || u.name.trim().toLowerCase() === u.email.toLowerCase()));
  const hosts = new Set((fresh.length ? await L.rest('sitter_profiles?select=user_id&user_id=in.(' + fresh.map(u => u.id).join(',') + ')') : []).map(h => h.user_id));
  for (const u of fresh) if (!hosts.has(u.id)) people.push({ kind: 'parent', userId: u.id, since: new Date(u.created_at).getTime() });

  const sent = { parent: 0, host: 0 };
  for (const p of people) {
    const types = [1, 2, 3].map(n => 'onboarding_' + p.kind + '_' + n);
    const prior = await L.rest('notifications?select=type,sent_at&user_id=eq.' + q(p.userId) + '&type=in.(' + types.join(',') + ')') || [];
    const step = prior.length + 1;
    if (step > 3) continue;
    const age = now - p.since;
    if (age < step * NUDGE_DAY || age >= step * NUDGE_DAY + NUDGE_WINDOW) continue;
    const last = Math.max(0, ...prior.map(n => sentAt(n.sent_at || n.created_at)).filter(Number.isFinite));
    if (last && now - last < NUDGE_GAP) continue;
    await L.notify(p.userId, types[step - 1], NUDGE_COPY[p.kind][0], NUDGE_COPY[p.kind][1]);
    sent[p.kind]++;
  }
  return sent;
}

// Once a week, a host who has something waiting gets one short message listing it (in the app and by
// email): an unfinished application, changes our team asked for, booking requests nobody answered, or a
// payout they have not confirmed. Nothing waiting means no message. A draft host is left to the three
// onboarding emails first, and the weekly note stops after 8 sends (about two months) so nobody is nagged forever.
const WEEKLY_GAP = 7 * 24 * L.HOUR - 2 * L.HOUR, WEEKLY_MAX = 8, WEEKLY_DRAFT_AFTER = 4 * NUDGE_DAY;
const istHour = (ms) => new Date(ms + 5.5 * L.HOUR).getUTCHours();
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

async function weeklyHostPending(now) {
  const out = { sent: 0 };
  const hour = istHour(now);
  if (hour < 10 || hour > 19) return out;
  const q = encodeURIComponent;
  const today = new Date(now + 5.5 * L.HOUR).toISOString().slice(0, 10);
  const hosts = (await L.rest('sitter_profiles?select=id,user_id,status,created_at,review_notes&status=in.(draft,needs_changes,active)') || [])
    .filter(h => h.user_id && (h.status !== 'draft' || (now - new Date(h.created_at).getTime() >= WEEKLY_DRAFT_AFTER && now - new Date(h.created_at).getTime() < 60 * NUDGE_DAY)));
  for (const h of hosts) {
    const user = (await L.rest('users?select=*&id=eq.' + q(h.user_id)))?.[0];
    if (!user || user.is_admin || user.is_blocked || (user.email && L.TEST_EMAIL.test(user.email))) continue;
    const prior = await L.rest('notifications?select=sent_at&user_id=eq.' + q(h.user_id) + '&type=eq.host_weekly_pending') || [];
    if (prior.length >= WEEKLY_MAX) continue;
    const last = Math.max(0, ...prior.map(n => sentAt(n.sent_at || n.created_at)).filter(Number.isFinite));
    if (last && now - last < WEEKLY_GAP) continue;

    const lines = [];
    if (h.status === 'draft') lines.push('Your host application is saved but not submitted yet. Open Fursday and finish it so our team can review it.');
    if (h.status === 'needs_changes') lines.push('Our team asked for a change to your application' + (h.review_notes ? ': ' + String(h.review_notes).trim().slice(0, 200) : '') + '. Update your profile and it goes back for review.');
    if (h.status === 'active') {
      const mine = await L.rest('bookings?select=*&sitter_id=eq.' + q(h.id)) || [];
      const requests = mine.filter(b => b.status === 'pending' && String(b.booking_date || '9999').slice(0, 10) >= today
        && !(b.razorpay_order_id && unpaid(b))).length;
      if (requests) lines.push(plural(requests, 'booking request is', 'booking requests are') + ' waiting for your answer. Open Jobs to accept or decline.');
      const unconfirmed = mine.filter(b => b.payout_status === 'paid' && !b.payout_confirmed_at && !b.payout_not_received_at);
      let payouts = 0;
      for (const b of unconfirmed) {
        const asked = await L.rest('notifications?select=id&type=eq.payout_confirm_prompt&booking_id=eq.' + q(b.id) + '&limit=1');
        if (asked?.length) payouts++;
      }
      if (payouts) lines.push(plural(payouts, 'payout needs', 'payouts need') + ' your confirmation. Open Earnings and press Received, or Not received.');
    }
    if (!lines.length) continue;
    await L.notify(h.user_id, 'host_weekly_pending', lines.length > 1 ? 'A few things are waiting for you on Fursday' : 'Something is waiting for you on Fursday', lines.join(' '));
    out.sent++;
  }
  return out;
}

// A parent who finished a booking is nudged once, a week later, to book the same host again (one tap in the app).
// Only bookings that ended 7 to 9 days ago, only between 10:00 and 19:59 IST, at most one nudge per parent every 14 days.
const REBOOK_AFTER = 7 * 24 * L.HOUR, REBOOK_WINDOW = 2 * 24 * L.HOUR, REBOOK_GAP = 14 * 24 * L.HOUR;
const TEAM_EMAIL = /@(example\.com|fursday\.in)$/i;
const isTeamUser = (u) => !!(u && (u.is_team || u.is_admin || (u.email && TEAM_EMAIL.test(u.email))));

async function rebookNudges(now) {
  const out = { sent: 0 };
  const hour = istHour(now);
  if (hour < 10 || hour > 19) return out;
  const q = encodeURIComponent;
  const done = (await L.rest('bookings?select=*&status=eq.completed&order=booking_date.desc&limit=500') || [])
    .filter(b => b.service_type !== 'meet_greet' && b.sitter_id && b.pet_parent_id);
  for (const b of done) {
    const end = L.scheduledEnd(b);
    const age = end ? now - end.getTime() : -1;
    if (!(age >= REBOOK_AFTER && age < REBOOK_AFTER + REBOOK_WINDOW)) continue;
    if ((await L.rest('notifications?select=id&type=eq.rebook_nudge&booking_id=eq.' + q(b.id) + '&limit=1'))?.length) continue;
    const parent = (await L.rest('users?select=*&id=eq.' + q(b.pet_parent_id)))?.[0];
    if (!parent || isTeamUser(parent) || parent.is_blocked) continue;
    const recent = await L.rest('notifications?select=sent_at&user_id=eq.' + q(b.pet_parent_id) + '&type=eq.rebook_nudge') || [];
    const last = Math.max(0, ...recent.map(n => sentAt(n.sent_at)).filter(Number.isFinite));
    if (last && now - last < REBOOK_GAP) continue;
    const host = (await L.rest('sitter_profiles?select=id,user_id,status,is_paused&id=eq.' + q(b.sitter_id)))?.[0];
    if (!host || host.status !== 'active' || host.is_paused) continue;
    const later = (await L.rest('bookings?select=id,status,created_at&pet_parent_id=eq.' + q(b.pet_parent_id) + '&sitter_id=eq.' + q(b.sitter_id)) || [])
      .some(x => x.id !== b.id && x.status !== 'cancelled' && new Date(x.created_at).getTime() > new Date(b.created_at).getTime());
    if (later) continue;
    const hostName = (await L.rest('users?select=name&id=eq.' + q(host.user_id)))?.[0]?.name?.trim().split(/\s+/)[0] || 'your host';
    const petName = b.pet_id ? (await L.rest('pet_profiles?select=name&id=eq.' + q(b.pet_id)))?.[0]?.name : null;
    const what = SVC[b.service_type] || 'booking';
    await L.notify(b.pet_parent_id, 'rebook_nudge', 'Book ' + hostName + ' again?',
      'Want another ' + what + ' for ' + (petName || 'your baby') + ' with ' + hostName + '? Book again in one tap, or set up a weekly plan so the time is always yours.', b.id);
    out.sent++;
  }
  return out;
}

// Admin growth page: the funnel, where people came from, host reply time. Team accounts are left out of every number.
const PAID_STATES = ['authorized', 'held', 'paid', 'partially_refunded', 'refunded'];
const ACCEPTED_STATES = ['confirmed', 'active', 'completed'];
const quantile = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const tally = (xs) => xs.reduce((m, k) => { m[k] = (m[k] || 0) + 1; return m; }, {});

async function restAll(path) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = await L.rest(path + '&order=id&limit=1000&offset=' + from) || [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const WALK_TYPES = ['walk30', 'walk60'];

async function growthReport(days, now) {
  const sinceMs = now - days * 24 * L.HOUR;
  const since = encodeURIComponent(new Date(sinceMs).toISOString());
  const inWin = (v) => new Date(v).getTime() >= sinceMs;
  let users;
  try { users = await restAll('users?select=id,name,email,is_admin,is_team,signup_source,heard_from,created_at'); } catch (e) {
    if (/is_team|signup_source|heard_from|column/i.test(e.message)) return { ok: true, needs_migration: true };
    throw e;
  }
  const team = new Set(users.filter(isTeamUser).map(u => u.id));
  let events;
  try { events = await restAll('app_events?select=id,name,session_id,user_id,sitter_id,src,meta,created_at&created_at=gte.' + since); } catch (e) {
    if (/app_events|relation|schema cache|does not exist/i.test(e.message)) return { ok: true, needs_migration: true };
    throw e;
  }
  events = events.filter(e => inWin(e.created_at) && !(e.user_id && team.has(e.user_id)));
  const sessionsOf = (name) => new Set(events.filter(e => e.name === name).map(e => e.session_id || e.id));
  const bookings = (await restAll('bookings?select=id,created_at,status,payment_status,razorpay_order_id,pet_parent_id,sitter_id,service_type,commission_pct,service_fee_pct,gross_amount_paise,sitter_payout_paise,tip_paise&created_at=gte.' + since))
    .filter(b => inWin(b.created_at) && !team.has(b.pet_parent_id));
  const answers = (await restAll('notifications?select=booking_id,type,sent_at&type=in.(booking_accepted,booking_declined)')) || [];
  const answeredAt = {};
  for (const n of answers) { const t = sentAt(n.sent_at); if (n.booking_id && Number.isFinite(t) && !(answeredAt[n.booking_id] <= t)) answeredAt[n.booking_id] = t; }
  const acceptedIds = new Set(answers.filter(n => n.type === 'booking_accepted').map(n => n.booking_id));
  const paid = (b) => PAID_STATES.includes(b.payment_status);

  const accepted = bookings.filter(b => ACCEPTED_STATES.includes(b.status) || acceptedIds.has(b.id));
  const answered = bookings.filter(b => answeredAt[b.id]);
  const waits = answered.map(b => (answeredAt[b.id] - new Date(b.created_at).getTime()) / 60000).filter(m => m >= 0);
  const waitingOver24h = bookings.filter(b => b.status === 'pending' && !answeredAt[b.id] && now - new Date(b.created_at).getTime() > 24 * L.HOUR).length;
  // Requests the host could have answered by now: at least 2h old, not waiting on the parent's payment, not cancelled unanswered.
  const due = bookings.filter(b => now - new Date(b.created_at).getTime() >= 2 * L.HOUR && !(b.razorpay_order_id && !paid(b)) && !(b.status === 'cancelled' && !answeredAt[b.id]));
  const quick = due.filter(b => answeredAt[b.id] && answeredAt[b.id] - new Date(b.created_at).getTime() <= 2 * L.HOUR);
  const reply = {
    n: waits.length, median_min: quantile(waits, 0.5) == null ? null : Math.round(quantile(waits, 0.5)),
    p90_min: quantile(waits, 0.9) == null ? null : Math.round(quantile(waits, 0.9)),
    due_2h: due.length, within_2h: quick.length,
    within_2h_pct: due.length ? Math.round(100 * quick.length / due.length) : null,
    answered: answered.length, accepted: answered.filter(b => acceptedIds.has(b.id)).length,
    waiting_over_24h: waitingOver24h,
  };

  const fresh = users.filter(u => !team.has(u.id) && inWin(u.created_at));
  const bookedBy = new Set(bookings.map(b => b.pet_parent_id));
  const paidBy = new Set(bookings.filter(paid).map(b => b.pet_parent_id));
  const landings = tally(events.filter(e => e.name === 'landing').map(e => e.src || 'untagged'));
  const spendSetting = (await L.rest('app_settings?select=value&key=eq.growth_spend&limit=1') || [])[0]?.value;
  let spend = {};
  try { spend = JSON.parse(spendSetting || '{}') || {}; } catch { spend = {}; }
  const bySrc = {};
  const row = (src) => (bySrc[src] = bySrc[src] || { src, landings: 0, signups: 0, requested: 0, paid: 0, spend: Number(spend[src]) || 0 });
  for (const [src, n] of Object.entries(landings)) row(src).landings = n;
  for (const u of fresh) {
    const r = row(u.signup_source || 'untagged');
    r.signups++; if (bookedBy.has(u.id)) r.requested++; if (paidBy.has(u.id)) r.paid++;
  }
  for (const src of Object.keys(spend)) row(src);

  const hostRows = (await restAll('sitter_profiles?select=*')).filter(h => !team.has(h.user_id));
  const allBookings = await restAll('bookings?select=id,pet_parent_id,sitter_id,status,payment_status,booking_date,created_at');
  const parents = {};
  for (const b of allBookings) {
    if (team.has(b.pet_parent_id)) continue;
    const p = (parents[b.pet_parent_id] = parents[b.pet_parent_id] || { done: 0, live: 0 });
    if (b.status === 'completed') p.done++;
    if (b.status !== 'cancelled') p.live++;
  }
  const finished = Object.values(parents).filter(p => p.done >= 1);
  const setting = (await L.rest('app_settings?select=value&key=eq.online_payments&limit=1') || [])[0]?.value;

  // Boarding against walks: how many requests turn into a payment.
  const rate = (types) => { const xs = bookings.filter(b => types.includes(b.service_type)); return { requested: xs.length, paid: xs.filter(paid).length, parents: new Set(xs.filter(paid).map(b => b.pet_parent_id)).size }; };
  // Hosts in one area: live, not paused (approval needs every required item, so live means complete).
  const live = hostRows.filter(h => h.status === 'active' && !h.is_paused);
  const areas = tally(live.map(h => (h.base_area || 'No area set').trim()));
  const bestArea = Object.entries(areas).filter(([a]) => a !== 'No area set').sort((a, b) => b[1] - a[1])[0];
  // Hosts whose own link brought a family that then booked them.
  const hostTag = {};
  for (const h of hostRows) if (h.share_slug) hostTag[('host-' + h.share_slug).toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 60)] = h.id;
  const familiesBy = {};
  for (const u of users) if (!team.has(u.id) && hostTag[u.signup_source]) (familiesBy[hostTag[u.signup_source]] = familiesBy[hostTag[u.signup_source]] || new Set()).add(u.id);
  const bringing = Object.entries(familiesBy).filter(([hostId, set]) => allBookings.some(b => b.sitter_id === hostId && set.has(b.pet_parent_id) && b.status !== 'cancelled')).length;
  // Do families rebook within 30 days of their first finished booking?
  const todayMs = dayMs(new Date(now + 5.5 * L.HOUR).toISOString());
  const eligible = []; let rebooked = 0;
  const byParent = {};
  for (const b of allBookings) if (!team.has(b.pet_parent_id)) (byParent[b.pet_parent_id] = byParent[b.pet_parent_id] || []).push(b);
  for (const list of Object.values(byParent)) {
    const first = list.filter(b => b.status === 'completed' && Number.isFinite(dayMs(b.booking_date))).sort((a, b) => dayMs(a.booking_date) - dayMs(b.booking_date))[0];
    if (!first || todayMs - dayMs(first.booking_date) < 30 * 24 * L.HOUR) continue;
    eligible.push(first);
    if (list.some(b => b.id !== first.id && (b.status === 'completed' || paid(b)) && dayMs(b.booking_date) > dayMs(first.booking_date) && dayMs(b.booking_date) <= dayMs(first.booking_date) + 30 * 24 * L.HOUR)) rebooked++;
  }
  // Leakage: pairs that booked twice or more, then went quiet for 45 days while both are still active.
  const pairs = {};
  for (const b of allBookings) if (!team.has(b.pet_parent_id) && b.sitter_id) (pairs[b.pet_parent_id + '|' + b.sitter_id] = pairs[b.pet_parent_id + '|' + b.sitter_id] || []).push(b);
  const hostById = Object.fromEntries(hostRows.map(h => [h.id, h]));
  const userById = Object.fromEntries(users.map(u => [u.id, u]));
  let repeatPairs = 0, leaked = 0;
  for (const [key, list] of Object.entries(pairs)) {
    if (list.filter(b => b.status === 'completed').length < 2) continue;
    const [parentId, hostId] = key.split('|');
    if (hostById[hostId]?.status !== 'active' || userById[parentId]?.is_blocked) continue;
    repeatPairs++;
    const last = Math.max(...list.filter(b => b.status !== 'cancelled').map(b => dayMs(b.booking_date) || new Date(b.created_at).getTime()));
    if (now - last > 45 * 24 * L.HOUR) leaked++;
  }
  // What Fursday keeps on a finished booking after the gateway, scaled to a Rs.400 host price.
  const GATEWAY = 0.025;
  const scaled = bookings.filter(b => b.status === 'completed' && b.sitter_payout_paise > 0).map(b => {
    const hostNet = (b.sitter_payout_paise - (b.tip_paise || 0)) * (100 - (b.commission_pct ?? 15)) / 100;
    const keeps = (b.gross_amount_paise || 0) - (b.tip_paise || 0) - hostNet - (b.gross_amount_paise || 0) * GATEWAY;
    return keeps / (b.sitter_payout_paise - (b.tip_paise || 0)) * 40000 / 100;
  });
  // Do Fursday Verified hosts get more requests per profile view?
  const verifiedIds = new Set(hostRows.filter(h => h.fursday_verified_at).map(h => h.id));
  const views = events.filter(e => e.name === 'profile_view' && e.sitter_id);
  const lift = { views_v: views.filter(e => verifiedIds.has(e.sitter_id)).length, views_n: views.filter(e => !verifiedIds.has(e.sitter_id)).length,
    req_v: bookings.filter(b => verifiedIds.has(b.sitter_id)).length, req_n: bookings.filter(b => b.sitter_id && !verifiedIds.has(b.sitter_id)).length };

  return {
    ok: true, days, since: new Date(sinceMs).toISOString(), online_payments: setting === 'on' ? 'on' : 'off',
    funnel: {
      landed: sessionsOf('landing').size, profile_viewed: sessionsOf('profile_view').size, requested: bookings.length,
      checkout: bookings.filter(b => b.razorpay_order_id).length, paid: bookings.filter(paid).length, accepted: accepted.length,
    },
    reply,
    sources: Object.values(bySrc).sort((a, b) => b.signups - a.signups || b.landings - a.landings),
    heard: tally(fresh.map(u => u.heard_from).filter(Boolean)),
    picks: tally(events.filter(e => e.name === 'pick_reason').map(e => e.meta?.reason).filter(Boolean)),
    hosts: tally(hostRows.map(h => h.status)),
    people: { parents_joined: fresh.length, parents_requested: bookedBy.size, parents_paid: paidBy.size },
    repeat: { completed_parents: finished.length, repeat_parents: finished.filter(p => p.live >= 2).length },
    measures: {
      boarding: rate(['boarding']), walk: rate(WALK_TYPES),
      cluster: { area: bestArea ? bestArea[0] : null, hosts: bestArea ? bestArea[1] : 0, live: live.length },
      host_link_hosts: bringing,
      rebook30: { eligible: eligible.length, rebooked },
      leakage: { pairs: repeatPairs, leaked },
      keep_per_400: { n: scaled.length, rupees: scaled.length ? Math.round(scaled.reduce((a, x) => a + x, 0) / scaled.length) : null },
      verified_lift: lift,
    },
    team: users.filter(isTeamUser).map(u => ({ id: u.id, name: u.name || u.email || 'Unnamed', locked: !u.is_team })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

const actions = {
  async 'create-order'(req, body) {
    const caller = await L.callerFrom(req);
    let list;
    try { list = await payable(caller, requestedIds(body)); } catch (e) {
      if (e.code === 'needs_migration') return { ok: true, mode: 'unavailable', reason: 'needs_migration' };
      throw e;
    }
    const amount = sum(list);
    const keys = await checkoutKeys(caller);
    const mode = amount === 0 ? 'free' : amount < 100 ? 'none_due' : keys ? null : L.TEST_EMAIL.test(caller.email) ? 'simulated' : 'unavailable';
    if (mode) {
      if (mode !== 'simulated') await alertHostOnce(list);
      return { ok: true, mode, amount };
    }
    const first = list[0];
    const reply = (orderId) => ({
      ok: true, mode: L.gatewayMode(keys), order_id: orderId, key_id: keys.id, amount, currency: 'INR', booking_ref: first.booking_ref,
      ...(list.length > 1 ? { booking_ids: list.map(b => b.id) } : null),
    });
    // Opening the payment page again must not strand a payment made on the earlier visit: look at the old
    // order first, record it if it was paid, and reuse it while it is still open.
    const prior = first.razorpay_order_id;
    if (prior && list.every(b => b.razorpay_order_id === prior)) {
      try {
        if (await reconcileOrder(first)) throw new L.HttpError(409, 'This booking is already paid', 'already_paid');
        const old = await L.razorpay('/orders/' + enc(prior));
        if (old && Number(old.amount) === amount && ['created', 'attempted'].includes(old.status)) return reply(prior);
      } catch (e) { if (e.code === 'already_paid') throw e; }
    }
    const order = await L.razorpay('/orders', 'POST', {
      amount, currency: 'INR', receipt: String((list.length > 1 ? 'plan-' : '') + (first.booking_ref || first.id)).slice(0, 40),
      notes: { booking_id: first.id, bookings: String(list.length), purpose: 'booking' },
      payment: { capture: 'manual', capture_options: { automatic_expiry_period: 12, manual_expiry_period: L.HOLD_HOURS * 60, refund_speed: 'normal' } },
    });
    for (const b of list) await L.updateBooking(b.id, { razorpay_order_id: order.id });
    return reply(order.id);
  },

  async verify(req, body) {
    if (body.purpose === 'tip') return verifyTip((await tippable(req, { ...body, amount_paise: TIP_MIN })).b, body);
    const b = await L.loadBooking(requestedIds(body)[0]);
    const caller = await asParent(req, b);
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = body;
    if (!b.razorpay_order_id || orderId !== b.razorpay_order_id) {
      if (!unpaid(b) && b.payment_id === paymentId) return result(b);
      throw new L.HttpError(400, 'This payment is for a different order', 'order_mismatch');
    }
    const group = (await L.rest('bookings?select=*&razorpay_order_id=eq.' + encodeURIComponent(orderId)) || []).filter(x => x.pet_parent_id === caller.id);
    if (group.every(x => !unpaid(x) && x.payment_id === paymentId)) return groupResult(group);
    if (group.some(x => !unpaid(x))) throw new L.HttpError(409, 'This booking is already paid', 'already_paid');
    if (!L.signatureValid(orderId, paymentId, signature)) throw new L.HttpError(400, 'Payment signature is not valid', 'bad_signature');
    const p = await L.razorpay('/payments/' + encodeURIComponent(paymentId));
    if (p.order_id !== orderId || Number(p.amount) !== sum(group) || !['authorized', 'captured'].includes(p.status)) {
      throw new L.HttpError(400, 'Payment does not match this booking', 'payment_mismatch');
    }
    return groupResult(await markAuthorized(group, { payment_id: paymentId, payment_mode: L.gatewayMode(L.razorpayKeys()) }));
  },

  // Admin self-test: does Razorpay accept our keys, did a signed webhook ever reach us, and which paid-looking
  // bookings are still waiting to be recorded. Never returns a key or secret.
  async 'gateway-check'(req) {
    if (!(await L.isAdmin(await L.callerFrom(req)))) throw new L.HttpError(403, 'Admins only', 'forbidden');
    const keys = L.razorpayKeys();
    const out = { ok: true, keys_set: !!keys, mode: keys ? L.gatewayMode(keys) : null, keys_accepted: null, error: null, webhook_secret_set: !!process.env.RAZORPAY_WEBHOOK_SECRET, last_webhook_ok_at: null, waiting: [] };
    if (keys) {
      try { await L.razorpay('/payments?count=1'); out.keys_accepted = true; }
      catch (e) { out.keys_accepted = false; out.error = e.message; }
    }
    try { out.last_webhook_ok_at = (await L.rest('app_settings?select=value&key=eq.razorpay_last_webhook_ok&limit=1') || [])[0]?.value || null; } catch { /* table or row missing */ }
    const since = Date.now() - 7 * 24 * L.HOUR;
    out.waiting = (await L.rest('bookings?select=id,booking_ref,gross_amount_paise,created_at,status,payment_status,razorpay_order_id&status=in.(pending,confirmed)') || [])
      .filter(b => b.razorpay_order_id && unpaid(b) && b.created_at && new Date(b.created_at).getTime() > since)
      .map(b => ({ id: b.id, ref: b.booking_ref, amount_paise: b.gross_amount_paise, created_at: b.created_at }));
    return out;
  },

  async 'check-payment'(req, body) {
    const b = await L.loadBooking(requestedIds(body)[0]);
    const caller = await L.callerFrom(req);
    if (b.pet_parent_id !== caller.id && !(await L.isAdmin(caller))) throw new L.HttpError(403, 'This is not your booking', 'forbidden');
    if (!unpaid(b)) return { ok: true, recorded: true, payment_status: b.payment_status };
    if (!L.razorpayKeys()) return { ok: true, recorded: false };
    const rows = await reconcileOrder(b);
    return rows ? { ...groupResult(rows), recorded: true } : { ok: true, recorded: false, payment_status: b.payment_status };
  },

  async simulate(req, body) {
    const caller = await L.callerFrom(req);
    if (!L.TEST_EMAIL.test(caller.email)) throw new L.HttpError(403, 'Test payments are only for test accounts', 'not_test_account');
    if (L.razorpayKeys()) throw new L.HttpError(409, 'Razorpay is switched on; use the real checkout', 'gateway_on');
    if (body.purpose === 'tip') {
      const { b, amount } = await tippable(req, body);
      return tipResult(await addTip(b, amount, 'sim_tip_' + b.id.slice(0, 8) + '_' + Date.now().toString(36), 'simulated'), amount);
    }
    const list = await payable(caller, requestedIds(body));
    return groupResult(await markAuthorized(list, { payment_id: 'sim_' + list[0].id.slice(0, 8) + '_' + Date.now().toString(36), payment_mode: 'simulated' }));
  },

  async tip(req, body) {
    const { b, caller, amount } = await tippable(req, body);
    const keys = await checkoutKeys(caller);
    if (!keys) return { ok: true, mode: L.TEST_EMAIL.test(caller.email) ? 'simulated' : 'unavailable', amount };
    const order = await L.razorpay('/orders', 'POST', {
      amount, currency: 'INR', receipt: ('tip-' + (b.booking_ref || b.id)).slice(0, 40),
      notes: { booking_id: b.id, purpose: 'tip' }, payment: { capture: 'automatic' },
    });
    return { ok: true, mode: L.gatewayMode(keys), order_id: order.id, key_id: keys.id, amount, currency: 'INR', booking_ref: b.booking_ref };
  },

  async capture(req, body) {
    const b = await L.loadBooking(body.booking_id);
    const { admin } = await asSitterOrAdmin(req, b);
    if (!admin && (await L.rest('sitter_profiles?select=status&id=eq.' + encodeURIComponent(b.sitter_id)))?.[0]?.status === 'suspended') {
      throw new L.HttpError(403, 'Your host account is suspended. Contact support@fursday.in.', 'host_suspended');
    }
    if (['cancelled', 'completed'].includes(b.status)) throw new L.HttpError(409, 'This booking is ' + b.status, 'bad_state');
    if (b.status === 'pending' && await L.seriesPaused(b)) throw new L.HttpError(409, 'The parent paused this weekly plan', 'plan_paused');
    return result(await L.capture(b));
  },

  async 'release-hold'(req, body) {
    const b = await L.loadBooking(body.booking_id);
    const { admin } = await asSitterOrAdmin(req, b);
    if (b.status === 'completed') throw new L.HttpError(409, 'A completed booking is paid out, not released', 'bad_state');
    // A host cancelling a paid, accepted job asks Fursday to confirm it (request-cancel).
    if (!admin && needsAdminConfirm(b)) throw new L.HttpError(409, 'Ask Fursday to cancel this paid booking: send a cancellation request', 'needs_request');
    const reason = String(body.reason || 'The host could not take this booking').slice(0, 300);
    const { booking, outcome } = await L.releaseFully(b, reason);
    return { ...result(booking), outcome };
  },

  async 'release-payout'(req, body) {
    const b = await L.loadBooking(body.booking_id);
    if (!(await L.isAdmin(await L.callerFrom(req)))) throw new L.HttpError(403, 'Only Fursday can release a payout early', 'forbidden');
    if (!['on_hold', 'disputed'].includes(b.payout_status)) throw new L.HttpError(409, 'This payout is not on hold', 'bad_state');
    if (!payoutEarned(b)) throw new L.HttpError(409, 'The service has not been completed yet', 'bad_state');
    const note = String(body.reason || 'Released early by Fursday').slice(0, 300);
    return result(await releasePayout(b, note));
  },

  // Admin correction of a booking's money record. It changes no money at Razorpay:
  // the admin sends any refund or payout by hand first, then records it here. The
  // old and new values and the reason are kept as an 'adjusted' ledger entry.
  async adjust(req, body) {
    const b = await L.loadBooking(body.booking_id);
    const caller = await L.callerFrom(req);
    if (!(await L.isAdmin(caller))) throw new L.HttpError(403, 'Only Fursday can correct the money record', 'forbidden');
    const reason = String(body.reason || '').trim();
    if (reason.length < 5) throw new L.HttpError(400, 'Give a reason of at least 5 characters', 'bad_reason');
    const changes = body.changes && typeof body.changes === 'object' ? body.changes : {};
    const fields = {};
    for (const [key, raw] of Object.entries(changes)) {
      if (key === 'payment_status' && GATEWAY_STATES.includes(raw)) throw new L.HttpError(400, 'Card hold, charged and released are set only by the payment flow', 'gateway_state');
      const rule = ADJUSTABLE[key];
      if (!rule) throw new L.HttpError(400, key + ' cannot be changed here', 'bad_field');
      const value = rule(raw);
      if (value === undefined) throw new L.HttpError(400, 'Not a valid value for ' + key, 'bad_value');
      if (value !== (b[key] ?? null)) fields[key] = value;
    }
    if (!Object.keys(fields).length) throw new L.HttpError(400, 'Nothing changed', 'no_change');
    // Recording a refund sent moves the payment status with it, as "Mark refund sent" does.
    if ('refunded_amount_paise' in fields && !('payment_status' in changes) && CHARGED.includes(b.payment_status)) {
      const gross = (fields.gross_amount_paise ?? b.gross_amount_paise) || 0;
      const status = fields.refunded_amount_paise >= gross && gross > 0 ? 'refunded' : fields.refunded_amount_paise > 0 ? 'partially_refunded' : 'paid';
      if (status !== b.payment_status && !(status === 'paid' && b.payment_status === 'held')) fields.payment_status = status;
    }
    const unsafe = unsafeCorrection(b, fields);
    if (unsafe) throw new L.HttpError(409, unsafe, 'unsafe');
    const updated = await L.updateBooking(b.id, fields);
    const diff = Object.keys(fields).map(k => k + ': ' + show(k, b[k]) + ' → ' + show(k, fields[k])).join('; ');
    // A correction without its history entry is not allowed to stand.
    try {
      await L.rest('payment_events', 'POST', { booking_id: b.id, kind: 'adjusted', amount_paise: null, gateway_ref: null, note: diff + '. Reason: ' + reason.slice(0, 400) + ' (by ' + (caller.email || 'admin') + ')' }, 'return=minimal');
    } catch (e) {
      await L.updateBooking(b.id, Object.fromEntries(Object.keys(fields).map(k => [k, b[k] ?? null]))).catch(err => console.error('adjust undo failed:', err.message));
      throw new L.HttpError(500, 'Could not save the history entry, so nothing was changed: ' + e.message, 'not_recorded');
    }
    try {
      await L.rest('admin_audit_logs', 'POST', {
        admin_id: caller.id, action: 'money_override', resource_type: 'booking', resource_id: b.id,
        old_value: JSON.stringify(Object.fromEntries(Object.keys(fields).map(k => [k, b[k] ?? null]))),
        new_value: JSON.stringify({ ...fields, reason }),
      }, 'return=minimal');
    } catch (e) { console.error('audit log failed:', e.message); }
    return { ...result(updated), changed: Object.keys(fields) };
  },

  async cancel(req, body) {
    const b = await L.loadBooking(body.booking_id);
    const caller = await L.callerFrom(req);
    const admin = b.pet_parent_id !== caller.id && await L.isAdmin(caller);
    if (b.pet_parent_id !== caller.id && !admin) throw new L.HttpError(403, 'This is not your booking', 'forbidden');
    // A paid, accepted booking is cancelled only after Fursday confirms it (request-cancel).
    if (!admin && needsAdminConfirm(b)) throw new L.HttpError(409, 'Ask Fursday to cancel this paid booking: send a cancellation request', 'needs_request');
    return performCancel(b, { admin, reason: body.reason });
  },

  // A paid and accepted booking is cancelled by Fursday, not by a tap: the parent or the host asks, an admin confirms.
  async 'request-cancel'(req, body) {
    const b = await L.loadBooking(body.booking_id);
    const caller = await L.callerFrom(req);
    const host = b.sitter_id && caller.id && caller.id === await L.sitterUserId(b);
    const by = b.pet_parent_id === caller.id ? 'parent' : host ? 'host' : null;
    if (!by) throw new L.HttpError(403, 'This is not your booking', 'forbidden');
    if (!needsAdminConfirm(b)) throw new L.HttpError(409, 'This booking can be cancelled directly', 'bad_state');
    if (b.cancel_requested_at) return { ...result(b), requested: true, already: true };
    const reason = String(body.reason || '').trim().slice(0, 300);
    if (reason.length < 3) throw new L.HttpError(400, 'Please say why', 'bad_request');
    const at = new Date().toISOString();
    try { await L.updateBooking(b.id, { cancel_requested_at: at, cancel_requested_by: by, cancel_request_reason: reason }); }
    catch (e) { console.error('cancel request columns missing (migration 057):', e.message); }
    const policy = await L.policyFor(b);
    const pct = by === 'host' ? 100 : L.refundPercent(b, policy);
    await L.logEvent(b.id, 'cancel_requested', null, null, 'The ' + by + ' asked to cancel: ' + reason + ' (refund would be ' + pct + '%)');
    const what = (SVC[b.service_type] || 'booking') + ' on ' + (b.booking_date || '') + ' ' + (b.time_slot || '');
    await notifyAdmins('admin_cancel_request', 'Cancellation request ' + (b.booking_ref || ''),
      'The ' + by + ' asked to cancel ' + what + ' (paid ' + rupees(b.gross_amount_paise) + '). Reason: ' + reason + '. Confirm or decline in Admin, Bookings. Refund if confirmed: ' + pct + '%.', b.id);
    const other = by === 'parent' ? await L.sitterUserId(b) : b.pet_parent_id;
    if (other) await L.notify(other, 'cancel_requested', 'Cancellation requested ' + (b.booking_ref || ''),
      'The ' + (by === 'parent' ? 'pet parent' : 'host') + ' asked to cancel ' + what + '. The booking stays on until Fursday confirms.', b.id);
    await L.notify(caller.id, 'cancel_requested', 'Cancellation request sent ' + (b.booking_ref || ''),
      'Fursday will confirm your cancellation of ' + what + ' shortly. The booking stays on until then.' + (by === 'parent' ? ' If confirmed you get ' + pct + '% back.' : ' If confirmed the parent is refunded in full.'), b.id);
    return { ...result(b), requested: true, refund_percentage: pct };
  },

  async 'decide-cancel'(req, body) {
    const caller = await L.callerFrom(req);
    if (!(await L.isAdmin(caller))) throw new L.HttpError(403, 'Admins only', 'forbidden');
    const b = await L.loadBooking(body.booking_id);
    const asked = b.cancel_requested_by;
    if (!b.cancel_requested_at || !asked) throw new L.HttpError(409, 'There is no cancellation request on this booking', 'no_request');
    if (b.status !== 'confirmed') throw new L.HttpError(409, 'This booking can no longer be cancelled', 'bad_state');
    const note = String(body.note || '').trim().slice(0, 300);
    const requester = asked === 'parent' ? b.pet_parent_id : await L.sitterUserId(b);
    const what = (SVC[b.service_type] || 'booking') + ' on ' + (b.booking_date || '') + ' ' + (b.time_slot || '');
    const clear = { cancel_requested_at: null, cancel_requested_by: null, cancel_request_reason: null };
    if (body.approve === false) {
      await L.updateBooking(b.id, clear);
      await L.logEvent(b.id, 'cancel_declined', null, null, 'Fursday did not approve the ' + asked + '’s cancellation request' + (note ? ': ' + note : '') + ' (by ' + (caller.email || 'admin') + ')');
      for (const id of [b.pet_parent_id, await L.sitterUserId(b)]) {
        if (id) await L.notify(id, 'cancel_declined', 'Booking stays on ' + (b.booking_ref || ''),
          'Fursday did not approve the cancellation of ' + what + '. The booking is still confirmed.' + (note ? ' ' + note : ''), b.id);
      }
      return { ...result(await L.loadBooking(b.id)), declined: true };
    }
    // A parent's request follows the cancellation policy; a host's request refunds the parent in full.
    const out = await performCancel(b, { admin: true, usePolicy: asked === 'parent', reason: (asked === 'host' ? 'Host: ' : '') + (b.cancel_request_reason || 'Cancelled') });
    await L.updateBooking(b.id, clear).catch(() => {});
    const refundRs = rupees(out.refund_amount_paise);
    const refundLine = out.refund_amount_paise > 0 ? ' ' + refundRs + ' (' + out.refund_percentage + '%) goes back to the original payment method in 5 to 7 working days.' : ' No refund applies under the cancellation policy.';
    await L.notify(b.pet_parent_id, 'booking_cancelled', 'Cancellation confirmed ' + (b.booking_ref || ''), 'Fursday confirmed the cancellation of ' + what + '.' + refundLine + (note ? ' ' + note : ''), b.id);
    const hostUser = await L.sitterUserId(b);
    if (hostUser) await L.notify(hostUser, 'booking_cancelled', 'Cancellation confirmed ' + (b.booking_ref || ''), 'Fursday confirmed the cancellation of ' + what + '.' + (note ? ' ' + note : ''), b.id);
    if (requester && requester !== b.pet_parent_id && requester !== hostUser) await L.notify(requester, 'booking_cancelled', 'Cancellation confirmed', 'Fursday confirmed the cancellation.', b.id);
    return { ...out, approved: true };
  },

  // The host answers "did the money arrive?" for a payout Fursday marked paid. "Not received" alerts every admin;
  // an admin reopens it (reopen: true) once the transfer was sent again, which asks the host to answer again.
  async 'confirm-payout'(req, body) {
    const b = await L.loadBooking(body.booking_id);
    const caller = await L.callerFrom(req);
    const hostUser = b.sitter_id && await L.sitterUserId(b);
    const isHost = !!hostUser && hostUser === caller.id;
    const admin = !isHost && await L.isAdmin(caller);
    if (!isHost && !admin) throw new L.HttpError(403, 'This is not your payout', 'forbidden');
    if (b.payout_status !== 'paid') throw new L.HttpError(409, 'This payout has not been marked paid yet', 'not_paid_out');
    const net = rupees(Math.round((b.sitter_payout_paise || 0) * (100 - (b.commission_pct ?? 15)) / 100));
    const ref = b.booking_ref || '';
    const at = new Date().toISOString();
    if (admin) {
      if (body.reopen !== true) throw new L.HttpError(400, 'Admins can only reopen a payout', 'bad_request');
      if (!b.payout_not_received_at) throw new L.HttpError(409, 'The host has not reported this payout as missing', 'bad_state');
      await L.updateBooking(b.id, { payout_not_received_at: null, payout_confirmed_at: null });
      await L.logEvent(b.id, 'payout_reopened', null, null, 'Payout sent again after the host said it did not arrive (by ' + (caller.email || 'admin') + ')');
      await L.notify(hostUser, 'payout_confirm_prompt', 'Payout sent again ' + ref, 'Fursday sent ' + net + ' to your UPI again. When it reaches you, open Earnings and press Received.', b.id);
      return { ...result(await L.loadBooking(b.id)), reopened: true };
    }
    if (typeof body.received !== 'boolean') throw new L.HttpError(400, 'Say whether you received it', 'bad_request');
    if (body.received) {
      if (b.payout_confirmed_at) return { ...result(b), confirmed: true, already: true };
      const updated = await L.updateBooking(b.id, { payout_confirmed_at: at, payout_not_received_at: null });
      await L.logEvent(b.id, 'payout_confirmed', null, null, 'The host confirmed the payout reached their UPI');
      return { ...result(updated), confirmed: true };
    }
    if (b.payout_not_received_at) return { ...result(b), reported: true, already: true };
    const updated = await L.updateBooking(b.id, { payout_not_received_at: at, payout_confirmed_at: null });
    await L.logEvent(b.id, 'payout_not_received', null, null, 'The host says the payout did not reach their UPI');
    const host = (await L.rest('users?select=name&id=eq.' + enc(hostUser)))?.[0]?.name || 'The host';
    await notifyAdmins('admin_payout_not_received', 'Host says payout not received: ' + ref, host + ' says the ' + net + ' marked paid for booking ' + ref + ' did not reach their UPI. Check the transfer and the UPI ID in Admin, Payouts, send it again if needed, then press Paid again there.', b.id);
    await L.notify(caller.id, 'payout_confirm_prompt', 'We are checking your payout ' + ref, 'Fursday has been told that ' + net + ' did not reach you. We will look at it and send it again if needed.', b.id);
    return { ...result(updated), reported: true };
  },

  // Either side asks to move a booking to another date or time. The other side agrees or not; nothing
  // changes (and no money moves) until they do, and a request lapses after a day or when the old time arrives.
  async 'request-reschedule'(req, body) {
    const b = await L.loadBooking(body.booking_id);
    const caller = await L.callerFrom(req);
    const by = await partyOf(b, caller);
    if (!by) throw new L.HttpError(403, 'This is not your booking', 'forbidden');
    if (!['pending', 'confirmed'].includes(b.status)) throw new L.HttpError(409, 'This booking can no longer be moved', 'bad_state');
    if (b.cancel_requested_at) throw new L.HttpError(409, 'A cancellation request is waiting on this booking', 'bad_state');
    if (b.reschedule_requested_at) return { ...result(b), requested: true, already: true };
    if ((b.reschedule_count || 0) >= RESCHEDULE_MAX) throw new L.HttpError(409, 'This booking has already been moved ' + RESCHEDULE_MAX + ' times', 'too_many');
    const date = isoDay(body.date), time = String(body.time || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !SLOT.test(time)) throw new L.HttpError(400, 'Pick a new date and time', 'bad_request');
    const now = Date.now();
    const oldStart = L.serviceStart(b), newStart = L.istTime(date, time);
    if (!oldStart || oldStart.getTime() <= now) throw new L.HttpError(409, 'This booking has already started', 'bad_state');
    if (!newStart || newStart.getTime() <= now || newStart.getTime() - now > RESCHEDULE_AHEAD_DAYS * 24 * L.HOUR) throw new L.HttpError(400, 'Pick a time in the next ' + RESCHEDULE_AHEAD_DAYS + ' days', 'bad_date');
    if (newStart.getTime() === oldStart.getTime()) throw new L.HttpError(400, 'That is the time it already has', 'same_time');
    if (by === 'parent' && oldStart.getTime() - now < PARENT_NOTICE_HOURS * L.HOUR) throw new L.HttpError(409, 'Changes need at least ' + PARENT_NOTICE_HOURS + ' hours notice. Ask the host in chat, or cancel under the policy.', 'too_late');
    const nights = NIGHT_SERVICES.includes(b.service_type) && b.end_date ? nightsBetween(b.booking_date, b.end_date) : 0;
    const endDate = nights ? addDays(date, nights) : null;
    const problem = await moveProblem(b, date, endDate);
    if (problem) throw new L.HttpError(409, MOVE_TEXT[problem], problem);
    const reason = String(body.reason || '').trim().slice(0, 300);
    try {
      await L.updateBooking(b.id, { reschedule_requested_at: new Date(now).toISOString(), reschedule_requested_by: by, reschedule_new_date: date, reschedule_new_time: time, reschedule_new_end_date: endDate, reschedule_reason: reason || null });
    } catch (e) {
      if (/reschedule|column|schema cache/i.test(e.message)) throw new L.HttpError(503, 'Moving a booking needs database migration 059', 'needs_migration');
      throw e;
    }
    await L.logEvent(b.id, 'reschedule_requested', null, null, 'The ' + by + ' asked to move it from ' + b.booking_date + ' ' + (b.time_slot || '') + ' to ' + date + ' ' + time + (reason ? ': ' + reason : ''));
    const other = by === 'parent' ? await L.sitterUserId(b) : b.pet_parent_id;
    await L.notify(other, 'reschedule_requested', 'Change of time asked: ' + (b.booking_ref || ''),
      'The ' + (by === 'parent' ? 'pet parent' : 'host') + ' asked to move the ' + whatOf(b) + ' to ' + date + ' at ' + time + (reason ? ' (' + reason + ')' : '') + '. Open Fursday to accept or decline. If you do not answer it lapses in ' + RESCHEDULE_EXPIRY_HOURS + ' hours and the booking stays as it is.', b.id);
    return { ...result(b), requested: true };
  },

  async 'decide-reschedule'(req, body) {
    const b = await L.loadBooking(body.booking_id);
    const caller = await L.callerFrom(req);
    const party = await partyOf(b, caller);
    if (!party) throw new L.HttpError(403, 'This is not your booking', 'forbidden');
    const asked = b.reschedule_requested_by;
    if (!b.reschedule_requested_at || !asked) throw new L.HttpError(409, 'There is no change request on this booking', 'no_request');
    const requester = asked === 'parent' ? b.pet_parent_id : await L.sitterUserId(b);
    const other = asked === 'parent' ? await L.sitterUserId(b) : b.pet_parent_id;
    const ref = b.booking_ref || '';
    const now = Date.now();
    if (body.withdraw) {
      if (party !== asked) throw new L.HttpError(403, 'Only the person who asked can withdraw it', 'forbidden');
      await L.updateBooking(b.id, CLEAR_RESCHEDULE);
      await L.logEvent(b.id, 'reschedule_withdrawn', null, null, 'The ' + asked + ' withdrew the change request');
      await L.notify(other, 'reschedule_declined', 'Change request withdrawn: ' + ref, 'The ' + (asked === 'parent' ? 'pet parent' : 'host') + ' withdrew the request to move ' + whatOf(b) + '. The booking stays as it is.', b.id);
      return { ...result(await L.loadBooking(b.id)), withdrawn: true };
    }
    if (party === asked) throw new L.HttpError(403, 'The other side answers a change request', 'forbidden');
    const oldStart = L.serviceStart(b);
    const lapsed = !['pending', 'confirmed'].includes(b.status) || (oldStart && oldStart.getTime() <= now) || now - new Date(b.reschedule_requested_at).getTime() > RESCHEDULE_EXPIRY_HOURS * L.HOUR;
    if (lapsed) { await L.updateBooking(b.id, CLEAR_RESCHEDULE); throw new L.HttpError(409, 'This request has lapsed', 'expired'); }
    if (body.approve === false) {
      await L.updateBooking(b.id, CLEAR_RESCHEDULE);
      await L.logEvent(b.id, 'reschedule_declined', null, null, 'The ' + party + ' declined moving it to ' + b.reschedule_new_date + ' ' + (b.reschedule_new_time || ''));
      await L.notify(requester, 'reschedule_declined', 'Change declined: ' + ref, 'The ' + (party === 'parent' ? 'pet parent' : 'host') + ' did not agree to move the ' + whatOf(b) + '. The booking stays as it is.', b.id);
      return { ...result(await L.loadBooking(b.id)), declined: true };
    }
    const date = isoDay(b.reschedule_new_date), time = b.reschedule_new_time;
    const endDate = b.reschedule_new_end_date ? isoDay(b.reschedule_new_end_date) : null;
    const problem = await moveProblem(b, date, endDate);
    if (problem) throw new L.HttpError(409, MOVE_TEXT[problem], problem);
    const before = whatOf(b);
    const fields = { ...CLEAR_RESCHEDULE, booking_date: date, time_slot: time, reschedule_count: (b.reschedule_count || 0) + 1, rescheduled_at: new Date(now).toISOString() };
    if (endDate) fields.end_date = endDate;
    // The host's payout is released 24 hours after the service, so it moves with the service.
    if (b.payout_release_at) fields.payout_release_at = L.payoutReleaseAt({ ...b, booking_date: date, time_slot: time, end_date: endDate || b.end_date });
    const updated = await L.updateBooking(b.id, fields);
    await L.logEvent(b.id, 'rescheduled', null, null, 'Moved from ' + before.replace(/^.* on /, '') + ' to ' + date + ' at ' + time + ': asked by the ' + asked + ', agreed by the ' + party);
    const after = (SVC[b.service_type] || 'booking') + ' on ' + date + ' at ' + time;
    for (const id of [b.pet_parent_id, await L.sitterUserId(b)]) {
      if (id) await L.notify(id, 'reschedule_accepted', 'New time confirmed: ' + ref, 'The ' + after + ' is confirmed. Your calendar entry and reminders follow the new time; add the new time to your calendar from Bookings.', b.id);
    }
    return { ...result(updated), approved: true };
  },

  // Nobody started a confirmed booking. The system settles it when the evidence is clear and asks an admin when it is not:
  //   parent reports a host who never marked "arrived": full refund now, strike on the host.
  //   parent reports a host who did mark "arrived": the admin decides (the two stories differ).
  //   host reports a parent (a travelling host must have marked "arrived" 15 minutes earlier): closed now, the host keeps the fee.
  async 'report-no-show'(req, body) {
    const b = await L.loadBooking(body.booking_id);
    const caller = await L.callerFrom(req);
    const by = await partyOf(b, caller);
    if (!by) throw new L.HttpError(403, 'This is not your booking', 'forbidden');
    if (b.no_show_reported_at) return { ...result(b), reported: true, already: true, outcome: b.no_show_outcome };
    if (b.status !== 'confirmed' || b.start_verified_at || b.cancel_requested_at) throw new L.HttpError(409, 'This booking cannot be reported as a no-show', 'bad_state');
    const start = L.serviceStart(b);
    const late = start ? Date.now() - start.getTime() : -1;
    if (late < NO_SHOW_WAIT_MIN * MIN) throw new L.HttpError(409, 'Wait ' + NO_SHOW_WAIT_MIN + ' minutes after the start time first', 'too_early');
    if (late > NO_SHOW_WINDOW_HOURS * L.HOUR) throw new L.HttpError(409, 'This was too long ago to report here. Contact support@fursday.in.', 'too_old');
    const arrived = await hostArrivedAt(b);
    const note = String(body.note || '').trim().slice(0, 200);
    const ref = b.booking_ref || '';
    if (by === 'parent') {
      if (!arrived) {
        const out = await closeNoShow(b, 'host', { outcome: 'host_refunded', note });
        return { ...result(await L.loadBooking(b.id)), reported: true, outcome: 'host_refunded', refund_amount_paise: out.refund_amount_paise };
      }
      const at = new Date().toISOString();
      try { await L.updateBooking(b.id, { no_show_reported_at: at, no_show_by: 'host', no_show_outcome: 'review' }); }
      catch (e) { if (/no_show|column|schema cache/i.test(e.message)) throw new L.HttpError(503, 'No-show reports need database migration 059', 'needs_migration'); throw e; }
      await L.logEvent(b.id, 'no_show_reported', null, null, 'The parent says the host did not start it, but the host marked arrived. Needs an admin' + (note ? ': ' + note : ''));
      await notifyAdmins('admin_no_show', 'No-show disputed: ' + ref, 'The parent says the host never started ' + whatOf(b) + ', but the host marked "arrived". Ask both, then press Host no-show, Parent no-show or Dismiss in Admin, Bookings.' + (note ? ' Parent note: ' + note : ''), b.id);
      await L.notify(await L.sitterUserId(b), 'no_show_reported', 'The parent says you have not started ' + ref, 'The parent reported that ' + whatOf(b) + ' has not started. If you are there, start it with the parent\'s code now, or message them. Fursday is checking.', b.id);
      await L.notify(caller.id, 'no_show_reported', 'We are looking into ' + ref, 'The host says they arrived, so Fursday will check with both of you shortly. You will get a decision in Bookings.', b.id);
      return { ...result(await L.loadBooking(b.id)), reported: true, outcome: 'review' };
    }
    if (TRAVEL_SERVICES.includes(b.service_type) && (!arrived || Date.now() - arrived.getTime() < HOST_ARRIVED_WAIT_MIN * MIN)) {
      throw new L.HttpError(409, arrived ? 'Wait ' + HOST_ARRIVED_WAIT_MIN + ' minutes after you marked arrived, and try calling the parent' : 'Mark that you have arrived first, then wait ' + HOST_ARRIVED_WAIT_MIN + ' minutes and try calling the parent', 'mark_arrived_first');
    }
    const out = await closeNoShow(b, 'parent', { outcome: 'parent_closed', note });
    return { ...result(await L.loadBooking(b.id)), reported: true, outcome: 'parent_closed', refund_amount_paise: out.refund_amount_paise };
  },

  // The admin settles a no-show the two sides disagree about, or one the hourly check flagged.
  async 'decide-no-show'(req, body) {
    const caller = await L.callerFrom(req);
    if (!(await L.isAdmin(caller))) throw new L.HttpError(403, 'Admins only', 'forbidden');
    const b = await L.loadBooking(body.booking_id);
    if (b.status !== 'confirmed') throw new L.HttpError(409, 'This booking can no longer be closed as a no-show', 'bad_state');
    const note = String(body.note || '').trim().slice(0, 200);
    if (body.outcome === 'dismiss') {
      await L.updateBooking(b.id, { no_show_reported_at: null, no_show_by: null, no_show_outcome: 'dismissed' });
      await L.logEvent(b.id, 'no_show_dismissed', null, null, 'Fursday checked and the booking stays on' + (note ? ': ' + note : '') + ' (by ' + (caller.email || 'admin') + ')');
      for (const id of [b.pet_parent_id, await L.sitterUserId(b)]) {
        if (id) await L.notify(id, 'no_show_reported', 'Booking stays on: ' + (b.booking_ref || ''), 'Fursday checked the no-show report and the booking stays on.' + (note ? ' ' + note : ''), b.id);
      }
      return { ...result(await L.loadBooking(b.id)), dismissed: true };
    }
    if (!['host', 'parent'].includes(body.outcome)) throw new L.HttpError(400, 'outcome must be host, parent or dismiss', 'bad_request');
    const out = await closeNoShow(b, body.outcome, { outcome: body.outcome === 'host' ? 'host_confirmed' : 'parent_confirmed', note });
    await L.logEvent(b.id, 'no_show_confirmed', null, null, 'An admin confirmed the ' + body.outcome + ' did not show (by ' + (caller.email || 'admin') + ')');
    return { ...result(await L.loadBooking(b.id)), closed: true, refund_amount_paise: out.refund_amount_paise };
  },

  async sweep(req) {
    const secret = process.env.CRON_SECRET;
    const viaCron = secret && (req.headers.authorization || '') === 'Bearer ' + secret;
    if (!viaCron && !(await L.isAdmin(await L.callerFrom(req)))) throw new L.HttpError(403, 'Admins only', 'forbidden');
    const now = Date.now();
    const out = { ok: true, voided: 0, captured: 0, released: 0, disputed: 0, reminded: 0, alerted: 0, expired: 0, recovered: 0, completed: 0, endReminded: 0, cancelReminded: 0, ratingAsked: 0, holdExpired: 0, rescheduleExpired: 0, lateNudged: 0, noShowAlerted: 0, payoutAsked: 0, payoutUnconfirmed: 0, errors: [] };

    // Every checkout that has an order but no recorded payment is checked with Razorpay on every run, because
    // UPI can finish after the app stopped listening and a webhook can be missed. A payment found is recorded
    // and the host told. Only one that is still unpaid a day later is cancelled (the host never saw it).
    try {
      const open = (await L.rest('bookings?select=*&status=in.(pending,confirmed)') || [])
        .filter(b => b.razorpay_order_id && (!b.payment_status || ['unpaid', 'pending'].includes(b.payment_status)) && b.created_at);
      let failed = 0, firstFailure = '';
      for (const b of open) {
        const old = now - new Date(b.created_at).getTime() > 24 * L.HOUR;
        try { if (await reconcileOrder(b)) { out.recovered++; continue; } }
        catch (e) {
          if (e.code !== 'gateway_off') { failed++; firstFailure = firstFailure || e.message; continue; }
        }
        if (!old) continue;
        await L.updateBooking(b.id, { status: 'cancelled', cancellation_reason: 'Payment not completed', cancelled_at: new Date(now).toISOString() });
        await L.notify(b.pet_parent_id, 'booking_cancelled', 'Booking ' + (b.booking_ref || '') + ' was not completed', 'The payment for your ' + (SVC[b.service_type] || 'booking') + ' on ' + (b.booking_date || '') + ' was not finished, so the request was not sent to the host. Book again any time.', b.id);
        out.expired++;
      }
      if (failed) out.errors.push(failed + ' payment check(s) failed: ' + firstFailure);
    } catch (e) { out.errors.push('unpaid checkouts: ' + e.message); }

    // Requests whose host was never told (the parent's app closed before the
    // alert went out). Only while online payments are off: with them on, an
    // unpaid booking is an abandoned checkout, not a request. Test-mode keys only
    // serve test accounts, so real parents' unpaid requests still count then.
    if (!paymentsLive()) {
      try {
        const open =(await L.rest('bookings?select=*&status=in.(pending,confirmed)') || [])
          .filter(b => !b.razorpay_order_id && (!b.payment_status || ['unpaid', 'pending'].includes(b.payment_status)) && b.created_at
            && now - new Date(b.created_at).getTime() > 30 * 60e3 && now - new Date(b.created_at).getTime() < 7 * 24 * L.HOUR);
        const groups = {};
        open.forEach(b => { (groups[b.series_id || b.id] = groups[b.series_id || b.id] || []).push(b); });
        for (const list of Object.values(groups)) { if (await alertHostOnce(list)) out.alerted++; }
      } catch (e) { out.errors.push('host alerts: ' + e.message); }
    }

    let holds;
    try { holds = await L.rest('bookings?select=*&payment_status=eq.authorized'); } catch (e) {
      if (/payment_status|column/i.test(e.message)) return { ...out, ok: true, note: 'Run migration 037 first' };
      throw e;
    }
    for (const b of holds || []) {
      if (['confirmed', 'active', 'completed'].includes(b.status)) {
        // Accepted while the payments server was unreachable: capture now.
        try { await L.capture(b); out.captured++; }
        catch (e) { if (e.code === 'hold_expired') out.holdExpired++; else out.errors.push((b.booking_ref || b.id) + ': ' + e.message); }
        continue;
      }
      const stale = b.status === 'pending' && b.paid_at && now - new Date(b.paid_at).getTime() > L.NO_REPLY_HOURS * L.HOUR;
      if (!stale && b.status !== 'cancelled') continue;
      try { await L.releaseFully(b, stale ? 'The host did not reply within 24 hours' : 'Booking cancelled'); out.voided++; }
      catch (e) { out.errors.push((b.booking_ref || b.id) + ': ' + e.message); }
    }

    // Services nobody ended: the host is nudged at the finish time, and Fursday completes the service a little
    // later so the host is not left unpaid. Only a service that really started (active) completes by itself;
    // a confirmed booking that never started could be a no-show, so it stays for the admin to look at.
    try {
      const istClock = (d) => new Date(d.getTime() + 5.5 * L.HOUR).toISOString().slice(11, 16);
      for (const b of await L.rest('bookings?select=*&status=eq.active') || []) {
        const ends = L.scheduledEnd(b), due = L.autoCompleteAt(b);
        if (!ends || !due || now < ends.getTime()) continue;
        const what = SVC[b.service_type] || 'booking', ref = b.booking_ref || '';
        const hostId = await L.sitterUserId(b);
        if (now >= due.getTime()) {
          const stamp = new Date(now).toISOString();
          try { await L.updateBooking(b.id, { status: 'completed', end_code_skipped_at: stamp }); }
          catch (e) { if (!/end_code_skipped_at|column/i.test(e.message)) throw e; await L.updateBooking(b.id, { status: 'completed' }); }
          await L.notify(hostId, 'booking_completed', 'Booking ' + ref + ' was completed for you', 'The finish time passed, so Fursday marked this ' + what + ' as done. Your payout follows after the usual 24-hour check.', b.id);
          await L.notify(b.pet_parent_id, 'booking_completed', 'Your ' + what + ' is complete', 'Booking ' + ref + ' has finished. If anything was wrong, tell us from Bookings within 24 hours.', b.id);
          out.completed++;
        } else {
          const sent = await L.rest('notifications?select=id&type=eq.service_end_reminder&booking_id=eq.' + enc(b.id) + '&limit=1');
          if (sent?.length) continue;
          await L.notify(hostId, 'service_end_reminder', 'Time to end the ' + what, 'Ask the parent for their 4-digit code and enter it in Fursday to finish. If you do not, Fursday completes it by itself at ' + istClock(due) + '.', b.id);
          await L.notify(b.pet_parent_id, 'service_end_reminder', 'Your ' + what + ' should be ending', 'When your pet is handed back, give your 4-digit code to the host so they can end the service. If it is not ended, Fursday completes it at ' + istClock(due) + '.', b.id);
          out.endReminded++;
        }
      }
    } catch (e) { out.errors.push('finishing services: ' + e.message); }

    // A cancellation request waits for an admin: nudge the admins after 4 hours and once more after a day,
    // so a parent or host is not left hanging. Each nudge goes out once per booking.
    try {
      const waitingCancels = (await L.rest('bookings?select=*&cancel_requested_at=not.is.null&status=in.(pending,confirmed)') || []).filter(b => b.cancel_requested_at);
      for (const b of waitingCancels) {
        const age = now - new Date(b.cancel_requested_at).getTime();
        const type = age > 24 * L.HOUR ? 'admin_cancel_reminder_late' : age > 4 * L.HOUR ? 'admin_cancel_reminder' : null;
        if (!type) continue;
        const sent = await L.rest('notifications?select=id&type=eq.' + type + '&booking_id=eq.' + enc(b.id) + '&limit=1');
        if (sent?.length) continue;
        const hours = Math.floor(age / L.HOUR);
        await notifyAdmins(type, 'Cancellation request still waiting: ' + (b.booking_ref || ''),
          'A ' + (b.cancel_requested_by === 'host' ? 'host' : 'parent') + ' asked to cancel booking ' + (b.booking_ref || '') + ' ' + hours + ' hours ago and nobody has answered. Open Admin, Bookings, Cancellation requests, then confirm or decline.', b.id);
        out.cancelReminded++;
      }
    } catch (e) { if (!/cancel_requested_at|column/i.test(e.message)) out.errors.push('cancel request reminders: ' + e.message); }

    // A payout marked paid should be confirmed by the host: ask them after a day, and tell the admins after two.
    // Each goes out once per booking. Payouts marked paid before the Received button existed are left alone.
    try {
      const unconfirmed = (await L.rest('bookings?select=*&payout_status=eq.paid&payout_confirmed_at=is.null&payout_not_received_at=is.null&limit=300') || []).filter(b => !b.payout_confirmed_at && !b.payout_not_received_at);
      for (const b of unconfirmed) {
        const ev = (await L.rest('payment_events?select=created_at&booking_id=eq.' + enc(b.id) + '&kind=eq.paid_out&order=created_at.desc&limit=1'))?.[0];
        const paidAt = ev ? new Date(ev.created_at).getTime() : NaN;
        if (!(paidAt >= new Date(PAYOUT_CONFIRM_FROM).getTime())) continue;
        const age = now - paidAt;
        const hostId = await L.sitterUserId(b);
        const net = rupees(Math.round((b.sitter_payout_paise || 0) * (100 - (b.commission_pct ?? 15)) / 100));
        if (age > 24 * L.HOUR && hostId) {
          const asked = await L.rest('notifications?select=id&type=eq.payout_confirm_prompt&booking_id=eq.' + enc(b.id) + '&limit=1');
          if (!asked?.length) { await L.notify(hostId, 'payout_confirm_prompt', 'Did the ' + net + ' reach you? ' + (b.booking_ref || ''), 'Fursday sent ' + net + ' to your UPI. Open Earnings and press Received, or Not received if it is missing.', b.id); out.payoutAsked++; }
        }
        if (age > 48 * L.HOUR) {
          const told = await L.rest('notifications?select=id&type=eq.admin_payout_unconfirmed&booking_id=eq.' + enc(b.id) + '&limit=1');
          if (!told?.length) {
            const host = hostId && (await L.rest('users?select=name&id=eq.' + enc(hostId)))?.[0]?.name || 'The host';
            await notifyAdmins('admin_payout_unconfirmed', 'Payout not confirmed: ' + (b.booking_ref || ''), host + ' has not confirmed the ' + net + ' sent for booking ' + (b.booking_ref || '') + ' after 2 days. Message them in Admin, Messages, to check it arrived.', b.id);
            out.payoutUnconfirmed++;
          }
        }
      }
    } catch (e) { if (!/payout_confirmed_at|payout_not_received_at|column/i.test(e.message)) out.errors.push('payout confirmations: ' + e.message); }

    // A change request nobody answered lapses a day after it was made, or when the old time arrives:
    // the booking simply stays as it was, and the person who asked is told.
    try {
      const open = (await L.rest('bookings?select=*&status=in.(pending,confirmed)') || []).filter(b => b.reschedule_requested_at);
      for (const b of open) {
        const start = L.serviceStart(b);
        const lapsed = (start && start.getTime() <= now) || now - new Date(b.reschedule_requested_at).getTime() > RESCHEDULE_EXPIRY_HOURS * L.HOUR;
        if (!lapsed) continue;
        await L.updateBooking(b.id, CLEAR_RESCHEDULE);
        const requester = b.reschedule_requested_by === 'host' ? await L.sitterUserId(b) : b.pet_parent_id;
        await L.logEvent(b.id, 'reschedule_expired', null, null, 'Nobody answered the change request, so the booking stays as it was');
        await L.notify(requester, 'reschedule_expired', 'Change request lapsed: ' + (b.booking_ref || ''), 'Nobody answered your request to move ' + whatOf(b) + ', so it stays as booked. You can ask again or message them.', b.id);
        out.rescheduleExpired++;
      }
    } catch (e) { if (!/reschedule_requested_at|column/i.test(e.message)) out.errors.push('change requests: ' + e.message); }

    // Confirmed bookings nobody has started: nudge the host 15 minutes late, tell the parent at 30, and at 45
    // ask an admin to look (unless someone already reported it). Within 48 hours of the start only.
    try {
      for (const b of await L.rest('bookings?select=*&status=eq.confirmed') || []) {
        if (b.start_verified_at || b.no_show_reported_at || b.cancel_requested_at) continue;
        const start = L.serviceStart(b);
        const late = start ? now - start.getTime() : -1;
        if (late < LATE_NUDGE_MIN * MIN || late > NO_SHOW_WINDOW_HOURS * L.HOUR) continue;
        if (b.series_id && await L.seriesPaused(b)) continue;
        const ref = b.booking_ref || '';
        if (!(await sentSince('start_late', b))) {
          await L.notify(await L.sitterUserId(b), 'start_late', 'Start ' + ref + ' now', 'Your ' + whatOf(b) + ' should have started. Ask the parent for their 4-digit code and enter it in Fursday. If you cannot make it, message the parent or ask Fursday to cancel.', b.id);
          out.lateNudged++;
        }
        if (late >= NO_SHOW_WAIT_MIN * MIN && !(await sentSince('host_late', b))) {
          await L.notify(b.pet_parent_id, 'host_late', 'Your host has not started yet: ' + ref, 'Your ' + whatOf(b) + ' has not started. Message or call the host. If they do not turn up, open Bookings and press Host has not arrived: if they never marked arrived you get a full refund straight away.', b.id);
        }
        if (late >= ADMIN_ALERT_MIN * MIN && !(await sentSince('admin_no_show', b))) {
          await notifyAdmins('admin_no_show', 'Not started ' + Math.round(late / MIN) + ' min late: ' + ref, 'Booking ' + ref + ' (' + whatOf(b) + ') has not started. Contact the host and the parent. If the host did not show, press Host no-show in Admin, Bookings for a full refund.', b.id);
          out.noShowAlerted++;
        }
      }
    } catch (e) { out.errors.push('late starts: ' + e.message); }

    // Ask for a rating once, a few hours after a service ended, if the parent has not rated yet.
    try {
      const since = new Date(now - 10 * 24 * L.HOUR + 5.5 * L.HOUR).toISOString().slice(0, 10);
      for (const b of await L.rest('bookings?select=*&status=eq.completed&booking_date=gte.' + since) || []) {
        if (b.service_type === 'meet_greet' || !b.pet_parent_id) continue;
        const ends = L.scheduledEnd(b);
        const age = ends ? now - ends.getTime() : -1;
        if (age < 6 * L.HOUR || age > 48 * L.HOUR) continue;
        const rated = await L.rest('reviews?select=id&booking_id=eq.' + enc(b.id) + '&limit=1');
        if (rated?.length) continue;
        const asked = await L.rest('notifications?select=id&type=eq.review_prompt&booking_id=eq.' + enc(b.id) + '&limit=1');
        if (asked?.length) continue;
        const hostId = await L.sitterUserId(b);
        const host = hostId && (await L.rest('users?select=name&id=eq.' + enc(hostId)))?.[0]?.name || 'your host';
        await L.notify(b.pet_parent_id, 'review_prompt', 'How was your ' + (SVC[b.service_type] || 'booking') + ' with ' + host + '?',
          'A quick rating in Bookings helps other pet parents and rewards good hosts.', b.id);
        out.ratingAsked++;
      }
    } catch (e) { out.errors.push('rating prompts: ' + e.message); }

    const waiting = await L.rest('bookings?select=*&payout_status=in.(on_hold,disputed)');
    const ids = (waiting || []).map(b => b.id);
    const openDispute = new Set(), reported = new Set();
    if (ids.length) {
      const list = 'in.(' + ids.join(',') + ')';
      (await L.rest('disputes?select=booking_id,status&booking_id=' + list) || []).forEach(d => { if (!L.CLOSED_DISPUTE.includes(d.status)) openDispute.add(d.booking_id); });
      try { (await L.rest('sitter_reports?select=booking_id&booking_id=' + list) || []).forEach(r => reported.add(r.booking_id)); } catch { /* no reports table */ }
    }
    for (const b of waiting || []) {
      try {
        if (!payoutEarned(b)) continue;
        const held = openDispute.has(b.id) || reported.has(b.id);
        if (held) {
          if (b.payout_status === 'on_hold') {
            await L.updateBooking(b.id, { payout_status: 'disputed' });
            await L.logEvent(b.id, 'disputed', b.sitter_payout_paise, null, 'Payout paused: the parent reported a problem');
            out.disputed++;
          }
          continue;
        }
        if (b.payout_status === 'on_hold' && b.payout_release_at && new Date(b.payout_release_at).getTime() > now) continue;
        await releasePayout(b, 'Ready to pay the host');
        out.released++;
      } catch (e) { out.errors.push((b.booking_ref || b.id) + ': ' + e.message); }
    }

    // Reminders, once per booking each: the day before (from 36h to 3h before the
    // start) and shortly before (the last 3h). Run daily, the day-before one covers
    // tomorrow; run hourly (.github/workflows/send-reminders.yml) it also reaches
    // bookings made late, and the short one goes out for every booking.
    try {
      const istDay = (ms) => new Date(ms + 5.5 * L.HOUR).toISOString().slice(0, 10);
      const days = [0, 1, 2].map(d => istDay(now + d * 24 * L.HOUR));
      for (const b of await L.rest('bookings?select=*&status=eq.confirmed&booking_date=in.(' + days.join(',') + ')') || []) {
        const start = L.istTime(b.booking_date, b.time_slot);
        if (!start) continue;
        const left = start.getTime() - now;
        const type = left > 3 * L.HOUR && left <= 36 * L.HOUR ? 'booking_reminder' : left > 0 && left <= 3 * L.HOUR ? 'booking_reminder_soon' : null;
        if (!type) continue;
        if (await sentSince(type, b)) continue;
        const hours = Math.max(1, Math.round(left / L.HOUR));
        const when = type === 'booking_reminder_soon' ? 'in about ' + hours + (hours === 1 ? ' hour' : ' hours')
          : (istDay(start.getTime()) === istDay(now) ? 'today' : 'tomorrow') + (b.time_slot ? ' at ' + b.time_slot : '');
        const what = (SVC[b.service_type] || 'booking') + ' ' + when;
        await L.notify(b.pet_parent_id, type, 'Reminder: ' + what, 'Booking ' + (b.booking_ref || '') + ' is confirmed. When the host arrives, show the 4-digit start code from your Bookings tab. Give the same code again when your pet is handed back, to end the service.', b.id);
        await L.notify(await L.sitterUserId(b), type, 'Reminder: ' + what, 'Booking ' + (b.booking_ref || '') + ' is confirmed. Check the pet notes before you go. Ask the parent for their 4-digit code and enter it in Fursday to start; ask for it again at the end to finish.', b.id);
        out.reminded++;
      }
    } catch (e) { out.errors.push('reminders: ' + e.message); }

    try { out.nudged = await onboardingNudges(now); } catch (e) { out.errors.push('onboarding reminders: ' + e.message); }
    try { out.weeklyHost = await weeklyHostPending(now); } catch (e) { out.errors.push('weekly host reminder: ' + e.message); }
    try { out.rebook = await rebookNudges(now); } catch (e) { out.errors.push('rebook reminders: ' + e.message); }

    try { out.milestones = await hostMilestones(now); } catch (e) {
      if (/host_milestones|badges|schema cache|does not exist/i.test(e.message)) out.milestones = { note: 'Run migration 051 to switch on host milestones' };
      else out.errors.push('host milestones: ' + e.message);
    }

    // Every run is kept (migration 041) so the admin sees when it last ran. While
    // runs have problems, the admins are told at most once a day.
    try {
      const { errors, ...summary } = out;
      await L.rest('job_runs', 'POST', { job: 'sweep', trigger: viaCron ? 'cron' : 'admin', ok: !errors.length, summary, errors }, 'return=minimal');
      const told = errors.length && await L.rest('notifications?select=id&type=eq.job_failed&sent_at=gte.' + encodeURIComponent(new Date(now - 24 * L.HOUR).toISOString()) + '&limit=1');
      if (errors.length && !told?.length) {
        for (const a of await L.rest('users?select=id&is_admin=eq.true') || []) {
          await L.notify(a.id, 'job_failed', 'Fursday money job had problems', errors.join('; ').slice(0, 600));
        }
      }
    } catch (e) { console.error('job run log failed (migration 041?):', e.message); }
    return out;
  },

  // Admin -> Messages -> One person. An admin message is an ordinary notification (bell, banner,
  // email, phone alert), and that row's emailed_at / pushed_at / read_at are the receipts. Browsers
  // cannot read other people's notifications, so sending and the receipts list both come from here.
  async 'message-send'(req, body) {
    const caller = await L.callerFrom(req);
    if (!(await L.isAdmin(caller))) throw new L.HttpError(403, 'Only Fursday can send messages', 'forbidden');
    const title = String(body.title || '').trim();
    const text = String(body.body || '').trim();
    if (title.length < 3 || title.length > 80) throw new L.HttpError(400, 'The title needs 3 to 80 characters', 'bad_title');
    if (text.length < 5 || text.length > 600) throw new L.HttpError(400, 'The message needs 5 to 600 characters', 'bad_body');
    const userId = String(body.user_id || '');
    if (!/^[\w-]{8,64}$/.test(userId)) throw new L.HttpError(400, 'Choose who to send it to', 'bad_user');
    const person = (await L.rest('users?select=id,name&id=eq.' + enc(userId)))?.[0];
    if (!person) throw new L.HttpError(404, 'That person was not found', 'not_found');
    const note = (await L.rest('notifications', 'POST', { user_id: userId, type: 'admin_message', title, body: text }))?.[0];
    if (!note) throw new L.HttpError(500, 'Could not save the message', 'not_saved');
    let delivery;
    try { delivery = await require('../notify').deliver(note); } catch (e) { console.error('admin message delivery failed:', e.message); delivery = { email: 'failed', push: 'failed' }; }
    try {
      await L.rest('admin_audit_logs', 'POST', { admin_id: caller.id, action: 'send_message', resource_type: 'user', resource_id: userId, reason: title + ' (to ' + (person.name || 'a person') + ')' }, 'return=minimal');
    } catch (e) { console.error('audit log failed:', e.message); }
    return { ok: true, id: note.id, to: person.name || null, delivery };
  },

  // Receipts: each message to one person (delivered by email or phone, and when it was read) and
  // each group announcement (how many were reached, how many read).
  // Public on purpose: a parent who finds no host may not be signed in. It only tells the admins, at most once every 12 hours.
  async 'no-host'(req, body) {
    const clean = (v, n) => String(v == null ? '' : v).replace(/[^\p{L}\p{N} ._/,-]/gu, '').trim().slice(0, n);
    const city = clean(body.city, 40) || 'an unknown city';
    const service = clean(body.service, 24);
    const pet = clean(body.pet, 60);
    const where = ({ matcher: 'the pet matcher on Home', explore: 'Explore' })[body.context] || 'the app';
    let n = 1;
    try {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      n = (await L.rest('app_events?select=id&name=eq.no_host&created_at=gte.' + encodeURIComponent(since) + '&limit=200'))?.length || 1;
    } catch { /* events table missing: still tell them once */ }
    await L.alertAdminsOnce('admin_no_host', 'A parent could not find a host',
      n + (n === 1 ? ' search' : ' searches') + ' in the last 24 hours found no host. Latest: ' + city + ', from ' + where
        + (service ? ', service ' + service : '') + (pet ? ', pet ' + pet : '') + '. Invite or approve a host there. The parent was told the team is working on it.', 12);
    return { ok: true };
  },

  async 'growth-report'(req, body) {
    if (!(await L.isAdmin(await L.callerFrom(req)))) throw new L.HttpError(403, 'Admins only', 'forbidden');
    return growthReport(Math.min(90, Math.max(1, parseInt(body.days, 10) || 30)), Date.now());
  },

  // What was spent on a channel (a link tag), so Growth can show the cost of each first paying family.
  async 'growth-spend-set'(req, body) {
    const caller = await L.callerFrom(req);
    if (!(await L.isAdmin(caller))) throw new L.HttpError(403, 'Admins only', 'forbidden');
    const src = String(body.src || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 60);
    const rupees = Number(body.rupees);
    if (!src || !Number.isFinite(rupees) || rupees < 0 || rupees > 10000000) throw new L.HttpError(400, 'Enter a tag and an amount in rupees', 'bad_request');
    const cur = (await L.rest('app_settings?select=value&key=eq.growth_spend&limit=1') || [])[0];
    let map = {};
    try { map = JSON.parse(cur?.value || '{}') || {}; } catch { map = {}; }
    if (rupees === 0) delete map[src]; else map[src] = Math.round(rupees);
    const value = JSON.stringify(map);
    if (cur) await L.rest('app_settings?key=eq.growth_spend', 'PATCH', { value });
    else await L.rest('app_settings', 'POST', { key: 'growth_spend', value }, 'return=minimal');
    return { ok: true, src, rupees: map[src] || 0 };
  },

  async 'team-set'(req, body) {
    const caller = await L.callerFrom(req);
    if (!(await L.isAdmin(caller))) throw new L.HttpError(403, 'Admins only', 'forbidden');
    const id = String(body.user_id || '');
    if (!id) throw new L.HttpError(400, 'Choose a person', 'bad_request');
    const flag = body.is_team === true;
    const rows = await L.rest('users?id=eq.' + enc(id), 'PATCH', { is_team: flag });
    if (!rows?.length) throw new L.HttpError(404, 'That person was not found', 'not_found');
    try {
      await L.rest('admin_audit_logs', 'POST', { admin_id: caller.id, action: flag ? 'mark_team_account' : 'unmark_team_account', resource_type: 'user', resource_id: id, reason: (rows[0].name || 'a person') + (flag ? ' left out of the growth numbers' : ' counted in the growth numbers again') }, 'return=minimal');
    } catch (e) { console.error('audit log failed:', e.message); }
    return { ok: true, is_team: flag };
  },

  // A host's own "bring your families" link is tagged host-<their share slug>; this counts who came through it.
  async 'host-families'(req) {
    const caller = await L.callerFrom(req);
    const host = (await L.rest('sitter_profiles?select=id,share_slug&user_id=eq.' + enc(caller.id)))?.[0];
    if (!host) throw new L.HttpError(403, 'Hosts only', 'forbidden');
    const none = { ok: true, tag: null, joined: 0, booked: 0, completed: 0 };
    if (!host.share_slug) return none;
    const tag = ('host-' + host.share_slug).toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 60);
    let joined;
    try { joined = (await L.rest('users?select=id,email,is_admin,is_team&signup_source=eq.' + enc(tag)) || []).filter(u => !isTeamUser(u)); } catch (e) {
      if (/signup_source|column/i.test(e.message)) return { ...none, tag };
      throw e;
    }
    const mine = await L.rest('bookings?select=pet_parent_id,status&sitter_id=eq.' + enc(host.id)) || [];
    const ids = new Set(joined.map(u => u.id));
    const theirs = mine.filter(b => ids.has(b.pet_parent_id) && b.status !== 'cancelled');
    return { ok: true, tag, joined: joined.length, booked: new Set(theirs.map(b => b.pet_parent_id)).size, completed: new Set(theirs.filter(b => b.status === 'completed').map(b => b.pet_parent_id)).size };
  },

  async 'message-list'(req) {
    if (!(await L.isAdmin(await L.callerFrom(req)))) throw new L.HttpError(403, 'Only Fursday can see sent messages', 'forbidden');
    const [direct, announced] = await Promise.all([
      L.rest('notifications?select=*&type=eq.admin_message&order=sent_at.desc&limit=200'),
      L.rest('notifications?select=*&type=eq.announcement&order=sent_at.desc&limit=3000'),
    ]);
    // sent_at and read_at are timestamps without a zone (UTC); the browser needs the Z.
    const iso = (v) => { if (!v) return null; const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : v + 'Z'); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
    const when = (n) => iso(n.sent_at || n.created_at);
    const ids = [...new Set((direct || []).map(n => n.user_id))];
    const names = {};
    for (let i = 0; i < ids.length; i += 80) {
      for (const u of (await L.rest('users?select=id,name&id=in.(' + ids.slice(i, i + 80).map(enc).join(',') + ')')) || []) names[u.id] = u.name;
    }
    const messages = (direct || []).map(n => ({
      id: n.id, user_id: n.user_id, name: names[n.user_id] || null, title: n.title, body: n.body,
      sent_at: when(n), read: !!n.read, read_at: iso(n.read_at), emailed_at: iso(n.emailed_at), pushed_at: iso(n.pushed_at),
    })).sort((a, b) => (b.sent_at || '').localeCompare(a.sent_at || ''));
    // An announcement is one row per person: rows with the same text sent within 10 minutes are one announcement.
    const groups = [];
    for (const n of [...(announced || [])].sort((a, b) => (when(b) || '').localeCompare(when(a) || ''))) {
      const t = new Date(when(n) || 0).getTime();
      const g = groups.find(x => x.title === n.title && x.body === n.body && x.oldest - t <= 10 * 60 * 1000);
      if (g) { g.oldest = t; g.recipients += 1; if (n.read) g.read += 1; }
      else groups.push({ id: n.id, title: n.title, body: n.body, sent_at: when(n), oldest: t, recipients: 1, read: n.read ? 1 : 0 });
    }
    return { ok: true, messages, announcements: groups.map(({ oldest, ...g }) => g) };
  },
};

async function handler(req, res) {
  L.cors(req, res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  const action = (req.query && req.query.action) || String(req.url || '').split('?')[0].split('/').pop();
  const run = actions[action];
  if (!run) { res.status(404).json({ error: 'Unknown payments action' }); return; }
  if (req.method !== 'POST' && !(action === 'sweep' && req.method === 'GET')) { res.status(405).json({ error: 'Use POST' }); return; }
  if (!L.serviceKey()) { res.status(500).json({ error: 'Server is not configured' }); return; }
  res.setHeader('Cache-Control', 'no-store');
  try {
    res.status(200).json(await run(req, L.readBody(req)));
  } catch (err) {
    const status = err instanceof L.HttpError ? err.status : 500;
    if (status >= 500) console.error('payments/' + action + ' failed:', err);
    res.status(status).json({ error: err.message, code: err.code || 'error' });
  }
}

module.exports = handler;
module.exports.config = { maxDuration: 60 };
// For api/razorpay-webhook.js, which records payments the app never confirmed.
module.exports.markAuthorized = markAuthorized;
module.exports.addTip = addTip;
