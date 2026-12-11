// A payment Razorpay holds but the app never recorded (a wrong key pair, a missed webhook, a UPI app that
// finished late): the admin can see it and fix it, and the hourly job heals it by itself.
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { payments } from '../testing/fakePayments';
import { buildSeed, IDS } from '../testing/seed';
import AdminSettings from '../AdminSettings';
import { createOrder, checkPayment, gatewayCheck, runReleaseCheck } from '../paymentsClient';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const SLOW = { timeout: 8000 };
const row = (id) => db.one('bookings', { id });
const told = (user, type, bookingId) => db.rows('notifications', { user_id: user, type, ...(bookingId ? { booking_id: bookingId } : null) });
let n = 0;
function newBooking(extra = {}) {
  n += 1;
  const id = 'pr' + n;
  db.insert('bookings', {
    id, booking_ref: 'FUR-P' + String(n).padStart(2, '0'), city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
    service_type: 'walk30', booking_date: '2027-03-05', time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
    status: 'pending', payment_status: 'unpaid', cancellation_policy: 'moderate', ...extra,
  });
  return id;
}
// The parent opened checkout and paid in a UPI app, but nothing reached our server.
async function paidAtRazorpayOnly(extra) {
  const id = newBooking(extra);
  db.signInAs(IDS.ananya);
  const order = await createOrder(id);
  payments.orderPayments[order.order_id] = [{ id: 'pay_upi_' + id, status: 'authorized', amount: 40000 }];
  return id;
}

beforeAll(() => { process.env.RAZORPAY_KEY_ID = 'rzp_live_recovery'; process.env.RAZORPAY_KEY_SECRET = 'recovery-secret'; process.env.RAZORPAY_WEBHOOK_SECRET = 'hook-secret'; });
afterAll(() => { delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; delete process.env.RAZORPAY_WEBHOOK_SECRET; });
beforeEach(() => {
  db.reset(buildSeed());
  db.table('bookings').splice(0);
  db.table('payment_events').splice(0);
  db.one('users', { id: IDS.ananya }).email = 'fursday.test.ananya@example.com';
  payments.reset();
});

describe('The payment connection check', () => {
  test('G1: an admin sees the keys are accepted, the mode, and which payments are waiting; no key is returned', async () => {
    const id = await paidAtRazorpayOnly();
    db.signInAs(IDS.admin);
    const r = await gatewayCheck();
    expect(r).toMatchObject({ keys_set: true, mode: 'live', keys_accepted: true, error: null, webhook_secret_set: true });
    expect(r.waiting).toEqual([expect.objectContaining({ id, ref: expect.stringMatching(/^FUR-P/), amount_paise: 40000 })]);
    expect(JSON.stringify(r)).not.toMatch(/recovery-secret|rzp_live_recovery|hook-secret/);
  });

  test('G2: rejected keys are reported with the reason, and every admin is alerted once', async () => {
    payments.authFails = true;
    db.signInAs(IDS.admin);
    const r = await gatewayCheck();
    expect(r).toMatchObject({ keys_accepted: false, error: expect.stringMatching(/Authentication failed/) });
    await gatewayCheck();
    expect(told(IDS.admin, 'gateway_auth_failed')).toHaveLength(1);
  });

  test('G3: only an admin can run it', async () => {
    db.signInAs(IDS.ananya);
    await expect(gatewayCheck()).rejects.toThrow(/Admins only/);
  });

  test('G4: with no keys it says so and still lists waiting payments', async () => {
    const id = await paidAtRazorpayOnly();
    delete process.env.RAZORPAY_KEY_ID;
    db.signInAs(IDS.admin);
    const r = await gatewayCheck();
    process.env.RAZORPAY_KEY_ID = 'rzp_live_recovery';
    expect(r).toMatchObject({ keys_set: false, mode: null, keys_accepted: null });
    expect(r.waiting.map(w => w.id)).toEqual([id]);
  });
});

