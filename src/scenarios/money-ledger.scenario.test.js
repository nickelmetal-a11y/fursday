// Every money path, run through the real payments server (api/payments via
// src/testing/fakePayments.js, with a fake Razorpay in test mode), then read
// back through the admin Ledger's own maths (src/moneyLedger.js). Each scenario
// asserts the expected rupees and records its steps, the booking's money fields
// and the ledger entries. With MONEY_REPORT=<path> the record is written as JSON
// for the owner to review.
import crypto from 'crypto';
import { db } from '../testing/fakeSupabase';
import { payments } from '../testing/fakePayments';
import { buildSeed, IDS } from '../testing/seed';
import { createOrder, verifyPayment, capturePayment, releaseHold, releasePayout, cancelBooking, requestCancel, decideCancel, runReleaseCheck, startTip, verifyTip, adjustMoney } from '../paymentsClient';
import { markPayoutsPaid } from '../AdminPayouts';
import { invokeServer } from '../testing/fakePayments';
import webhook from '../../api/razorpay-webhook';
import { ledgerFor } from '../moneyLedger';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const RealDate = Date;
const HOUR = 3600e3;
const SECRET = 'ledger-secret';
const WALK_DAY = '2027-01-15';
const START = WALK_DAY + 'T07:00:00+05:30';
const before = (hours) => new RealDate(new RealDate(START).getTime() - hours * HOUR).toISOString();
const after = (hours) => new RealDate(new RealDate(START).getTime() + hours * HOUR).toISOString();

function at(iso) {
  const target = new RealDate(iso).getTime();
  class MockDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(target); else super(...a); }
    static now() { return target; }
  }
  global.Date = MockDate;
}

const MONEY = ['status', 'payment_status', 'payment_mode', 'gross_amount_paise', 'sitter_payout_paise', 'tip_paise', 'tip_paid_out_paise', 'refund_percentage',
  'refund_amount_paise', 'refunded_amount_paise', 'payout_status', 'payout_release_at', 'cancellation_policy', 'cancellation_reason'];
const row = (id) => db.one('bookings', { id });
const sitterOf = (b) => db.one('sitter_profiles', { id: b.sitter_id });
const ledger = (id) => ledgerFor(row(id), sitterOf(row(id)), db.table('payment_events'));
const NAMES = { [IDS.rohit]: 'Rohit (parent, real account)', [IDS.ananya]: 'Ananya (parent)', [IDS.priyaUser]: 'Priya (host, 15%)', [IDS.sunitaUser]: 'Sunita (Founding host, 0%)', [IDS.admin]: 'Admin', system: 'Daily sweep' };

const report = [];
let current;
function scenario(code, title, expect) { current = { code, title, expect, steps: [], bookings: [] }; report.push(current); }
async function step(who, what, fn, ids) {
  db.signInAs(who === 'system' ? IDS.admin : who);
  let outcome = 'ok';
  try { const r = await fn(); if (r && r.outcome) outcome = r.outcome; } catch (e) { outcome = 'refused: ' + e.message; }
  const watch = ids || current.bookings;
  current.steps.push({ when: new Date().toISOString(), who: NAMES[who] || who, what, outcome, after: watch.map(id => ({ ref: row(id).booking_ref, ...Object.fromEntries(MONEY.map(k => [k, row(id)[k] ?? null])) })) });
  return outcome;
}
function finish() {
  current.result = current.bookings.map(id => {
    const l = ledger(id);
    return {
      ref: row(id).booking_ref, booking: Object.fromEntries(MONEY.map(k => [k, row(id)[k] ?? null])),
      ledger: { stage: l.stage, payout: l.payout, charged: l.charged, refunded: l.refunded, refundOwed: l.refundOwed, hostShare: l.hostShare, hostPaid: l.hostPaid, hostOwed: l.hostOwed, fursday: l.fursday, checks: l.checks },
      entries: l.events.map(e => ({ when: e.created_at, kind: e.kind, amount_paise: e.amount_paise ?? null, ref: e.gateway_ref || null, note: e.note || null })),
    };
  });
}

