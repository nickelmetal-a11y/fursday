import { CHARGED, payoutBucket, sitterNetPaise } from './adminInsights';

// The money story of one booking, in paise, for the admin Ledger. Everything is
// worked out from the booking row (what api/payments wrote) and its
// payment_events (the append-only history); the checks flag rows where the two
// disagree, so an admin can look and correct with a reason.

const STAGES = {
  authorized: 'Card hold, not charged',
  voided: 'Hold released, no charge',
  held: 'Charged',
  paid: 'Charged',
  partially_refunded: 'Charged, part refunded',
  refunded: 'Refunded in full',
};
// Money marked paid with no gateway record came from before online checkout
// (or was recorded by an admin from a UPI/cash payment).
export const stageOf = (b) => (['held', 'paid'].includes(b.payment_status) && !b.payment_mode ? 'Paid outside online checkout'
  : STAGES[b.payment_status] || (b.status === 'cancelled' ? 'Cancelled before payment' : 'Not paid online'));

const PAYOUT = { on_hold: 'On hold', ready: 'Ready to pay', paid: 'Paid to host', disputed: 'Paused (dispute)', uncollected: 'Not collected' };
export const payoutLabel = (b) => {
  const bucket = payoutBucket(b);
  return bucket ? PAYOUT[bucket] : 'Nothing owed';
};

const sumKind = (events, kinds) => events.filter(e => kinds.includes(e.kind)).reduce((s, e) => s + (e.amount_paise || 0), 0);
const inr = (p) => 'Rs.' + (p % 100 ? (p / 100).toFixed(2) : p / 100);

export function ledgerFor(b, sitter, allEvents = []) {
  const events = allEvents.filter(e => e.booking_id === b.id).sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)));
  const gross = b.gross_amount_paise || 0;
  const tip = b.tip_paise || 0;
  const isCharged = CHARGED.includes(b.payment_status);
  const charged = (isCharged ? gross : 0) + tip;
  const refunded = b.refunded_amount_paise || 0;
  const refundOwed = isCharged && b.status === 'cancelled' ? Math.max(0, (b.refund_amount_paise || 0) - refunded) : 0;
  const bucket = payoutBucket(b);
  const hostShare = bucket && bucket !== 'uncollected' ? sitterNetPaise(b, sitter) : 0;
  const tipOwed = bucket === 'paid' && 'tip_paid_out_paise' in b ? Math.max(0, tip - (b.tip_paid_out_paise || 0)) : 0;
  const hostPaid = bucket === 'paid' ? hostShare - tipOwed : 0;
  const hostOwed = hostShare - hostPaid;
  const fursday = charged ? charged - refunded - refundOwed - hostShare : 0;

  const checks = [];
  // An admin correction of a field settles the check that compares it with the entries.
  const corrected = (field) => events.some(e => e.kind === 'adjusted' && String(e.note || '').includes(field + ':'));
  const refundEvents = sumKind(events, ['refunded']) - sumKind(events, ['refund_failed']);
  if (refundEvents !== refunded && !corrected('refunded_amount_paise')) checks.push('Refund entries add up to ' + inr(refundEvents) + ' but the booking says ' + inr(refunded) + ' refunded');
  if (isCharged && b.payment_mode && !events.some(e => e.kind === 'captured')) checks.push('Charged, but there is no capture entry');
  if (b.payment_status === 'authorized' && !events.some(e => e.kind === 'authorized')) checks.push('Card hold, but there is no hold entry');
  if (refundOwed > 0) checks.push('Refund of ' + inr(refundOwed) + ' still to send');
  if (b.status === 'cancelled' && isCharged && b.refund_percentage != null && b.refund_amount_paise != null
    && Math.abs(Math.round(gross * b.refund_percentage / 100) - b.refund_amount_paise) > 1) {
    checks.push(b.refund_percentage + '% of ' + inr(gross) + ' is ' + inr(Math.round(gross * b.refund_percentage / 100)) + ', but the refund due is ' + inr(b.refund_amount_paise));
  }
  if (bucket === 'paid' && !events.some(e => e.kind === 'paid_out') && !corrected('payout_status')) checks.push('Marked paid to the host, but there is no payout entry');
  if (tipOwed > 0) checks.push('Tip of ' + inr(tipOwed) + ' still to pay the host');
  if (charged && fursday < 0) checks.push('Fursday is out of pocket by ' + inr(-fursday) + ' (a promo bigger than the commission?)');
  if (bucket === 'uncollected' && !b.is_meet_greet && (b.gross_amount_paise || 0) > 0) checks.push('Completed, but Fursday has no payment for it: record it under Payouts → Not collected if the parent paid Fursday');

  return {
    booking: b, events, bucket, gross, tip, charged, refunded, refundOwed, hostShare, hostPaid, hostOwed, fursday,
    stage: stageOf(b), payout: payoutLabel(b), checks, adjusted: events.filter(e => e.kind === 'adjusted').length,
  };
}

