// Moving a booking (both sides agree), no-shows (settled on clear evidence, else an admin), and the
// pure rules the app uses to decide what to offer. The server logic is the real api/payments handler.
import crypto from 'crypto';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { payments } from '../testing/fakePayments';
import { buildSeed, IDS } from '../testing/seed';
import { canRequestReschedule, noShowEligible, needsNoShowReview, rescheduleExpiresAt, nightsOf } from '../bookingChanges';
import { RescheduleBlock, NoShowBlock } from '../ui/BookingChanges';
import { createOrder, verifyPayment, capturePayment, requestReschedule, decideReschedule, reportNoShow, decideNoShow, runReleaseCheck } from '../paymentsClient';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const HOUR = 3600e3;
const SLOW = { timeout: 8000 };

describe('The rules the app uses', () => {
  const start = new Date('2027-01-15T07:00:00+05:30');
  const before = (h) => new Date(start.getTime() - h * HOUR);
  const after = (min) => new Date(start.getTime() + min * 60000);
  const b = (extra) => ({ id: 'x', status: 'confirmed', service_type: 'walk30', booking_date: '2027-01-15', time_slot: '7:00 AM', ...extra });

  test('R1: a parent needs a day\'s notice to ask for a change; a host can ask any time before the start', () => {
    expect(canRequestReschedule(b(), 'parent', before(30))).toBe(true);
    expect(canRequestReschedule(b(), 'parent', before(23))).toBe(false);
    expect(canRequestReschedule(b(), 'host', before(2))).toBe(true);
    expect(canRequestReschedule(b(), 'host', after(5))).toBe(false);
  });

  test('R2: no change while another request, a cancellation request or a no-show report is open, or after three moves, or once finished', () => {
    expect(canRequestReschedule(b({ reschedule_requested_at: '2027-01-10T00:00:00Z' }), 'host', before(30))).toBe(false);
    expect(canRequestReschedule(b({ cancel_requested_at: '2027-01-10T00:00:00Z' }), 'host', before(30))).toBe(false);
    expect(canRequestReschedule(b({ no_show_reported_at: '2027-01-10T00:00:00Z' }), 'host', before(30))).toBe(false);
    expect(canRequestReschedule(b({ reschedule_count: 3 }), 'host', before(30))).toBe(false);
    expect(canRequestReschedule(b({ reschedule_count: 2 }), 'host', before(30))).toBe(true);
    expect(canRequestReschedule(b({ status: 'completed' }), 'host', before(30))).toBe(false);
  });

  test('R3: a no-show can be reported from 30 minutes after the start, for 48 hours, only on an unstarted confirmed booking', () => {
    expect(noShowEligible(b(), after(20))).toBe(false);
    expect(noShowEligible(b(), after(31))).toBe(true);
    expect(noShowEligible(b(), after(60 * 49))).toBe(false);
    expect(noShowEligible(b({ start_verified_at: '2027-01-15T01:40:00Z' }), after(40))).toBe(false);
    expect(noShowEligible(b({ status: 'active' }), after(40))).toBe(false);
    expect(noShowEligible(b({ no_show_reported_at: '2027-01-15T02:30:00Z' }), after(40))).toBe(false);
  });

  test('R4: an admin looks at a report, or at a booking still unstarted 45 minutes after its start', () => {
    expect(needsNoShowReview(b(), after(40))).toBe(false);
    expect(needsNoShowReview(b(), after(46))).toBe(true);
    expect(needsNoShowReview(b({ no_show_reported_at: '2027-01-15T02:30:00Z' }), after(35))).toBe(true);
    expect(needsNoShowReview(b({ start_verified_at: '2027-01-15T01:40:00Z' }), after(60))).toBe(false);
  });

  test('R5: a change request lapses a day after it was made, or when the old time arrives, whichever is first', () => {
    const asked = b({ reschedule_requested_at: before(30).toISOString() });
    expect(rescheduleExpiresAt(asked).getTime()).toBe(before(6).getTime());
    const late = b({ reschedule_requested_at: before(5).toISOString() });
    expect(rescheduleExpiresAt(late).getTime()).toBe(start.getTime());
  });

  test('R5b: a stay keeps its number of nights', () => {
    expect(nightsOf(b({ service_type: 'boarding', booking_date: '2027-01-15', end_date: '2027-01-18' }))).toBe(3);
    expect(nightsOf(b())).toBe(0);
  });
});