let n = 0;
function newBooking(extra = {}) {
  n += 1;
  const id = 'm' + n;
  db.insert('bookings', {
    id, booking_ref: 'FUR-M' + String(n).padStart(2, '0'), city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
    service_type: 'walk30', booking_date: WALK_DAY, time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
    status: 'pending', payment_status: 'unpaid', cancellation_policy: 'moderate', ...extra,
  });
  current.bookings.push(id);
  return id;
}
const sign = (orderId, paymentId) => crypto.createHmac('sha256', SECRET).update(orderId + '|' + paymentId).digest('hex');
async function pay(ids) {
  const order = await createOrder(ids.length > 1 ? ids : ids[0]);
  const paymentId = 'pay_' + ids[0];
  return verifyPayment(ids[0], { razorpay_order_id: order.order_id, razorpay_payment_id: paymentId, razorpay_signature: sign(order.order_id, paymentId) });
}
const complete = (id) => { Object.assign(row(id), { status: 'completed', completed_at: new Date().toISOString() }); return { outcome: 'walk done' }; };
const markPaid = (id) => markPayoutsPaid([{ id, amount: ledger(id).hostShare / 100, tipPaise: row(id).tip_paise || 0 }]);
const rupees = (r) => Math.round(r * 100);
// A paid, accepted booking is cancelled in two steps: the parent asks, an admin confirms (refund by the policy).
async function parentCancel(id, reason) {
  await requestCancel(id, reason);
  db.signInAs(IDS.admin);
  try { return await decideCancel(id, true); } finally { db.signInAs(IDS.ananya); }
}

// Paid, accepted: the usual start for the cancellation scenarios.
async function paidAndAccepted(extra) {
  const id = newBooking(extra);
  at(before(200));
  await step(IDS.ananya, 'Books a Rs.400 walk and pays', () => pay([id]));
  await step(IDS.priyaUser, 'Accepts (money is charged now)', () => capturePayment(id));
  return id;
}

beforeAll(() => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_ledger';
  process.env.RAZORPAY_KEY_SECRET = SECRET;
  db.reset(buildSeed());
  db.table('bookings').splice(0);
  db.table('payment_events').splice(0);
  // Test-mode keys only serve @example.com test accounts.
  db.one('users', { id: IDS.ananya }).email = 'fursday.test.ananya@example.com';
  payments.reset();
});
afterEach(() => { global.Date = RealDate; });
afterAll(() => {
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  if (process.env.MONEY_REPORT) require('fs').writeFileSync(process.env.MONEY_REPORT, JSON.stringify({ ran: new RealDate().toISOString(), scenarios: report }, null, 2));
});

