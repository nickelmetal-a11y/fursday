// What each person is told and can do once money is involved: the host learns a booking is paid and
// the time is confirmed, a paid booking is cancelled only after an admin confirms the request, an
// unfinished service is completed by Fursday so the host is paid, and a UPI payment that the app
// never heard about is found again. Runs the real api/payments handler (see fakePayments.js).
import crypto from 'crypto';
import { db } from '../testing/fakeSupabase';
import { payments } from '../testing/fakePayments';
import { buildSeed, IDS } from '../testing/seed';
import { createOrder, verifyPayment, capturePayment, requestCancel, decideCancel, cancelBooking, checkPayment, runReleaseCheck } from '../paymentsClient';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const RealDate = Date;
const HOUR = 3600e3;
const SECRET = 'lifecycle-secret';
const DAY = '2027-01-15';
const START = DAY + 'T07:00:00+05:30';
const before = (h) => new RealDate(new RealDate(START).getTime() - h * HOUR).toISOString();
const after = (h) => new RealDate(new RealDate(START).getTime() + h * HOUR).toISOString();
function at(iso) {
  const target = new RealDate(iso).getTime();
  class MockDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(target); else super(...a); }
    static now() { return target; }
  }
  global.Date = MockDate;
}

const row = (id) => db.one('bookings', { id });
const told = (user, type, bookingId) => db.rows('notifications', { user_id: user, type, ...(bookingId ? { booking_id: bookingId } : null) });
let n = 0;
function newBooking(extra = {}) {
  n += 1;
  const id = 'lc' + n;
  db.insert('bookings', {
    id, booking_ref: 'FUR-L' + String(n).padStart(2, '0'), city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
    service_type: 'walk30', booking_date: DAY, time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
    status: 'pending', payment_status: 'unpaid', cancellation_policy: 'moderate', ...extra,
  });
  return id;
}
const sign = (orderId, paymentId) => crypto.createHmac('sha256', SECRET).update(orderId + '|' + paymentId).digest('hex');
async function pay(id) {
  db.signInAs(IDS.ananya);
  const order = await createOrder(id);
  const paymentId = 'pay_' + id;
  return verifyPayment(id, { razorpay_order_id: order.order_id, razorpay_payment_id: paymentId, razorpay_signature: sign(order.order_id, paymentId) });
}
// Paid and accepted: the starting point for cancelling.
async function paidAndAccepted(extra) {
  const id = newBooking(extra);
  at(before(200));
  await pay(id);
  db.signInAs(IDS.priyaUser);
  await capturePayment(id);
  return id;
}

beforeAll(() => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_lifecycle';
  process.env.RAZORPAY_KEY_SECRET = SECRET;
  db.reset(buildSeed());
  db.table('bookings').splice(0);
  db.table('payment_events').splice(0);
  db.one('users', { id: IDS.ananya }).email = 'fursday.test.ananya@example.com';
  payments.reset();
});
afterEach(() => { global.Date = RealDate; });
afterAll(() => { delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; });

describe('After the parent pays', () => {
  test('L1: the host is told it is paid, when, and what they earn; the parent is told it is held', async () => {
    const id = newBooking();
    at(before(100));
    await pay(id);
    const host = told(IDS.priyaUser, 'booking_request', id).at(-1);
    expect(host.body).toMatch(/paid Rs\.400/);
    expect(host.body).toMatch(/2027-01-15 at 07:00 AM/);
    expect(host.body).toMatch(/you earn Rs\.340/);
    const parent = told(IDS.ananya, 'booking_paid', id)[0];
    expect(parent.body).toMatch(/Rs\.400/);
    expect(parent.body).toMatch(/held safely/);
    expect(parent.body).toMatch(/ask from Bookings/);
    expect(row(id).payment_status).toBe('authorized');
  });

  test('L2: paying for an already accepted booking tells the host the time is confirmed and paid', async () => {
    const id = newBooking({ status: 'confirmed' });
    at(before(100));
    await pay(id);
    expect(row(id).payment_status).toBe('held');
    const host = told(IDS.priyaUser, 'booking_confirmed', id)[0];
    expect(host.title).toMatch(/Paid and confirmed/);
    expect(host.body).toMatch(/time is confirmed/);
    expect(host.body).toMatch(/You earn Rs\.340/);
  });
});

