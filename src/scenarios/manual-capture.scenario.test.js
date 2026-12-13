// Manual capture, finished: a hold that has ended is never taken as money, and a declined request tells the
// parent honestly when the hold comes back.
import { db } from '../testing/fakeSupabase';
import { payments } from '../testing/fakePayments';
import { buildSeed, IDS } from '../testing/seed';
import { createOrder, capturePayment, releaseHold, runReleaseCheck } from '../paymentsClient';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const row = (id) => db.one('bookings', { id });
const told = (user, type, bookingId) => db.rows('notifications', { user_id: user, type, ...(bookingId ? { booking_id: bookingId } : null) });
const events = (id, kind) => db.rows('payment_events', { booking_id: id, kind });
let n = 0;
function paidBooking(extra = {}) {
  n += 1;
  const id = 'mc' + n;
  db.insert('bookings', {
    id, booking_ref: 'FUR-M' + String(n).padStart(2, '0'), city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
    service_type: 'walk30', booking_date: '2027-03-05', time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
    status: 'pending', cancellation_policy: 'moderate',
    payment_status: 'authorized', payment_mode: 'test', payment_id: 'pay_' + id, paid_at: new Date().toISOString(), ...extra,
  });
  return id;
}

beforeAll(() => { process.env.RAZORPAY_KEY_ID = 'rzp_test_capture'; process.env.RAZORPAY_KEY_SECRET = 'capture-secret'; });
afterAll(() => { delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; });
beforeEach(() => {
  db.reset(buildSeed());
  db.table('bookings').splice(0);
  db.table('payment_events').splice(0);
  db.table('notifications').splice(0);
  db.one('users', { id: IDS.ananya }).email = 'fursday.test.ananya@example.com';
  payments.reset();
});

describe('Accepting after the hold ended', () => {
  test('H1: the host cannot take a hold Razorpay already released: nothing is charged, the parent is asked to pay again', async () => {
    const id = paidBooking();
    payments.paymentStatus['pay_' + id] = 'refunded';
    db.signInAs(IDS.priyaUser);
    await expect(capturePayment(id)).rejects.toMatchObject({ code: 'hold_expired', message: expect.stringMatching(/hold has ended/) });
    expect(payments.razorpayCalls.filter(c => c.path.endsWith('/capture'))).toHaveLength(0);
    expect(row(id)).toMatchObject({ status: 'pending', payment_status: 'voided', payout_status: null });
    expect(events(id, 'hold_expired')).toHaveLength(1);
    expect(told(IDS.ananya, 'payment_expired', id)).toHaveLength(1);
    expect(told(IDS.ananya, 'payment_expired', id)[0].body).toMatch(/pay again/i);
  });

  test('H2: if the hold ends between the check and the capture, it is handled the same way', async () => {
    const id = paidBooking();
    const real = payments.paymentStatus;
    let reads = 0;
    Object.defineProperty(payments, 'paymentStatus', { configurable: true, get() { reads += 1; return reads <= 1 ? {} : { ['pay_' + id]: 'failed' }; }, set(v) { Object.defineProperty(payments, 'paymentStatus', { configurable: true, writable: true, value: v }); } });
    try {
      db.signInAs(IDS.priyaUser);
      await expect(capturePayment(id)).rejects.toMatchObject({ code: 'hold_expired' });
      expect(row(id)).toMatchObject({ payment_status: 'voided' });
    } finally {
      Object.defineProperty(payments, 'paymentStatus', { configurable: true, writable: true, value: real });
    }
  });

  test('H3: a hold already taken at Razorpay (captured from its dashboard) is recorded without capturing twice', async () => {
    const id = paidBooking();
    payments.paymentStatus['pay_' + id] = 'captured';
    db.signInAs(IDS.priyaUser);
    await capturePayment(id);
    expect(payments.razorpayCalls.filter(c => c.path.endsWith('/capture'))).toHaveLength(0);
    expect(row(id)).toMatchObject({ status: 'confirmed', payment_status: 'held', payout_status: 'on_hold' });
  });

  test('H4: a live hold is captured as before', async () => {
    const id = paidBooking();
    db.signInAs(IDS.priyaUser);
    await capturePayment(id);
    expect(payments.razorpayCalls.filter(c => c.path.endsWith('/capture'))).toEqual([expect.objectContaining({ path: '/payments/pay_' + id + '/capture', body: { amount: 40000, currency: 'INR' } })]);
    expect(row(id)).toMatchObject({ status: 'confirmed', payment_status: 'held' });
  });

  test('H5: the hourly job meets an accepted booking whose hold ended: voided, parent told, not counted as an error', async () => {
    const id = paidBooking({ status: 'confirmed' });
    payments.paymentStatus['pay_' + id] = 'refunded';
    db.signInAs(IDS.admin);
    const out = await runReleaseCheck();
    expect(out).toMatchObject({ holdExpired: 1, captured: 0 });
    expect(out.errors.filter(e => /FUR-M/.test(e))).toEqual([]);
    expect(row(id)).toMatchObject({ status: 'confirmed', payment_status: 'voided' });
    expect(told(IDS.ananya, 'payment_expired', id)).toHaveLength(1);
    expect((await runReleaseCheck()).holdExpired).toBe(0);
  });

  test('H6: after the hold ended the parent can pay the same booking again', async () => {
    const id = paidBooking();
    payments.paymentStatus['pay_' + id] = 'refunded';
    db.signInAs(IDS.priyaUser);
    await capturePayment(id).catch(() => {});
    db.signInAs(IDS.ananya);
    expect(await createOrder(id)).toMatchObject({ order_id: expect.stringMatching(/^order_/), amount: 40000 });
  });
});

describe('How long Razorpay holds the money', () => {
  test('H7: every order asks Razorpay to keep the hold for 48 hours: longer than the host reply window', async () => {
    const id = paidBooking({ payment_status: 'unpaid', payment_id: null, paid_at: null });
    db.signInAs(IDS.ananya);
    await createOrder(id);
    const call = payments.razorpayCalls.find(c => c.path === '/orders');
    expect(call.body.payment).toMatchObject({ capture: 'manual', capture_options: { manual_expiry_period: 48 * 60 } });
  });

  test('H8: a declined request tells the parent nothing was charged and when the hold comes back', async () => {
    const id = paidBooking();
    db.signInAs(IDS.priyaUser);
    await releaseHold(id, 'Declined by host');
    expect(row(id)).toMatchObject({ status: 'cancelled', payment_status: 'voided' });
    const msg = told(IDS.ananya, 'payment_released', id)[0].body;
    expect(msg).toMatch(/Nothing was charged/);
    expect(msg).toMatch(/Razorpay releases it by about \d{1,2} \w{3}/);
    expect(msg).toMatch(/5 to 7 working days/);
  });

  test('H9: a hold that is already past its end is described as being released now', async () => {
    const id = paidBooking({ paid_at: new Date(Date.now() - 60 * 3600e3).toISOString() });
    db.signInAs(IDS.priyaUser);
    await releaseHold(id, 'Declined by host');
    expect(told(IDS.ananya, 'payment_released', id)[0].body).toMatch(/Razorpay is releasing it now/);
  });
});