describe('Payment complete', () => {
  test('M1: paid → accepted → walk done → released 24h later → admin pays the host', async () => {
    scenario('M1', 'Payment complete, host paid', 'Parent charged Rs.400. Host gets Rs.340 (15% commission). Fursday keeps Rs.60.');
    const id = await paidAndAccepted();
    at(after(1)); await step(IDS.priyaUser, 'Finishes the walk', () => complete(id));
    at(after(12)); await step('system', 'Daily sweep, 12h after: still inside the 24h hold', () => runReleaseCheck());
    expect(row(id).payout_status).toBe('on_hold');
    at(after(26)); await step('system', 'Daily sweep, 26h after: payout ready', () => runReleaseCheck());
    await step(IDS.admin, 'Pays Rs.340 to the host by UPI and marks it paid', () => markPaid(id));
    finish();
    expect(ledger(id)).toMatchObject({ charged: rupees(400), refunded: 0, hostShare: rupees(340), hostPaid: rupees(340), hostOwed: 0, fursday: rupees(60), checks: [] });
    expect(db.rows('payment_events', { booking_id: id }).map(e => e.kind)).toEqual(['authorized', 'captured', 'released', 'paid_out']);
  });

  test('M2: a Founding host pays no commission', async () => {
    scenario('M2', 'Founding host, 0% commission', 'Parent charged Rs.400. Sunita gets all Rs.400. Fursday keeps Rs.0.');
    const id = newBooking({ sitter_id: IDS.sunita });
    at(before(100)); await step(IDS.ananya, 'Books and pays Rs.400', () => pay([id]));
    await step(IDS.sunitaUser, 'Accepts', () => capturePayment(id));
    at(after(1)); await step(IDS.sunitaUser, 'Finishes the walk', () => complete(id));
    at(after(25)); await step('system', 'Daily sweep: payout ready', () => runReleaseCheck());
    finish();
    expect(ledger(id)).toMatchObject({ charged: rupees(400), hostShare: rupees(400), hostOwed: rupees(400), fursday: 0 });
  });

  test('M3: a promo makes the parent pay Rs.300; the host still gets the full share', async () => {
    scenario('M3', 'Promo code (Rs.100 off)', 'Parent pays Rs.300. Host still gets Rs.340 of their Rs.400 price. Fursday is Rs.40 out of pocket, and the Ledger flags it.');
    const id = newBooking({ gross_amount_paise: 30000 });
    db.insert('promo_usage', { promo_code_id: 'promo-welcome100', booking_id: id, user_id: IDS.ananya, discount_amount: 100 });
    at(before(100)); await step(IDS.ananya, 'Books with WELCOME100 and pays Rs.300', () => pay([id]));
    await step(IDS.priyaUser, 'Accepts', () => capturePayment(id));
    at(after(1)); await step(IDS.priyaUser, 'Finishes the walk', () => complete(id));
    at(after(25)); await step('system', 'Daily sweep: payout ready', () => runReleaseCheck());
    finish();
    expect(ledger(id)).toMatchObject({ charged: rupees(300), hostShare: rupees(340), fursday: -rupees(40) });
    expect(ledger(id).checks).toEqual([expect.stringMatching(/out of pocket by Rs\.40/)]);
  });

  test('M4: a Rs.100 tip goes to the host in full', async () => {
    scenario('M4', 'Tip after the walk', 'Parent charged Rs.400 + Rs.100 tip. Host gets Rs.340 + Rs.100 = Rs.440. Fursday keeps Rs.60 (no commission on tips).');
    const id = await paidAndAccepted();
    at(after(1)); await step(IDS.priyaUser, 'Finishes the walk', () => complete(id));
    await step(IDS.ananya, 'Tips Rs.100', async () => {
      const order = await startTip(id, 10000);
      return verifyTip(id, { razorpay_order_id: order.order_id, razorpay_payment_id: 'pay_tip_' + id, razorpay_signature: sign(order.order_id, 'pay_tip_' + id) });
    });
    at(after(25)); await step('system', 'Daily sweep: payout ready', () => runReleaseCheck());
    await step(IDS.admin, 'Pays Rs.440 and marks it paid', () => markPaid(id));
    finish();
    expect(ledger(id)).toMatchObject({ charged: rupees(500), hostShare: rupees(440), hostPaid: rupees(440), fursday: rupees(60), checks: [] });
  });

  test('M5: a tip after the payout was paid stays owed until the admin pays it', async () => {
    scenario('M5', 'Late tip (after the payout)', 'Host was paid Rs.340. The Rs.100 tip that came later shows as still owed, and the Ledger flags it.');
    const id = await paidAndAccepted();
    at(after(1)); await step(IDS.priyaUser, 'Finishes the walk', () => complete(id));
    at(after(25)); await step('system', 'Daily sweep: payout ready', () => runReleaseCheck());
    await step(IDS.admin, 'Pays Rs.340 and marks it paid', () => markPaid(id));
    at(after(30)); await step(IDS.ananya, 'Tips Rs.100', async () => {
      const order = await startTip(id, 10000);
      return verifyTip(id, { razorpay_order_id: order.order_id, razorpay_payment_id: 'pay_latetip', razorpay_signature: sign(order.order_id, 'pay_latetip') });
    });
    finish();
    expect(ledger(id)).toMatchObject({ charged: rupees(500), hostShare: rupees(440), hostPaid: rupees(340), hostOwed: rupees(100), fursday: rupees(60) });
    expect(ledger(id).checks).toEqual([expect.stringMatching(/Tip of Rs\.100 still to pay/)]);
  });

  test('M6: a weekly plan of 3 walks is paid once and charged when the host accepts', async () => {
    scenario('M6', 'Weekly plan, 3 walks, one payment', 'One Rs.1,200 payment covers 3 walks. Accepting one charges all three. Each walk earns the host Rs.340.');
    const ids = [newBooking(), newBooking({ booking_date: '2027-01-17' }), newBooking({ booking_date: '2027-01-19' })];
    at(before(100)); await step(IDS.ananya, 'Books 3 walks and pays Rs.1,200 once', () => pay(ids));
    await step(IDS.priyaUser, 'Accepts the plan', () => capturePayment(ids[0]));
    finish();
    ids.forEach(id => expect(row(id)).toMatchObject({ status: 'confirmed', payment_status: 'held', payout_status: 'on_hold' }));
    expect(payments.razorpayCalls.filter(c => c.path === '/payments/pay_' + ids[0] + '/capture')).toEqual([expect.objectContaining({ body: { amount: 120000, currency: 'INR' } })]);
  });
});