describe('Cancelling a paid, accepted booking needs the admin', () => {
  test('L3: a parent cannot cancel directly; the request notifies the admin and the host and changes nothing', async () => {
    const id = await paidAndAccepted();
    db.signInAs(IDS.ananya);
    await expect(cancelBooking(id, 'Change of plans')).rejects.toThrow(/cancellation request/);
    expect(row(id).status).toBe('confirmed');

    const r = await requestCancel(id, 'Change of plans');
    expect(r).toMatchObject({ requested: true, refund_percentage: 100 });
    expect(row(id)).toMatchObject({ status: 'confirmed', payment_status: 'held', cancel_requested_by: 'parent', cancel_request_reason: 'Change of plans' });
    expect(row(id).cancel_requested_at).toBeTruthy();
    expect(told(IDS.admin, 'admin_cancel_request', id)[0].body).toMatch(/parent asked to cancel/);
    expect(told(IDS.priyaUser, 'cancel_requested', id)[0].body).toMatch(/stays on until Fursday confirms/);
    expect(told(IDS.ananya, 'cancel_requested', id)[0].body).toMatch(/100% back/);
    expect(db.rows('payment_events', { booking_id: id }).map(e => e.kind)).toContain('cancel_requested');

    expect(await requestCancel(id, 'again')).toMatchObject({ requested: true, already: true });
    expect(told(IDS.admin, 'admin_cancel_request', id)).toHaveLength(1);
  });

  test('L4: confirming a parent request refunds by the policy; early means in full', async () => {
    const id = await paidAndAccepted();
    db.signInAs(IDS.ananya); await requestCancel(id, 'Change of plans');
    db.signInAs(IDS.admin);
    const r = await decideCancel(id, true, 'Fine, no problem');
    expect(r).toMatchObject({ approved: true, refund_percentage: 100, refund_amount_paise: 40000 });
    expect(row(id)).toMatchObject({ status: 'cancelled', payment_status: 'refunded', refunded_amount_paise: 40000, cancel_requested_at: null });
    expect(told(IDS.ananya, 'booking_cancelled', id)[0].body).toMatch(/Rs\.400 \(100%\) goes back/);
    expect(told(IDS.priyaUser, 'booking_cancelled', id)).toHaveLength(1);
  });

  test('L5: confirming a late parent request follows the policy: no refund, the host keeps the fee', async () => {
    const id = await paidAndAccepted();
    at(before(10));
    db.signInAs(IDS.ananya); await requestCancel(id, 'Change of plans');
    db.signInAs(IDS.admin);
    const r = await decideCancel(id, true);
    expect(r).toMatchObject({ approved: true, refund_percentage: 0, refund_amount_paise: 0 });
    expect(row(id)).toMatchObject({ status: 'cancelled', payment_status: 'held', payout_status: 'on_hold', sitter_payout_paise: 40000 });
    expect(told(IDS.ananya, 'booking_cancelled', id)[0].body).toMatch(/No refund applies/);
  });

  test('L6: a host request refunds the parent in full, even late', async () => {
    const id = await paidAndAccepted();
    at(before(10));
    db.signInAs(IDS.priyaUser);
    expect(await requestCancel(id, 'I am unwell')).toMatchObject({ requested: true, refund_percentage: 100 });
    expect(row(id).status).toBe('confirmed');
    expect(told(IDS.ananya, 'cancel_requested', id)[0].body).toMatch(/host asked to cancel/);
    db.signInAs(IDS.admin);
    expect(await decideCancel(id, true)).toMatchObject({ approved: true, refund_percentage: 100, refund_amount_paise: 40000 });
    expect(row(id)).toMatchObject({ status: 'cancelled', payment_status: 'refunded', cancellation_reason: 'Host: I am unwell' });
  });

  test('L7: declining keeps the booking on and tells both people', async () => {
    const id = await paidAndAccepted();
    db.signInAs(IDS.ananya); await requestCancel(id, 'Change of plans');
    db.signInAs(IDS.admin);
    expect(await decideCancel(id, false, 'The host is already on the way')).toMatchObject({ declined: true });
    expect(row(id)).toMatchObject({ status: 'confirmed', payment_status: 'held', cancel_requested_at: null, cancel_requested_by: null });
    expect(told(IDS.ananya, 'cancel_declined', id)[0].body).toMatch(/still confirmed/);
    expect(told(IDS.priyaUser, 'cancel_declined', id)).toHaveLength(1);
    await expect(decideCancel(id, true)).rejects.toThrow(/no cancellation request/);
  });

  test('L8: only the two people can ask, only an admin can decide, a reason is needed, and unpaid bookings cancel directly', async () => {
    const id = await paidAndAccepted();
    db.signInAs(IDS.rohit);
    await expect(requestCancel(id, 'Not mine')).rejects.toThrow(/not your booking/);
    db.signInAs(IDS.ananya);
    await expect(requestCancel(id, ' ')).rejects.toThrow(/say why/);
    await requestCancel(id, 'Change of plans');
    await expect(decideCancel(id, true)).rejects.toThrow(/Admins only/);
    db.signInAs(IDS.priyaUser);
    await expect(decideCancel(id, true)).rejects.toThrow(/Admins only/);

    const unpaid = newBooking({ status: 'confirmed' });
    db.signInAs(IDS.ananya);
    await expect(requestCancel(unpaid, 'Change of plans')).rejects.toThrow(/cancelled directly/);
    await cancelBooking(unpaid, 'Change of plans');
    expect(row(unpaid).status).toBe('cancelled');
  });
});

