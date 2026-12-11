// POST /api/razorpay-webhook: Razorpay tells the server about payments and
// refunds directly, so a payment still counts when the parent's app closed
// before it could confirm, and a refund made or failed at Razorpay shows in the
// ledger. Every event is checked against RAZORPAY_WEBHOOK_SECRET (HMAC-SHA256
// of the exact body) and handled so that receiving it twice changes nothing.
const crypto = require('crypto');
const L = require('./payments/_lib');
const payments = require('./payments/[action].js');

const enc = encodeURIComponent;
const UNPAID = (b) => !b.payment_status || ['unpaid', 'pending', 'voided'].includes(b.payment_status);

async function rawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks).toString('utf8');
}

function signed(body, signature, secret) {
  const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(String(signature || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// A payment Razorpay holds for an order: mark its bookings paid if the app never did.
async function paymentHeld(p) {
  if (!p?.order_id) return 'no_order';
  const order = await L.razorpay('/orders/' + enc(p.order_id));
  if (order?.notes?.purpose === 'tip') {
    const b = await L.loadBooking(order.notes.booking_id);
    if (p.status === 'authorized') await L.razorpay('/payments/' + enc(p.id) + '/capture', 'POST', { amount: Number(order.amount), currency: 'INR' });
    await payments.addTip(b, Number(order.amount), p.id, L.gatewayMode(L.razorpayKeys()));
    return 'tip';
  }
  const group = await L.rest('bookings?select=*&razorpay_order_id=eq.' + enc(p.order_id)) || [];
  if (!group.length) return 'unknown_order';
  if (!group.every(UNPAID)) return 'already_recorded';
  const total = group.reduce((s, b) => s + (b.gross_amount_paise || 0), 0);
  if (Number(p.amount) !== total) {
    await L.logEvent(group[0].id, 'payment_mismatch', Number(p.amount), p.id, 'Razorpay payment of Rs.' + Math.round(p.amount / 100) + ' does not match the booking total of Rs.' + Math.round(total / 100) + ': not recorded, check it in Razorpay');
    return 'amount_mismatch';
  }
  if (group.some(b => b.status === 'cancelled')) {
    await L.logEvent(group[0].id, 'payment_after_cancel', Number(p.amount), p.id, 'Paid after the booking was cancelled: refund it from Razorpay');
    return 'cancelled';
  }
  await payments.markAuthorized(group, { payment_id: p.id, payment_mode: L.gatewayMode(L.razorpayKeys()) });
  return 'recorded';
}

async function bookingsForPayment(paymentId) {
  return await L.rest('bookings?select=*&payment_id=eq.' + enc(paymentId)) || [];
}

// A refund done at Razorpay that the server didn't start (e.g. from the dashboard).
async function refundProcessed(r) {
  const [b] = await bookingsForPayment(r.payment_id);
  if (!b) return 'unknown_payment';
  const seen = await L.rest('payment_events?select=id&kind=eq.refunded&gateway_ref=eq.' + enc(r.id) + '&limit=1');
  if (seen?.length) return 'already_recorded';
  const refunded = (b.refunded_amount_paise || 0) + Number(r.amount);
  const gross = b.gross_amount_paise || 0;
  await L.updateBooking(b.id, { refunded_amount_paise: refunded, payment_status: refunded >= gross ? 'refunded' : 'partially_refunded' });
  await L.logEvent(b.id, 'refunded', Number(r.amount), r.id, 'Refunded at Razorpay');
  return 'recorded';
}

// A refund the server recorded as sent that Razorpay could not complete: it is owed again.
async function refundFailed(r) {
  const [b] = await bookingsForPayment(r.payment_id);
  if (!b) return 'unknown_payment';
  const seen = await L.rest('payment_events?select=id&kind=eq.refund_failed&gateway_ref=eq.' + enc(r.id) + '&limit=1');
  if (seen?.length) return 'already_recorded';
  const counted = await L.rest('payment_events?select=id&kind=eq.refunded&gateway_ref=eq.' + enc(r.id) + '&limit=1');
  if (counted?.length) {
    const refunded = Math.max(0, (b.refunded_amount_paise || 0) - Number(r.amount));
    await L.updateBooking(b.id, { refunded_amount_paise: refunded, payment_status: refunded > 0 ? 'partially_refunded' : 'held' });
  }
  await L.logEvent(b.id, 'refund_failed', Number(r.amount), r.id, 'Razorpay could not complete this refund: send it again or refund by hand');
  return 'recorded';
}

async function paymentFailed(p) {
  if (!p?.order_id) return 'no_order';
  const [b] = await L.rest('bookings?select=id&razorpay_order_id=eq.' + enc(p.order_id)) || [];
  if (!b) return 'unknown_order';
  await L.logEvent(b.id, 'payment_failed', Number(p.amount), p.id, 'Payment failed: ' + String(p.error_description || p.error_reason || 'no reason given').slice(0, 200));
  return 'recorded';
}

async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Use POST' }); return; }
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !L.serviceKey()) { res.status(503).json({ error: 'Webhook is not configured' }); return; }
  const body = await rawBody(req);
  if (!signed(body, req.headers['x-razorpay-signature'], secret)) {
    // A real Razorpay event with a wrong signature means the secret in Razorpay and in Vercel differ.
    if (req.headers['x-razorpay-signature'] && String(body).includes('"event"')) {
      await L.alertAdminsOnce('webhook_bad_signature', 'Razorpay webhook was refused',
        'Razorpay sent an event but its signature did not match RAZORPAY_WEBHOOK_SECRET in Vercel, so payments reach us only when the parent checks again. Set the same secret in Razorpay (Webhooks) and in Vercel, then redeploy.');
    }
    res.status(400).json({ error: 'Bad signature' });
    return;
  }
  let event;
  try { event = JSON.parse(body); } catch { res.status(400).json({ error: 'Bad body' }); return; }
  try { await L.rest('app_settings?on_conflict=key', 'POST', { key: 'razorpay_last_webhook_ok', value: new Date().toISOString(), updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal'); }
  catch (e) { console.error('could not record webhook time:', e.message); }
  const p = event?.payload?.payment?.entity, r = event?.payload?.refund?.entity;
  try {
    let outcome = 'ignored';
    if (['payment.authorized', 'payment.captured', 'order.paid'].includes(event.event)) outcome = await paymentHeld(p);
    else if (event.event === 'payment.failed') outcome = await paymentFailed(p);
    else if (event.event === 'refund.processed') outcome = await refundProcessed(r);
    else if (event.event === 'refund.failed') outcome = await refundFailed(r);
    res.status(200).json({ ok: true, event: event.event, outcome });
  } catch (err) {
    // Razorpay retries anything that isn't a 2xx, which is what a passing database hiccup needs.
    console.error('razorpay webhook failed:', err);
    res.status(500).json({ error: err.message });
  }
}

module.exports = handler;
module.exports.signed = signed;