describe('No charge', () => {
  test('M7: the host declines: the card hold is released', async () => {
    scenario('M7', 'Host declines', 'Card hold of Rs.400 released. Nothing charged, nothing owed.');
    const id = newBooking();
    at(before(100)); await step(IDS.ananya, 'Books and pays (card hold)', () => pay([id]));
    await step(IDS.priyaUser, 'Declines', () => releaseHold(id, 'Declined by host'));
    finish();
    expect(ledger(id)).toMatchObject({ stage: 'Hold released, no charge', charged: 0, refunded: 0, hostShare: 0, fursday: 0, checks: [] });
  });

  test('M8: the host never replies: the sweep releases the hold after 24h', async () => {
    scenario('M8', 'Host never replies', 'After 24 hours the daily sweep releases the Rs.400 hold. Nothing charged.');
    const id = newBooking();
    at(before(100)); await step(IDS.ananya, 'Books and pays (card hold)', () => pay([id]));
    at(before(70)); await step('system', 'Daily sweep, 30h later', () => runReleaseCheck());
    finish();
    expect(row(id)).toMatchObject({ status: 'cancelled', payment_status: 'voided' });
    expect(ledger(id)).toMatchObject({ charged: 0, fursday: 0 });
  });

  test('M9: the parent cancels before the host accepts: the hold is released in full', async () => {
    scenario('M9', 'Parent cancels before acceptance', 'Hold released whatever the timing. Nothing charged.');
    const id = newBooking();
    at(before(100)); await step(IDS.ananya, 'Books and pays (card hold)', () => pay([id]));
    at(before(5)); await step(IDS.ananya, 'Cancels 5h before the walk', () => cancelBooking(id, 'Plans changed'));
    finish();
    expect(ledger(id)).toMatchObject({ stage: 'Hold released, no charge', charged: 0, refunded: 0 });
  });
});

describe('Refunds by timing and policy', () => {
  const cases = [
    ['M10', 'moderate', 100, 100, 'more than 72h before'],
    ['M11', 'moderate', 48, 75, '24 to 72h before'],
    ['M12', 'moderate', 10, 0, 'less than 24h before'],
    ['M13', 'flexible', 30, 100, 'more than 24h before'],
    ['M14', 'flexible', 20, 0, 'less than 24h before'],
    ['M15', 'strict', 200, 100, 'more than 7 days before'],
    ['M16', 'strict', 60, 50, '48h to 7 days before'],
    ['M17', 'strict', 30, 0, 'less than 48h before'],
  ];
  test.each(cases)('%s: %s policy, parent cancels %ih before: %i%% back', async (code, policy, hours, pct, when) => {
    const back = 400 * pct / 100;
    const fee = 400 - back;
    scenario(code, 'Parent cancels ' + when + ' (' + policy + ' policy)',
      'Refund ' + pct + '% = Rs.' + back + '. ' + (fee ? 'Host keeps a Rs.' + fee + ' fee, gets Rs.' + fee * 0.85 + ' after commission; Fursday keeps Rs.' + fee * 0.15 + '.' : 'Host gets nothing; Fursday keeps nothing.'));
    const id = newBooking({ cancellation_policy: policy });
    at(before(250)); await step(IDS.ananya, 'Books a Rs.400 walk and pays', () => pay([id]));
    await step(IDS.priyaUser, 'Accepts (money is charged now)', () => capturePayment(id));
    at(before(hours)); await step(IDS.ananya, 'Asks to cancel ' + hours + 'h before the walk; Fursday confirms', () => parentCancel(id, 'Plans changed'));
    if (fee) { at(after(25)); await step('system', 'Daily sweep: the fee becomes payable', () => runReleaseCheck()); }
    finish();
    expect(row(id)).toMatchObject({ status: 'cancelled', refund_percentage: pct, refunded_amount_paise: rupees(back), refund_amount_paise: rupees(back) });
    expect(ledger(id)).toMatchObject({ charged: rupees(400), refunded: rupees(back), refundOwed: 0, hostShare: rupees(fee * 0.85), fursday: rupees(fee * 0.15), checks: [] });
    expect(payments.razorpayCalls.filter(c => c.path === '/payments/pay_' + id + '/refund').map(c => c.body.amount)).toEqual(back ? [rupees(back)] : []);
    if (fee) expect(row(id).payout_status).toBe('ready');
  });

  test('M18: the host cancels after accepting: full refund, nothing for the host', async () => {
    scenario('M18', 'Host cancels after accepting', 'Full Rs.400 refund to the parent. Host gets nothing. Fursday keeps nothing.');
    const id = await paidAndAccepted();
    at(before(5)); await step(IDS.priyaUser, 'Asks to cancel the job 5h before; Fursday confirms', async () => {
      await requestCancel(id, 'Family emergency');
      db.signInAs(IDS.admin);
      return decideCancel(id, true);
    });
    finish();
    expect(ledger(id)).toMatchObject({ stage: 'Refunded in full', charged: rupees(400), refunded: rupees(400), hostShare: 0, fursday: 0, checks: [] });
  });

  test('M19: the admin cancels: full refund even inside 24h', async () => {
    scenario('M19', 'Fursday cancels', 'Admin cancels 3h before: full Rs.400 refund whatever the policy.');
    const id = await paidAndAccepted({ cancellation_policy: 'strict' });
    at(before(3)); await step(IDS.admin, 'Cancels for the parent', () => cancelBooking(id, 'Cancelled by Fursday: host unwell'));
    finish();
    expect(ledger(id)).toMatchObject({ charged: rupees(400), refunded: rupees(400), hostShare: 0, fursday: 0 });
  });
});