describe('Recovering a payment Razorpay holds', () => {
  test('G5: an admin can check any booking: the payment is recorded and the host and parent are told', async () => {
    const id = await paidAtRazorpayOnly();
    db.signInAs(IDS.admin);
    expect(await checkPayment(id)).toMatchObject({ recorded: true, payment_status: 'authorized' });
    expect(row(id)).toMatchObject({ payment_status: 'authorized', payment_id: 'pay_upi_' + id });
    expect(told(IDS.priyaUser, 'booking_request', id)).toHaveLength(1);
    expect(told(IDS.ananya, 'booking_paid', id)).toHaveLength(1);
    expect(db.rows('payment_events', { booking_id: id, kind: 'authorized' })).toHaveLength(1);
  });

  test('G11: a payment made on an earlier visit to the payment page is found, even after a newer order replaced it', async () => {
    const id = newBooking();
    db.signInAs(IDS.ananya);
    const first = await createOrder(id);
    payments.orders[0].status = 'expired';
    const second = await createOrder(id);
    payments.orderPayments[first.order_id] = [{ id: 'pay_first_visit', status: 'authorized', amount: 40000 }];
    expect(second.order_id).not.toBe(first.order_id);
    expect(row(id).razorpay_order_id).toBe(second.order_id);
    expect(await checkPayment(id)).toMatchObject({ recorded: true, payment_status: 'authorized' });
    expect(row(id)).toMatchObject({ payment_status: 'authorized', payment_id: 'pay_first_visit', razorpay_order_id: first.order_id });
    expect(told(IDS.priyaUser, 'booking_request', id)).toHaveLength(1);
  });

  test('G13: opening the payment page again reuses the open order instead of making a new one', async () => {
    const id = newBooking();
    db.signInAs(IDS.ananya);
    const first = await createOrder(id);
    const again = await createOrder(id);
    expect(again.order_id).toBe(first.order_id);
    expect(payments.orders).toHaveLength(1);
  });

  test('G14: opening the payment page after a late UPI payment records it and says it is already paid', async () => {
    const id = newBooking();
    db.signInAs(IDS.ananya);
    const first = await createOrder(id);
    payments.orderPayments[first.order_id] = [{ id: 'pay_late_upi', status: 'authorized', amount: 40000 }];
    await expect(createOrder(id)).rejects.toMatchObject({ code: 'already_paid' });
    expect(row(id)).toMatchObject({ payment_status: 'authorized', payment_id: 'pay_late_upi' });
    expect(told(IDS.priyaUser, 'booking_request', id)).toHaveLength(1);
  });

  test('G12: a payment on another booking\'s order is never taken for this one', async () => {
    const mine = newBooking();
    const other = newBooking();
    db.signInAs(IDS.ananya);
    await createOrder(mine);
    const theirs = await createOrder(other);
    payments.orderPayments[theirs.order_id] = [{ id: 'pay_other', status: 'authorized', amount: 40000 }];
    expect(await checkPayment(mine)).toMatchObject({ recorded: false });
    expect(row(mine).payment_status).toBe('unpaid');
  });

  test('G6: another parent still cannot check someone else\'s booking', async () => {
    const id = await paidAtRazorpayOnly();
    db.signInAs(IDS.rohit);
    await expect(checkPayment(id)).rejects.toThrow(/not your booking/);
  });

  test('G7: the hourly job records a payment that is minutes old, without waiting a day, and tells the host', async () => {
    const id = await paidAtRazorpayOnly();
    db.signInAs(IDS.admin);
    const out = await runReleaseCheck();
    expect(out).toMatchObject({ recovered: 1, expired: 0 });
    expect(row(id)).toMatchObject({ status: 'pending', payment_status: 'authorized' });
    expect(told(IDS.priyaUser, 'booking_request', id)).toHaveLength(1);
    expect((await runReleaseCheck()).recovered).toBe(0);
    expect(told(IDS.priyaUser, 'booking_request', id)).toHaveLength(1);
  });

  test('G8: a checkout with no payment yet is left alone until it is a day old', async () => {
    const id = newBooking();
    db.signInAs(IDS.ananya);
    await createOrder(id);
    db.signInAs(IDS.admin);
    expect(await runReleaseCheck()).toMatchObject({ recovered: 0, expired: 0 });
    expect(row(id).status).toBe('pending');
  });

  test('G9: while Razorpay rejects the keys nothing is cancelled or lost, and the run reports the failure', async () => {
    const id = await paidAtRazorpayOnly({ created_at: new Date(Date.now() - 50 * 3600e3).toISOString() });
    payments.authFails = true;
    db.signInAs(IDS.admin);
    const out = await runReleaseCheck();
    expect(out.expired).toBe(0);
    expect(out.errors.join(' ')).toMatch(/payment check\(s\) failed: Razorpay: Authentication failed/);
    expect(row(id).status).toBe('pending');
    payments.authFails = false;
    expect(await runReleaseCheck()).toMatchObject({ recovered: 1 });
    expect(row(id).payment_status).toBe('authorized');
  });
});

describe('The Payment connection card', () => {
  test('G10: a rejected key pair shows what to fix; a good one lists the waiting payment and records it on one click', async () => {
    const id = await paidAtRazorpayOnly();
    payments.authFails = true;
    db.signInAs(IDS.admin);
    render(<AdminSettings />);
    fireEvent.click(await screen.findByRole('button', { name: /Check payment connection/ }));
    expect(await screen.findByText(/Razorpay rejected our keys \(live mode\): Razorpay: Authentication failed/, {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Check these with Razorpay now/ })).toBeNull();

    payments.authFails = false;
    fireEvent.click(screen.getByRole('button', { name: /Check payment connection/ }));
    expect(await screen.findByText(/Razorpay accepts our keys \(live mode\)/, {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText(/FUR-P\d+ \(Rs\.400\)/)).toBeInTheDocument();
    expect(screen.getByText(/no signed message from Razorpay has been seen yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Check these with Razorpay now/ }));
    expect(await screen.findByText(/1 payment found and recorded; the host has been told/, {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText(/No bookings are waiting for a payment to be recorded/)).toBeInTheDocument();
    expect(row(id).payment_status).toBe('authorized');
  });
});