describe('A service nobody ended', () => {
  async function startedAndPaid() {
    const id = await paidAndAccepted();
    Object.assign(row(id), { status: 'active', start_otp: '4821', start_verified_at: START });
    return id;
  }

  test('L9: the host and parent are reminded once after the end time, then Fursday completes it and the admin is told to pay', async () => {
    const id = await startedAndPaid();
    db.signInAs(IDS.admin);

    at(after(0.2));
    expect(await runReleaseCheck()).toMatchObject({ endReminded: 0, completed: 0 });

    at(after(0.8));
    expect(await runReleaseCheck()).toMatchObject({ endReminded: 1, completed: 0 });
    expect(row(id).status).toBe('active');
    expect(told(IDS.priyaUser, 'service_end_reminder', id)[0].body).toMatch(/completes it by itself at 09:30/);
    expect(told(IDS.ananya, 'service_end_reminder', id)).toHaveLength(1);
    expect(await runReleaseCheck()).toMatchObject({ endReminded: 0 });
    expect(told(IDS.priyaUser, 'service_end_reminder', id)).toHaveLength(1);

    at(after(3));
    expect(await runReleaseCheck()).toMatchObject({ completed: 1 });
    expect(row(id).status).toBe('completed');
    expect(row(id).end_code_skipped_at).toBeTruthy();
    expect(told(IDS.priyaUser, 'booking_completed', id)[0].body).toMatch(/payout follows/);
    expect(told(IDS.ananya, 'booking_completed', id)).toHaveLength(1);

    at(after(12));
    await runReleaseCheck();
    expect(row(id).payout_status).toBe('on_hold');
    expect(told(IDS.admin, 'admin_payout_due', id)).toHaveLength(0);
    at(after(26));
    await runReleaseCheck();
    expect(row(id).payout_status).toBe('ready');
    const alert = told(IDS.admin, 'admin_payout_due', id)[0];
    expect(alert.title).toMatch(/Rs\.340/);
    expect(alert.body).toMatch(/Mark paid/);
  });

  test('L10: a booking that never started is not completed for anyone', async () => {
    const id = await paidAndAccepted();
    db.signInAs(IDS.admin);
    at(after(6));
    expect(await runReleaseCheck()).toMatchObject({ completed: 0, endReminded: 0 });
    expect(row(id).status).toBe('confirmed');
  });
});

describe('A UPI payment the app never heard about', () => {
  test('L11: the parent can check again and the payment is found', async () => {
    const id = newBooking();
    at(before(100));
    db.signInAs(IDS.ananya);
    const order = await createOrder(id);
    expect(await checkPayment(id)).toMatchObject({ recorded: false });
    expect(row(id).payment_status).not.toBe('authorized');

    payments.orderPayments[order.order_id] = [{ id: 'pay_upi_1', status: 'authorized', amount: 40000 }];
    expect(await checkPayment(id)).toMatchObject({ recorded: true, payment_status: 'authorized' });
    expect(row(id)).toMatchObject({ payment_status: 'authorized', payment_id: 'pay_upi_1' });
    expect(told(IDS.priyaUser, 'booking_request', id)).toHaveLength(1);
    expect(told(IDS.ananya, 'booking_paid', id)).toHaveLength(1);
    expect(await checkPayment(id)).toMatchObject({ recorded: true });
    expect(told(IDS.priyaUser, 'booking_request', id)).toHaveLength(1);
  });

  test('L12: only the parent of the booking can ask', async () => {
    const id = newBooking();
    db.signInAs(IDS.ananya); await createOrder(id);
    db.signInAs(IDS.rohit);
    await expect(checkPayment(id)).rejects.toThrow(/not your booking/);
  });

  test('L13: the hourly check finds a payment instead of cancelling the booking', async () => {
    const id = newBooking({ created_at: before(200) });
    at(before(100));
    db.signInAs(IDS.ananya);
    const order = await createOrder(id);
    payments.orderPayments[order.order_id] = [{ id: 'pay_upi_2', status: 'captured', amount: 40000 }];
    db.signInAs(IDS.admin);
    expect(await runReleaseCheck()).toMatchObject({ recovered: 1 });
    expect(row(id)).toMatchObject({ status: 'pending', payment_status: 'authorized' });
  });

  test('L14: with no payment found, the hourly check cancels the stale checkout as before', async () => {
    const id = newBooking({ created_at: before(200) });
    at(before(100));
    db.signInAs(IDS.ananya); await createOrder(id);
    db.signInAs(IDS.admin);
    const out = await runReleaseCheck();
    expect(out.recovered).toBe(0);
    expect(out.expired).toBeGreaterThanOrEqual(1);
    expect(row(id).status).toBe('cancelled');
  });
});