describe('Moving a booking and no-shows on the server', () => {
  const RealDate = Date;
  const SECRET = 'changes-secret';
  const DAY = '2027-01-15';
  const START = DAY + 'T07:00:00+05:30';
  const at = (iso) => {
    const target = new RealDate(iso).getTime();
    class MockDate extends RealDate {
      constructor(...a) { if (a.length === 0) super(target); else super(...a); }
      static now() { return target; }
    }
    global.Date = MockDate;
  };
  const plus = (h) => new RealDate(new RealDate(START).getTime() + h * HOUR).toISOString();
  const minus = (h) => plus(-h);
  const mins = (m) => new RealDate(new RealDate(START).getTime() + m * 60000).toISOString();
  const row = (id) => db.one('bookings', { id });
  const told = (user, type, bookingId) => db.rows('notifications', { user_id: user, type, ...(bookingId ? { booking_id: bookingId } : null) });
  const code = async (promise) => { try { await promise; return null; } catch (e) { return e.code; } };
  let n = 0;
  const newBooking = (extra = {}) => {
    n += 1;
    const id = 'ch' + n;
    db.insert('bookings', {
      id, booking_ref: 'FUR-C' + String(n).padStart(2, '0'), city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
      service_type: 'walk30', booking_date: DAY, time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
      status: 'pending', payment_status: 'unpaid', cancellation_policy: 'moderate', ...extra,
    });
    return id;
  };
  const sign = (orderId, paymentId) => crypto.createHmac('sha256', SECRET).update(orderId + '|' + paymentId).digest('hex');
  // Paid by the parent and accepted by the host, 200 hours before the start.
  async function paidAndAccepted(extra) {
    const id = newBooking(extra);
    at(minus(200));
    db.signInAs(IDS.ananya);
    const order = await createOrder(id);
    await verifyPayment(id, { razorpay_order_id: order.order_id, razorpay_payment_id: 'pay_' + id, razorpay_signature: sign(order.order_id, 'pay_' + id) });
    db.signInAs(IDS.priyaUser);
    await capturePayment(id);
    return id;
  }
  const confirmedUnpaid = (extra) => newBooking({ status: 'confirmed', ...extra });
  const arrive = (id, when) => db.insert('notifications', { user_id: IDS.ananya, type: 'sitter_arrived', title: 'arrived', body: '', booking_id: id, created_at: when });

  beforeAll(() => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_changes';
    process.env.RAZORPAY_KEY_SECRET = SECRET;
    process.env.CRON_SECRET = 'changes-cron';
  });
  beforeEach(() => {
    db.reset(buildSeed());
    db.table('bookings').splice(0);
    db.table('payment_events').splice(0);
    db.one('users', { id: IDS.ananya }).email = 'fursday.test.ananya@example.com';
    payments.reset();
  });
  afterEach(() => { global.Date = RealDate; });
  afterAll(() => { delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; delete process.env.CRON_SECRET; });

  test('R6: a parent asks to move a paid booking: nothing changes yet, the host is asked, the money is untouched', async () => {
    const id = await paidAndAccepted();
    at(minus(72));
    db.signInAs(IDS.ananya);
    await requestReschedule(id, '2027-01-17', '8:00 AM', 'Family function');
    expect(row(id)).toMatchObject({ booking_date: DAY, time_slot: '07:00 AM', payment_status: 'held', reschedule_requested_by: 'parent', reschedule_new_date: '2027-01-17', reschedule_new_time: '8:00 AM' });
    expect(told(IDS.priyaUser, 'reschedule_requested', id)).toHaveLength(1);
    expect(told(IDS.priyaUser, 'reschedule_requested', id)[0].body).toContain('2027-01-17');
  });

  test('R7: the host agrees: the booking moves, the payout date moves with it, both are told, the move is in the ledger', async () => {
    const id = await paidAndAccepted();
    const oldRelease = row(id).payout_release_at;
    at(minus(72));
    db.signInAs(IDS.ananya);
    await requestReschedule(id, '2027-01-17', '8:00 AM');
    db.signInAs(IDS.priyaUser);
    await decideReschedule(id, true);
    expect(row(id)).toMatchObject({ booking_date: '2027-01-17', time_slot: '8:00 AM', reschedule_count: 1, reschedule_requested_at: null, reschedule_new_date: null });
    expect(row(id).rescheduled_at).toBeTruthy();
    expect(new RealDate(row(id).payout_release_at).getTime()).toBeGreaterThan(new RealDate(oldRelease).getTime());
    expect(told(IDS.ananya, 'reschedule_accepted', id)).toHaveLength(1);
    expect(told(IDS.priyaUser, 'reschedule_accepted', id)).toHaveLength(1);
    expect(db.rows('payment_events', { booking_id: id, kind: 'rescheduled' })).toHaveLength(1);
  });

  test('R8: after a move the reminders start again for the new time, once each', async () => {
    const id = await paidAndAccepted();
    at(minus(30));
    db.signInAs(IDS.admin);
    expect(await runReleaseCheck()).toMatchObject({ reminded: 1 });
    expect(await runReleaseCheck()).toMatchObject({ reminded: 0 });
    at(minus(29));
    db.signInAs(IDS.ananya);
    await requestReschedule(id, '2027-01-17', '7:00 AM');
    db.signInAs(IDS.priyaUser);
    await decideReschedule(id, true);
    at(plus(48 - 30));
    db.signInAs(IDS.admin);
    expect(await runReleaseCheck()).toMatchObject({ reminded: 1 });
    expect(await runReleaseCheck()).toMatchObject({ reminded: 0 });
    expect(told(IDS.ananya, 'booking_reminder', id)).toHaveLength(2);
  });

  test('R9: the host says no: nothing changes and the parent is told', async () => {
    const id = await paidAndAccepted();
    at(minus(72));
    db.signInAs(IDS.ananya);
    await requestReschedule(id, '2027-01-17', '8:00 AM');
    db.signInAs(IDS.priyaUser);
    await decideReschedule(id, false);
    expect(row(id)).toMatchObject({ booking_date: DAY, time_slot: '07:00 AM', reschedule_requested_at: null });
    expect(row(id).reschedule_count || 0).toBe(0);
    expect(told(IDS.ananya, 'reschedule_declined', id)).toHaveLength(1);
  });

  test('R10: only the other side answers; the asker can withdraw; a stranger can do neither', async () => {
    const id = await paidAndAccepted();
    at(minus(72));
    db.signInAs(IDS.ananya);
    await requestReschedule(id, '2027-01-17', '8:00 AM');
    expect(await code(decideReschedule(id, true))).toBe('forbidden');
    db.signInAs(IDS.rohit);
    expect(await code(decideReschedule(id, true))).toBe('forbidden');
    expect(await code(requestReschedule(id, '2027-01-18', '8:00 AM'))).toBe('forbidden');
    db.signInAs(IDS.ananya);
    await decideReschedule(id, 'withdraw');
    expect(row(id).reschedule_requested_at).toBeNull();
    expect(told(IDS.priyaUser, 'reschedule_declined', id)).toHaveLength(1);
  });

  test('R11: a parent inside 24 hours is refused; the host may still ask', async () => {
    const id = await paidAndAccepted();
    at(minus(10));
    db.signInAs(IDS.ananya);
    expect(await code(requestReschedule(id, '2027-01-17', '8:00 AM'))).toBe('too_late');
    db.signInAs(IDS.priyaUser);
    await requestReschedule(id, '2027-01-17', '8:00 AM', 'Running late that day');
    expect(row(id).reschedule_requested_by).toBe('host');
    expect(told(IDS.ananya, 'reschedule_requested', id)).toHaveLength(1);
  });

  test('R12: a paused host, a day the host blocked, or a full stay refuses the new date', async () => {
    const id = await paidAndAccepted();
    at(minus(72));
    db.signInAs(IDS.ananya);
    db.insert('sitter_availability', { sitter_id: IDS.priya, date: '2027-01-17', is_available: false });
    expect(await code(requestReschedule(id, '2027-01-17', '8:00 AM'))).toBe('host_busy');
    db.one('sitter_profiles', { id: IDS.priya }).is_paused = true;
    expect(await code(requestReschedule(id, '2027-01-18', '8:00 AM'))).toBe('host_paused');
    db.one('sitter_profiles', { id: IDS.priya }).is_paused = false;
    const stay = confirmedUnpaid({ service_type: 'boarding', booking_date: '2027-01-20', end_date: '2027-01-23', pet_ids: [IDS.bruno] });
    db.one('sitter_profiles', { id: IDS.priya }).home_details = { max_dogs: 1 };
    newBooking({ status: 'confirmed', pet_parent_id: IDS.rohit, service_type: 'boarding', booking_date: '2027-01-26', end_date: '2027-01-28', pet_ids: [IDS.coco] });
    expect(await code(requestReschedule(stay, '2027-01-25', '8:00 AM'))).toBe('host_full');
    await requestReschedule(stay, '2027-01-30', '8:00 AM');
    expect(row(stay).reschedule_new_end_date).toBe('2027-02-02');
  });

  test('R13: an unanswered request lapses after a day and the booking stays as it was; answering a lapsed request is refused', async () => {
    const id = await paidAndAccepted();
    at(minus(100));
    db.signInAs(IDS.ananya);
    await requestReschedule(id, '2027-01-17', '8:00 AM');
    at(minus(90));
    db.signInAs(IDS.admin);
    expect(await runReleaseCheck()).toMatchObject({ rescheduleExpired: 0 });
    at(minus(70));
    expect(await runReleaseCheck()).toMatchObject({ rescheduleExpired: 1 });
    expect(row(id)).toMatchObject({ booking_date: DAY, reschedule_requested_at: null });
    expect(told(IDS.ananya, 'reschedule_expired', id)).toHaveLength(1);
    at(minus(100));
    db.signInAs(IDS.ananya);
    await requestReschedule(id, '2027-01-17', '8:00 AM');
    at(minus(60));
    db.signInAs(IDS.priyaUser);
    expect(await code(decideReschedule(id, true))).toBe('expired');
    expect(row(id).booking_date).toBe(DAY);
  });

  test('R14: a booking can be moved three times, not four', async () => {
    const id = await paidAndAccepted();
    at(minus(100));
    for (const date of ['2027-01-16', '2027-01-17', '2027-01-18']) {
      db.signInAs(IDS.ananya);
      await requestReschedule(id, date, '7:00 AM');
      db.signInAs(IDS.priyaUser);
      await decideReschedule(id, true);
    }
    expect(row(id).reschedule_count).toBe(3);
    db.signInAs(IDS.ananya);
    expect(await code(requestReschedule(id, '2027-01-19', '7:00 AM'))).toBe('too_many');
  });

  test('R15: moving a stay keeps its nights', async () => {
    const stay = confirmedUnpaid({ service_type: 'boarding', booking_date: '2027-01-20', end_date: '2027-01-23', pet_ids: [IDS.bruno] });
    at('2027-01-10T10:00:00+05:30');
    db.signInAs(IDS.ananya);
    await requestReschedule(stay, '2027-01-27', '10:00 AM');
    db.signInAs(IDS.priyaUser);
    await decideReschedule(stay, true);
    expect(row(stay)).toMatchObject({ booking_date: '2027-01-27', end_date: '2027-01-30', time_slot: '10:00 AM' });
  });

  test('N1: an unstarted booking gets a nudge to the host at 15 minutes, a note to the parent at 30, and an admin alert at 45, once each', async () => {
    const id = await paidAndAccepted();
    db.signInAs(IDS.admin);
    at(mins(10));
    expect(await runReleaseCheck()).toMatchObject({ lateNudged: 0, noShowAlerted: 0 });
    at(mins(20));
    expect(await runReleaseCheck()).toMatchObject({ lateNudged: 1, noShowAlerted: 0 });
    expect(told(IDS.ananya, 'host_late', id)).toHaveLength(0);
    at(mins(35));
    await runReleaseCheck();
    expect(told(IDS.ananya, 'host_late', id)).toHaveLength(1);
    at(mins(50));
    expect(await runReleaseCheck()).toMatchObject({ lateNudged: 0, noShowAlerted: 1 });
    expect(await runReleaseCheck()).toMatchObject({ noShowAlerted: 0 });
    expect(told(IDS.priyaUser, 'start_late', id)).toHaveLength(1);
    expect(told(IDS.admin, 'admin_no_show', id)).toHaveLength(1);
  });

  test('N2: a started booking is never flagged', async () => {
    const id = await paidAndAccepted();
    Object.assign(row(id), { status: 'active', start_verified_at: mins(2) });
    db.signInAs(IDS.admin);
    at(mins(60));
    expect(await runReleaseCheck()).toMatchObject({ lateNudged: 0, noShowAlerted: 0 });
  });

  test('N3: the parent reports a host who never marked arrived: cancelled and refunded in full at once, the host is told', async () => {
    const id = await paidAndAccepted();
    at(mins(40));
    db.signInAs(IDS.ananya);
    const r = await reportNoShow(id);
    expect(r).toMatchObject({ outcome: 'host_refunded' });
    expect(row(id)).toMatchObject({ status: 'cancelled', payment_status: 'refunded', refunded_amount_paise: 40000, no_show_by: 'host', no_show_outcome: 'host_refunded' });
    expect(row(id).cancellation_reason).toMatch(/^Host: no-show/);
    expect(told(IDS.ananya, 'booking_cancelled', id)).toHaveLength(1);
    expect(told(IDS.priyaUser, 'no_show_closed', id)).toHaveLength(1);
    expect(told(IDS.admin, 'admin_no_show_closed', id)).toHaveLength(1);
  });

  test('N4: the parent reports a host who did mark arrived: the admin decides; a refund-in-full ruling settles it', async () => {
    const id = await paidAndAccepted();
    arrive(id, mins(5));
    at(mins(40));
    db.signInAs(IDS.ananya);
    expect(await reportNoShow(id)).toMatchObject({ outcome: 'review' });
    expect(row(id)).toMatchObject({ status: 'confirmed', no_show_outcome: 'review', no_show_by: 'host' });
    expect(told(IDS.admin, 'admin_no_show', id)).toHaveLength(1);
    expect(told(IDS.priyaUser, 'no_show_reported', id)).toHaveLength(1);
    expect(await code(decideNoShow(id, 'host'))).toBe('forbidden');
    db.signInAs(IDS.admin);
    await decideNoShow(id, 'host', 'Host admitted oversleeping');
    expect(row(id)).toMatchObject({ status: 'cancelled', payment_status: 'refunded', no_show_outcome: 'host_confirmed' });
  });

  test('N5: the admin can dismiss a report: the booking stays on and can be reported again later', async () => {
    const id = await paidAndAccepted();
    arrive(id, mins(5));
    at(mins(40));
    db.signInAs(IDS.ananya);
    await reportNoShow(id);
    db.signInAs(IDS.admin);
    await decideNoShow(id, 'dismiss');
    expect(row(id)).toMatchObject({ status: 'confirmed', no_show_reported_at: null, no_show_outcome: 'dismissed' });
    expect(told(IDS.ananya, 'no_show_reported', id)).toHaveLength(2);
  });

  test('N6: the host reports a parent who did not show: a travelling host must have marked arrived 15 minutes earlier', async () => {
    const id = await paidAndAccepted();
    at(mins(40));
    db.signInAs(IDS.priyaUser);
    expect(await code(reportNoShow(id))).toBe('mark_arrived_first');
    arrive(id, mins(32));
    expect(await code(reportNoShow(id))).toBe('mark_arrived_first');
    db.table('notifications').splice(0);
    arrive(id, mins(15));
    const r = await reportNoShow(id);
    expect(r).toMatchObject({ outcome: 'parent_closed', refund_amount_paise: 0 });
    expect(row(id)).toMatchObject({ status: 'cancelled', refund_percentage: 0, no_show_by: 'parent', payout_status: 'on_hold', sitter_payout_paise: 40000 });
    expect(told(IDS.ananya, 'no_show_closed', id)).toHaveLength(1);
    expect(told(IDS.priyaUser, 'no_show_closed', id)).toHaveLength(1);
  });

  test('N7: a host who looks after the pet at home (daycare) needs no arrival mark to report a parent', async () => {
    const id = confirmedUnpaid({ service_type: 'daycare' });
    at(mins(40));
    db.signInAs(IDS.priyaUser);
    expect(await reportNoShow(id)).toMatchObject({ outcome: 'parent_closed' });
  });

  test('N8: too early, too late, already started, or not your booking are all refused', async () => {
    const id = confirmedUnpaid();
    db.signInAs(IDS.ananya);
    at(mins(10));
    expect(await code(reportNoShow(id))).toBe('too_early');
    at(mins(60 * 49));
    expect(await code(reportNoShow(id))).toBe('too_old');
    at(mins(40));
    row(id).start_verified_at = mins(2);
    expect(await code(reportNoShow(id))).toBe('bad_state');
    row(id).start_verified_at = null;
    db.signInAs(IDS.rohit);
    expect(await code(reportNoShow(id))).toBe('forbidden');
  });

  test('N9: an unpaid (pay-the-host) booking is closed with nothing to refund', async () => {
    const id = confirmedUnpaid();
    at(mins(40));
    db.signInAs(IDS.ananya);
    expect(await reportNoShow(id)).toMatchObject({ outcome: 'host_refunded', refund_amount_paise: 0 });
    expect(row(id)).toMatchObject({ status: 'cancelled', no_show_by: 'host' });
    expect(db.rows('payment_events', { booking_id: id, kind: 'refunded' })).toHaveLength(0);
  });

  test('N10: a second host no-show tells the admins to look at the host\'s account', async () => {
    const first = await paidAndAccepted();
    const second = await paidAndAccepted({ booking_date: '2027-01-16' });
    db.signInAs(IDS.ananya);
    at(mins(40));
    await reportNoShow(first);
    expect(told(IDS.admin, 'admin_host_strikes')).toHaveLength(0);
    at(mins(24 * 60 + 40));
    await reportNoShow(second);
    expect(told(IDS.admin, 'admin_host_strikes')).toHaveLength(1);
  });

  test('N11: the admin closes an unflagged, unstarted booking as a parent no-show: no refund, the host keeps the fee', async () => {
    const id = await paidAndAccepted();
    at(mins(60));
    db.signInAs(IDS.admin);
    await decideNoShow(id, 'parent', 'Parent unreachable');
    expect(row(id)).toMatchObject({ status: 'cancelled', refund_percentage: 0, no_show_outcome: 'parent_confirmed', payout_status: 'on_hold' });
  });
});