describe('Disputes, refunds by hand and admin corrections', () => {
  test('M20: a reported problem pauses the payout until the admin releases it', async () => {
    scenario('M20', 'Parent reports a problem', 'Payout pauses at Rs.340 while the dispute is open, then the admin releases it.');
    const id = await paidAndAccepted();
    at(after(1)); await step(IDS.priyaUser, 'Finishes the walk', () => complete(id));
    await step(IDS.ananya, 'Reports a problem', () => db.insert('disputes', { booking_id: id, status: 'open', reason: 'Walk was 10 minutes short' }));
    at(after(25)); await step('system', 'Daily sweep: payout paused', () => runReleaseCheck());
    expect(row(id).payout_status).toBe('disputed');
    await step(IDS.admin, 'Settles the dispute and releases the payout', () => releasePayout(id, 'Dispute settled: released by Fursday'));
    finish();
    expect(ledger(id)).toMatchObject({ payout: 'Ready to pay', hostOwed: rupees(340), fursday: rupees(60) });
  });

  test('M21: an old payment without online refunds: refund owed until the admin records it', async () => {
    scenario('M21', 'Refund sent by hand', 'Old payment (before online checkout). Cancel 100h before → Rs.400 owed by hand; the Ledger flags it until the admin records the refund with a reason.');
    const id = newBooking({ status: 'confirmed', payment_status: 'paid', payment_id: 'pay_old' });
    at(before(100)); await step(IDS.ananya, 'Asks to cancel 100h before the walk; Fursday confirms', () => parentCancel(id, 'Plans changed'));
    expect(ledger(id)).toMatchObject({ refundOwed: rupees(400) });
    expect(ledger(id).checks).toEqual([expect.stringMatching(/Refund of Rs\.400 still to send/)]);
    await step(IDS.admin, 'Sends Rs.400 by UPI, then records it in the Ledger', () => adjustMoney(id, { refunded_amount_paise: 40000, payment_status: 'refunded' }, 'Refund sent by UPI, ref 4412'));
    finish();
    expect(ledger(id)).toMatchObject({ refunded: rupees(400), refundOwed: 0, fursday: 0, checks: [] });
    expect(db.rows('payment_events', { booking_id: id, kind: 'adjusted' })[0].note).toBe('refunded_amount_paise: Rs.0 → Rs.400; payment_status: paid → refunded. Reason: Refund sent by UPI, ref 4412 (by admin@test.example)');
  });

  test('M22: the admin corrects the host price; the old value and reason stay in the history', async () => {
    scenario('M22', 'Admin correction', 'Host was owed Rs.340; admin corrects the host price to Rs.450 (agreed extra time), so the host is owed Rs.382.50. The change and reason are kept.');
    const id = await paidAndAccepted();
    at(after(1)); await step(IDS.priyaUser, 'Finishes the walk', () => complete(id));
    at(after(25)); await step('system', 'Daily sweep: payout ready', () => runReleaseCheck());
    await step(IDS.admin, 'Corrects the host price to Rs.450', () => adjustMoney(id, { sitter_payout_paise: 45000 }, 'Agreed 15 extra minutes with the parent'));
    await step(IDS.priyaUser, 'A host tries the same correction', () => adjustMoney(id, { sitter_payout_paise: 90000 }, 'I want more'));
    await step(IDS.admin, 'Tries to save without a reason', () => adjustMoney(id, { sitter_payout_paise: 50000 }, ''));
    finish();
    expect(ledger(id)).toMatchObject({ hostShare: 38250, fursday: 40000 - 38250 });
    expect(current.steps.slice(-2).map(s => s.outcome)).toEqual(['refused: Only Fursday can correct the money record', 'refused: Give a reason of at least 5 characters']);
    expect(db.rows('admin_audit_logs', { resource_id: id, action: 'money_override' })).toHaveLength(1);
  });
});