export function ledgerTotals(rows) {
  const t = { charged: 0, refunded: 0, refundOwed: 0, hostShare: 0, hostPaid: 0, hostOwed: 0, hostDue: 0, hostHeld: 0, fursday: 0, onHold: 0, flagged: 0 };
  rows.forEach(r => {
    ['charged', 'refunded', 'refundOwed', 'hostShare', 'hostPaid', 'hostOwed', 'fursday'].forEach(k => { t[k] += r[k]; });
    // Due now: ready payouts and late tips; held: inside the 24h hold or paused for a dispute.
    if (['on_hold', 'disputed'].includes(r.bucket)) t.hostHeld += r.hostOwed; else t.hostDue += r.hostOwed;
    if (r.booking.payment_status === 'authorized') t.onHold += r.gross;
    if (r.checks.length) t.flagged++;
  });
  return t;
}

const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const rupeesCell = (p) => (p / 100).toFixed(2);

export function ledgerCsv(rows, names = {}) {
  const cols = ['booking_ref', 'booking_date', 'service', 'parent', 'host', 'booking_status', 'payment_status', 'stage', 'refund_pct',
    'charged_rs', 'tip_rs', 'refunded_rs', 'refund_owed_rs', 'host_share_rs', 'host_paid_rs', 'host_owed_rs', 'fursday_rs', 'payout', 'checks'];
  return [cols.join(','), ...rows.map(r => {
    const b = r.booking;
    return [b.booking_ref, b.booking_date, b.service_type, names.parent?.(b), names.host?.(b), b.status, b.payment_status, r.stage, b.refund_percentage,
      rupeesCell(r.charged), rupeesCell(r.tip), rupeesCell(r.refunded), rupeesCell(r.refundOwed), rupeesCell(r.hostShare), rupeesCell(r.hostPaid),
      rupeesCell(r.hostOwed), rupeesCell(r.fursday), r.payout, r.checks.join(' | ')].map(csvCell).join(',');
  })].join('\n');
}

export function eventsCsv(rows) {
  const cols = ['booking_ref', 'when', 'kind', 'amount_rs', 'gateway_ref', 'note'];
  return [cols.join(','), ...rows.flatMap(r => r.events.map(e => [r.booking.booking_ref, e.created_at, e.kind, e.amount_paise == null ? '' : rupeesCell(e.amount_paise), e.gateway_ref, e.note].map(csvCell).join(',')))].join('\n');
}

// Plain-English names for ledger entries.
export const EVENT_LABELS = {
  authorized: 'Card hold placed', captured: 'Charged (host accepted)', voided: 'Hold released, no charge', hold_expired: 'Hold ended before the host accepted (parent asked to pay again)', cancelled: 'Cancelled (amount kept)',
  refunded: 'Refund sent', refund_due: 'Refund owed (send by hand)',
  released: 'Payout ready', paid_out: 'Paid to host', disputed: 'Payout paused (dispute)',
  tipped: 'Tip paid by parent', tip_unpaid: 'Tip owed to host', tip_paid: 'Tip paid to host', adjusted: 'Corrected by admin',
  price_check_failed: 'Price check failed (no payment taken)', refund_failed: 'Refund failed at Razorpay (owed again)',
  payment_failed: 'Payment attempt failed', payment_mismatch: 'Payment amount did not match (not recorded)', payment_after_cancel: 'Paid after cancelling (refund it)',
};
export const eventLabel = (kind) => EVENT_LABELS[kind] || kind;