describe('The change and no-show blocks on a booking card', () => {
  const dayOf = (ms) => new Date(ms + 5.5 * HOUR).toISOString().slice(0, 10);
  const slotOf = (ms) => {
    const t = new Date(ms + 5.5 * HOUR);
    const h = t.getUTCHours();
    return ((h % 12) || 12) + ':' + String(t.getUTCMinutes()).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM');
  };
  const put = (extra) => {
    db.insert('bookings', {
      id: 'ui1', booking_ref: 'FUR-UI01', city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
      service_type: 'walk30', gross_amount_paise: 40000, sitter_payout_paise: 40000, status: 'confirmed', payment_status: 'unpaid', cancellation_policy: 'moderate', ...extra,
    });
    return db.one('bookings', { id: 'ui1' });
  };
  beforeEach(() => { db.reset(buildSeed()); db.table('bookings').splice(0); payments.reset(); });

  test('U1: a parent asks for a new time from the card; the request is saved and the card says it is waiting', async () => {
    const soon = Date.now() + 10 * 24 * HOUR;
    const b = put({ booking_date: dayOf(soon), time_slot: '7:00 AM' });
    db.signInAs(IDS.ananya);
    const changed = jest.fn();
    render(<RescheduleBlock booking={b} role="parent" otherName="Priya" onChanged={changed} />);
    fireEvent.click(screen.getByRole('button', { name: /Change date or time/ }));
    fireEvent.change(screen.getByLabelText('New date'), { target: { value: dayOf(Date.now() + 14 * 24 * HOUR) } });
    fireEvent.change(screen.getByLabelText('New time'), { target: { value: '5:00 PM' } });
    fireEvent.click(screen.getByRole('button', { name: /Send request/ }));
    expect(await screen.findByText(/Request sent/, {}, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(db.one('bookings', { id: 'ui1' })).toMatchObject({ reschedule_requested_by: 'parent', reschedule_new_time: '5:00 PM' });
  });

  test('U2: the host sees the request with Accept and Decline, and accepting moves the booking', async () => {
    const soon = Date.now() + 10 * 24 * HOUR;
    const target = dayOf(Date.now() + 14 * 24 * HOUR);
    const b = put({ booking_date: dayOf(soon), time_slot: '7:00 AM', reschedule_requested_at: new Date().toISOString(), reschedule_requested_by: 'parent', reschedule_new_date: target, reschedule_new_time: '5:00 PM' });
    db.signInAs(IDS.priyaUser);
    render(<RescheduleBlock booking={b} role="host" otherName="Ananya" onChanged={jest.fn()} />);
    expect(screen.getByText(new RegExp('Ananya asked to move this to ' + target + ' at 5:00 PM'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Keep current time/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Accept new time/ }));
    expect(await screen.findByText(/New time confirmed/, {}, SLOW)).toBeInTheDocument();
    expect(db.one('bookings', { id: 'ui1' })).toMatchObject({ booking_date: target, time_slot: '5:00 PM' });
  });

  test('U3: the person who asked sees that it is waiting and can withdraw it', () => {
    const b = put({ booking_date: dayOf(Date.now() + 10 * 24 * HOUR), time_slot: '7:00 AM', reschedule_requested_at: new Date().toISOString(), reschedule_requested_by: 'parent', reschedule_new_date: '2099-01-01', reschedule_new_time: '5:00 PM' });
    render(<RescheduleBlock booking={b} role="parent" otherName="Priya" onChanged={jest.fn()} />);
    expect(screen.getByText(/Waiting for Priya to answer/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Withdraw request/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Change date or time/ })).toBeNull();
  });

  test('U4: 40 minutes after the start the parent can report a host who has not arrived, and is refunded straight away', async () => {
    const ago = Date.now() - 40 * 60000;
    const b = put({ booking_date: dayOf(ago), time_slot: slotOf(ago) });
    db.signInAs(IDS.ananya);
    render(<NoShowBlock booking={b} role="parent" otherName="Priya" onChanged={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Host has not arrived/ }));
    expect(screen.getByText(/refunded in full straight away/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Yes, report it/ }));
    expect(await screen.findByText(/anything you paid goes back in full/, {}, SLOW)).toBeInTheDocument();
    expect(db.one('bookings', { id: 'ui1' })).toMatchObject({ status: 'cancelled', no_show_by: 'host' });
  });

  test('U5: nothing is offered before the 30 minute grace period, and a reported no-show shows that Fursday is checking', () => {
    const early = Date.now() - 10 * 60000;
    const { container, rerender } = render(<NoShowBlock booking={put({ booking_date: dayOf(early), time_slot: slotOf(early) })} role="parent" otherName="Priya" />);
    expect(container).toBeEmptyDOMElement();
    const ago = Date.now() - 40 * 60000;
    rerender(<NoShowBlock booking={{ ...db.one('bookings', { id: 'ui1' }), booking_date: dayOf(ago), time_slot: slotOf(ago), no_show_reported_at: new Date().toISOString() }} role="host" otherName="Ananya" />);
    expect(screen.getByText(/Fursday is looking into a no-show report/)).toBeInTheDocument();
  });

  test('U6: a host who has not marked arrived is told to, not refused silently', async () => {
    const ago = Date.now() - 40 * 60000;
    const b = put({ booking_date: dayOf(ago), time_slot: slotOf(ago) });
    db.signInAs(IDS.priyaUser);
    render(<NoShowBlock booking={b} role="host" otherName="Ananya" onChanged={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Parent did not show/ }));
    fireEvent.click(screen.getByRole('button', { name: /Yes, report it/ }));
    expect(await screen.findByText(/Mark Arrived first/, {}, SLOW)).toBeInTheDocument();
    expect(db.one('bookings', { id: 'ui1' }).status).toBe('confirmed');
  });
});