describe('Safety fixes', () => {
  const gatewayOff = async (fn) => {
    const id = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET;
    try { return await fn(); } finally { process.env.RAZORPAY_KEY_ID = id; process.env.RAZORPAY_KEY_SECRET = secret; }
  };

  test('M23: a completed job Fursday never collected owes the host nothing until the payment is recorded', async () => {
    scenario('M23', 'Not collected (no online payment)', 'Walk done but nothing paid through Fursday: host owed Rs.0, the job waits under Payouts → Not collected. Once the admin records the parent\'s UPI payment, the host is owed Rs.340.');
    const id = newBooking({ status: 'confirmed' });
    at(after(1)); await step(IDS.priyaUser, 'Finishes the walk (parent never paid online)', () => complete(id));
    expect(ledger(id)).toMatchObject({ payout: 'Not collected', hostShare: 0, hostOwed: 0, charged: 0 });
    expect(ledger(id).checks).toEqual([expect.stringMatching(/Fursday has no payment for it/)]);
    await step(IDS.admin, 'Tries to mark the host payout ready first', () => adjustMoney(id, { payout_status: 'ready' }, 'Pay the host'));
    await step(IDS.admin, 'Records Rs.400 received by UPI', () => adjustMoney(id, { payment_status: 'paid' }, 'Parent paid Fursday outside the app: UPI 4412'));
    finish();
    expect(current.steps[1].outcome).toBe("refused: The host is owed nothing until Fursday has the parent’s payment: record the payment first");
    expect(ledger(id)).toMatchObject({ payout: 'Ready to pay', charged: rupees(400), hostShare: rupees(340), fursday: rupees(60), checks: [] });
  });

  test('M24: unsafe corrections are refused and change nothing', async () => {
    scenario('M24', 'Unsafe corrections refused', 'Each of these is refused and the booking is unchanged: faking a card hold, a refund bigger than the charge, any change during a card hold.');
    const paid = await paidAndAccepted();
    const hold = newBooking();
    await step(IDS.ananya, 'Books another walk and pays (card hold)', () => pay([hold]), [hold]);
    const before = { ...row(paid) };
    await step(IDS.admin, 'Sets payment to "Card hold" on the accepted booking', () => adjustMoney(paid, { payment_status: 'authorized' }, 'Testing a bad change'));
    await step(IDS.admin, 'Records a Rs.500 refund on a Rs.400 booking', () => adjustMoney(paid, { refunded_amount_paise: 50000 }, 'Testing a bad change'));
    await step(IDS.admin, 'Changes the price while the card hold is pending', () => adjustMoney(hold, { gross_amount_paise: 30000 }, 'Testing a bad change'), [hold]);
    finish();
    expect(current.steps.slice(-3).map(s => s.outcome)).toEqual([
      'refused: Card hold, charged and released are set only by the payment flow',
      'refused: Refund sent can’t be more than the parent paid (Rs.400)',
      'refused: A card hold is in progress: let the host accept or decline it first',
    ]);
    expect(row(paid)).toEqual(before);
    expect(row(hold).gross_amount_paise).toBe(40000);
    expect(db.rows('payment_events', { kind: 'adjusted', booking_id: paid })).toHaveLength(0);
  });

  test('M25: a correction whose history entry cannot be saved is undone', async () => {
    scenario('M25', 'History entry fails', 'The correction is saved, its history entry fails, so the booking goes back to how it was and the admin sees an error.');
    const id = await paidAndAccepted();
    at(after(1)); await step(IDS.priyaUser, 'Finishes the walk', () => complete(id));
    const realInsert = db.insert;
    db.insert = (table, r) => { if (table === 'payment_events' && r.kind === 'adjusted') throw new Error('database unavailable'); return realInsert.call(db, table, r); };
    try {
      await step(IDS.admin, 'Corrects the host price to Rs.450 while the history table is down', () => adjustMoney(id, { sitter_payout_paise: 45000 }, 'Agreed extra time'));
    } finally { db.insert = realInsert; }
    finish();
    expect(current.steps[current.steps.length - 1].outcome).toMatch(/^refused: Could not save the history entry, so nothing was changed/);
    expect(row(id).sitter_payout_paise).toBe(40000);
  });

  test('M26: commission is fixed at booking time; making the host Founding later changes nothing', async () => {
    scenario('M26', 'Commission fixed at booking', 'Booked at 15%. The admin makes Priya a Founding host afterwards: this walk still pays her Rs.340, the next one would pay Rs.400.');
    const id = await paidAndAccepted({ commission_pct: 15 });
    at(after(1)); await step(IDS.priyaUser, 'Finishes the walk', () => complete(id));
    await step(IDS.admin, 'Makes Priya a Founding host', () => { db.one('sitter_profiles', { id: IDS.priya }).is_founding_sitter = true; });
    finish();
    expect(ledger(id)).toMatchObject({ hostShare: rupees(340), fursday: rupees(60) });
    expect(ledgerFor({ ...row(id), commission_pct: null }, sitterOf(row(id)), [])).toMatchObject({ hostShare: rupees(400) });
    db.one('sitter_profiles', { id: IDS.priya }).is_founding_sitter = false;
  });

  test('M27: the host is told about an unpaid request by the server, once, and the daily sweep catches any missed', async () => {
    scenario('M27', 'Host alert for unpaid requests', 'No online payments: the server alerts the host when the booking is made. A booking whose app closed before that is alerted by the next daily sweep. Nobody is alerted twice.');
    const a = newBooking({ pet_parent_id: IDS.rohit });
    const missed = newBooking({ pet_parent_id: IDS.rohit, booking_date: '2027-01-16', created_at: before(240) });
    at(before(239));
    await gatewayOff(async () => {
      await step(IDS.rohit, 'Books; the app asks the server for checkout (none: payments are off)', () => createOrder(a), [a]);
      await step('system', 'Daily sweep: finds the booking whose host was never told', () => runReleaseCheck(), [missed]);
      await step('system', 'Daily sweep again', () => runReleaseCheck(), [missed]);
    });
    finish();
    const alerts = (id) => db.rows('notifications', { user_id: IDS.priyaUser, booking_id: id }).filter(n => n.type === 'booking_request');
    expect(alerts(a)).toHaveLength(1);
    expect(alerts(missed)).toEqual([expect.objectContaining({ title: 'New booking request FUR-M' + missed.slice(1).padStart(2, '0'), body: 'A parent asked for a walk on 2027-01-16 at 07:00 AM. Open Fursday to accept or decline.' })]);
  });
});

describe('Razorpay readiness', () => {
  const HOOK_SECRET = 'hook-secret';
  const hook = async (event, payload, secret = HOOK_SECRET) => {
    const body = JSON.stringify({ event, payload });
    const res = await invokeServer(webhook, { headers: { 'x-razorpay-signature': crypto.createHmac('sha256', secret).update(body).digest('hex') }, body });
    if (res.statusCode >= 400) throw new Error(res.statusCode + ' ' + res.body.error);
    return res.body;
  };
  beforeAll(() => { process.env.RAZORPAY_WEBHOOK_SECRET = HOOK_SECRET; });
  afterAll(() => { delete process.env.RAZORPAY_WEBHOOK_SECRET; });

  test('M28: a booking sent with a tampered Rs.1 price is refused before any payment', async () => {
    scenario('M28', 'Tampered price refused', "The app is made to send Rs.1 for Priya's Rs.400 walk. The server refuses checkout, records why, and no Razorpay order is made.");
    const id = newBooking({ gross_amount_paise: 100, sitter_payout_paise: 100 });
    at(before(100)); await step(IDS.ananya, 'Tries to pay Rs.1', () => pay([id]));
    finish();
    expect(current.steps[0].outcome).toBe('refused: This booking’s price doesn’t match the host’s prices. Please go back and book again.');
    expect(db.rows('payment_events', { booking_id: id, kind: 'price_check_failed' })[0].note).toBe('Host price Rs.1 is below the host’s own minimum Rs.400');
    expect(payments.razorpayCalls.filter(c => c.path === '/orders' && c.body.notes.booking_id === id)).toHaveLength(0);
  });

  test("M29: Razorpay's webhook records a payment when the parent's app closed before confirming", async () => {
    scenario('M29', 'Payment recorded by webhook', "Ananya pays but her app closes before it can confirm. Razorpay's webhook records the card hold and alerts the host; the same event again changes nothing.");
    const id = newBooking();
    at(before(100));
    let order;
    const paid = { payment: { entity: { id: 'pay_hook', order_id: null, amount: 40000, status: 'authorized' } } };
    await step(IDS.ananya, 'Opens checkout and pays; the app closes before confirming', async () => { order = await createOrder(id); paid.payment.entity.order_id = order.order_id; });
    await step('system', 'Razorpay webhook: payment.authorized', () => hook('payment.authorized', paid));
    await step('system', 'Razorpay sends the same event again', () => hook('payment.authorized', paid));
    await step(IDS.priyaUser, 'Accepts (money is charged now)', () => capturePayment(id));
    finish();
    expect(row(id)).toMatchObject({ payment_status: 'held', payment_id: 'pay_hook', status: 'confirmed' });
    expect(db.rows('payment_events', { booking_id: id, kind: 'authorized' })).toHaveLength(1);
    expect(db.rows('notifications', { user_id: IDS.priyaUser, booking_id: id, type: 'booking_request' })).toHaveLength(1);
  });

  test('M30: a refund Razorpay could not complete is owed again', async () => {
    scenario('M30', 'Refund failed at Razorpay', 'Ananya cancels 100h before: Rs.400 refund sent. Razorpay later reports the refund failed, so Rs.400 is owed again and the Ledger flags it.');
    const id = await paidAndAccepted();
    at(before(100)); await step(IDS.ananya, 'Asks to cancel 100h before the walk; Fursday confirms', () => parentCancel(id, 'Plans changed'));
    const refund = db.rows('payment_events', { booking_id: id, kind: 'refunded' })[0];
    const failed = { refund: { entity: { id: refund.gateway_ref, payment_id: row(id).payment_id, amount: 40000 } } };
    await step('system', 'Razorpay webhook: refund.failed', () => hook('refund.failed', failed));
    await step('system', 'Razorpay sends the same event again', () => hook('refund.failed', failed));
    finish();
    expect(row(id)).toMatchObject({ refunded_amount_paise: 0, payment_status: 'held' });
    expect(ledger(id)).toMatchObject({ refunded: 0, refundOwed: rupees(400) });
    expect(ledger(id).checks).toEqual(['Refund of Rs.400 still to send']);
  });

  test('M31: a webhook with a wrong signature is refused and changes nothing', async () => {
    scenario('M31', 'Forged webhook refused', 'Someone posts a fake "payment.authorized" without Razorpay\'s secret: refused, the booking stays unpaid.');
    const id = newBooking();
    at(before(100));
    let order;
    await step(IDS.ananya, "Opens checkout but doesn't pay", async () => { order = await createOrder(id); });
    await step('system', 'Forged webhook: payment.authorized', () => hook('payment.authorized', { payment: { entity: { id: 'pay_fake', order_id: order.order_id, amount: 40000, status: 'authorized' } } }, 'wrong-secret'));
    finish();
    expect(current.steps[1].outcome).toBe('refused: 400 Bad signature');
    expect(row(id).payment_status).toBe('unpaid');
  });

  test('M32: a checkout opened but never paid is hidden from the host and cancelled after a day', async () => {
    scenario('M32', 'Abandoned checkout', 'Ananya opens checkout and leaves. The host never sees it; the next daily sweep after 24h cancels it and tells Ananya.');
    const id = newBooking({ created_at: before(100) });
    at(before(100)); await step(IDS.ananya, 'Opens checkout and leaves without paying', () => createOrder(id));
    at(before(70)); await step('system', 'Daily sweep, 30h later', () => runReleaseCheck());
    finish();
    expect(row(id)).toMatchObject({ status: 'cancelled', cancellation_reason: 'Payment not completed' });
    expect(db.rows('notifications', { user_id: IDS.ananya, booking_id: id, type: 'booking_cancelled' })).toHaveLength(1);
    expect(db.rows('notifications', { user_id: IDS.priyaUser, booking_id: id })).toHaveLength(0);
  });
});
