// What a parent expects after paying, beyond the money itself: put the booking in a calendar, get a
// receipt as soon as it is paid, see where a refund is, see the host on the way, be asked for a rating,
// reach help from the booking, and know how long a dispute can be raised. Plus the two sweep jobs
// behind it: nudging admins about an unanswered cancellation request and asking for a rating.
import crypto from 'crypto';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { payments } from '../testing/fakePayments';
import { buildSeed, IDS } from '../testing/seed';
import BookingsDashboard from '../BookingsDashboard';
import { istTime, calendarEvent, googleCalendarUrl, icsText, addWorkingDays } from '../bookingTime';
import { createOrder, verifyPayment, capturePayment, requestCancel, decideCancel, runReleaseCheck } from '../paymentsClient';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const SLOW = { timeout: 8000 };

describe('Calendar entries', () => {
  const booking = { id: 'b1', booking_ref: 'FUR-1', service_type: 'walk30', booking_date: '2027-01-15', time_slot: '7:00 AM', start_otp: '4821', address_society: 'Sunrise Heights', address_area: 'Sector 50' };

  test('X1: booking times are read as Indian time, in either spelling', () => {
    expect(istTime('2027-01-15', '7:00 AM').toISOString()).toBe('2027-01-15T01:30:00.000Z');
    expect(istTime('2027-01-15', '07:00').toISOString()).toBe('2027-01-15T01:30:00.000Z');
    expect(istTime('2027-01-15', '5:30 PM').toISOString()).toBe('2027-01-15T12:00:00.000Z');
    expect(istTime('2027-01-15', '12:00 AM').toISOString()).toBe('2027-01-14T18:30:00.000Z');
    expect(istTime(null, '7:00 AM')).toBeNull();
  });

  test('X2: the Google link carries the title, the 30 minute slot and the place, and never the start code', () => {
    const ev = calendarEvent(booking, { title: 'Walk with Priya', details: 'Fursday booking FUR-1' });
    const url = googleCalendarUrl(ev);
    expect(url).toContain('https://calendar.google.com/calendar/render?action=TEMPLATE');
    expect(decodeURIComponent(url)).toContain('dates=20270115T013000Z/20270115T020000Z');
    expect(decodeURIComponent(url)).toContain('Sunrise Heights, Sector 50');
    expect(url).not.toContain('4821');
  });

  test('X3: the .ics file is a real calendar entry with a one hour reminder and escaped text', () => {
    const ev = calendarEvent(booking, { title: 'Walk, with Priya', details: 'Line one\nLine two' });
    const ics = icsText(ev, { reminder: 'Fursday booking in 1 hour' });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART:20270115T013000Z');
    expect(ics).toContain('SUMMARY:Walk\\, with Priya');
    expect(ics).toContain('DESCRIPTION:Line one\\nLine two');
    expect(ics).toContain('TRIGGER:-PT1H');
    expect(ics).not.toContain('4821');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  test('X4: a stay runs until its end date and a booking without a date gives no entry', () => {
    const stay = calendarEvent({ ...booking, service_type: 'boarding', end_date: '2027-01-18' }, { title: 't', details: 'd' });
    expect(stay.end.toISOString()).toBe('2027-01-18T01:30:00.000Z');
    expect(calendarEvent({ service_type: 'walk30' }, { title: 't', details: 'd' })).toBeNull();
  });

  test('X5: seven working days skip weekends', () => {
    const friday = new Date('2027-01-15T12:00:00Z');
    const d = addWorkingDays(friday, 7);
    expect([d.getMonth(), d.getDate(), d.getDay()]).toEqual([0, 26, 2]);
  });
});

describe('The parent\'s booking cards', () => {
  const realOpen = window.open;
  beforeEach(() => {
    db.reset(buildSeed());
    window.open = jest.fn();
  });
  afterEach(() => { window.open = realOpen; });

  const open = async (tab) => {
    db.signInAs(IDS.ananya);
    render(<BookingsDashboard onBack={() => {}} city="Gurgaon" onNav={() => {}} onPayNow={jest.fn()} />);
    if (tab) fireEvent.click(await screen.findByRole('button', { name: new RegExp('^' + tab) }, SLOW));
  };
  const cardOf = (text) => screen.getByText(text).closest('div[style*="border-radius: 20px"]');

  test('X6: a paid, accepted booking can be added to a calendar, with a link and no start code', async () => {
    db.one('bookings', { id: 'bk-far' }).start_otp = '4821';
    await open();
    const [add] = await screen.findAllByRole('button', { name: /Add to calendar/ }, SLOW);
    fireEvent.click(add);
    const link = await screen.findByRole('link', { name: /Google Calendar/ });
    expect(link.getAttribute('href')).toContain('https://calendar.google.com/calendar/render');
    expect(link.getAttribute('href')).not.toContain('4821');
    expect(screen.getByRole('button', { name: /Download \.ics/ })).toBeInTheDocument();
  });

  test('X7: a paid booking shows a receipt at once; it says Fursday is holding the money and gives the payment reference', async () => {
    Object.assign(db.one('bookings', { id: 'bk-far' }), { payment_status: 'held', payment_id: 'pay_abc123', paid_at: '2027-01-10T10:00:00Z' });
    await open();
    const [receipt] = await screen.findAllByRole('button', { name: /Receipt/ }, SLOW);
    fireEvent.click(receipt);
    expect(await screen.findByText(/Fursday is holding this payment/)).toBeInTheDocument();
    expect(screen.getByText('pay_abc123')).toBeInTheDocument();
    expect(screen.queryByText(/confirms your pet care service has been completed/)).toBeNull();
  });

  test('X8: an unpaid booking has no receipt button', async () => {
    db.signInAs(IDS.meera);
    render(<BookingsDashboard onBack={() => {}} city="Gurgaon" onNav={() => {}} onPayNow={jest.fn()} />);
    await screen.findByRole('button', { name: /Cancel booking/ }, SLOW);
    expect(screen.queryByRole('button', { name: /Receipt/ })).toBeNull();
  });

  test('X9: a cancelled booking shows where its refund is, step by step', async () => {
    db.insert('bookings', {
      id: 'bk-refund', booking_ref: 'FUR-RF', city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
      service_type: 'walk30', booking_date: '2027-02-01', time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
      status: 'cancelled', payment_status: 'refunded', refund_percentage: 100, refund_amount_paise: 40000, refunded_amount_paise: 40000,
      cancelled_at: new Date().toISOString(),
    });
    await open('Past');
    expect(await screen.findByText('Refund: Rs.400 (100%)')).toBeInTheDocument();
    expect(screen.getByText('Refund sent to your bank or UPI')).toBeInTheDocument();
    expect(screen.getByText(/Expected in your account by .* \(5 to 7 working days\)/)).toBeInTheDocument();
  });

  test('X10: a refund still being sent says so, and a cancellation with nothing to refund shows no timeline', async () => {
    const base = {
      booking_ref: 'FUR-RX', city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
      service_type: 'walk30', booking_date: '2027-02-01', time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
      status: 'cancelled', cancelled_at: new Date().toISOString(),
    };
    db.insert('bookings', { ...base, id: 'bk-r1', payment_status: 'authorized', refund_percentage: 100, refund_amount_paise: 40000 });
    await open('Past');
    expect(await screen.findByText('Fursday is sending your refund')).toBeInTheDocument();
  });

  test('X11: no refund, no timeline', async () => {
    db.insert('bookings', {
      id: 'bk-r0', booking_ref: 'FUR-R0', city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
      service_type: 'walk30', booking_date: '2027-02-01', time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
      status: 'cancelled', payment_status: 'held', refund_percentage: 0, refund_amount_paise: 0, cancelled_at: new Date().toISOString(),
    });
    await open('Past');
    await screen.findAllByText('Cancelled', undefined, SLOW);
    expect(screen.queryByText(/^Refund: Rs\./)).toBeNull();
  });

  test('X12: the parent sees that the host is on the way, and later that they arrived', async () => {
    db.insert('notifications', { id: 'n-way', user_id: IDS.ananya, type: 'sitter_on_way', booking_id: 'bk-mid', title: 'on the way', body: '', created_at: new Date().toISOString() });
    await open();
    expect(await screen.findByText(/is on the way \(/, undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/has arrived \(/)).toBeNull();
  });

  test('X13: arrived replaces on the way', async () => {
    db.insert('notifications', { id: 'n-way', user_id: IDS.ananya, type: 'sitter_on_way', booking_id: 'bk-mid', title: 'on the way', body: '', created_at: '2027-01-01T10:00:00Z' });
    db.insert('notifications', { id: 'n-here', user_id: IDS.ananya, type: 'sitter_arrived', booking_id: 'bk-mid', title: 'arrived', body: '', created_at: '2027-01-01T10:20:00Z' });
    await open();
    expect(await screen.findByText(/has arrived \(/, undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/is on the way \(/)).toBeNull();
  });

  test('X14: a finished service that is not rated yet asks for a rating, and the ask goes away once rated', async () => {
    await open('Past');
    const ask = await screen.findByRole('button', { name: 'Rate this service' }, SLOW);
    expect(ask).toBeInTheDocument();
    expect(screen.getByText(/How did it go with/)).toBeInTheDocument();
  });

  test('X15: a rated service is not asked about again', async () => {
    db.insert('reviews', { id: 'rv-1', booking_id: 'bk-done', reviewer_id: IDS.ananya, rating: 5, review_text: 'Lovely walk, thank you' });
    await open('Past');
    await screen.findByText('Request a walker', undefined, SLOW);
    expect(screen.queryByRole('button', { name: 'Rate this service' })).toBeNull();
  });

  test('X16: a service finished long ago is not asked about', async () => {
    Object.assign(db.one('bookings', { id: 'bk-done' }), { completed_at: '2026-01-01T10:00:00Z', booking_date: '2026-01-01' });
    await open('Past');
    await screen.findByText('Request a walker', undefined, SLOW);
    expect(screen.queryByRole('button', { name: 'Rate this service' })).toBeNull();
  });

  test('X17: "Need help?" opens WhatsApp with the booking reference already typed', async () => {
    await open();
    const [help] = await screen.findAllByRole('button', { name: /Need help/ }, SLOW);
    await waitFor(() => { fireEvent.click(help); expect(window.open).toHaveBeenCalled(); }, SLOW);
    const url = window.open.mock.calls[0][0];
    expect(url).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
    expect(decodeURIComponent(url)).toMatch(/I need help with booking FUR/);
  });

  test('X18: a finished booking explains the 24 hour dispute window', async () => {
    await open('Past');
    const card = await screen.findByText('Request a walker', undefined, SLOW);
    fireEvent.click(card);
    expect(await screen.findByText(/Raise a dispute within 24 hours/)).toBeInTheDocument();
    expect(within(cardOf('Request a walker')).getByRole('button', { name: /Dispute/ })).toBeInTheDocument();
  });
});

describe('Sweep jobs', () => {
  const RealDate = Date;
  const HOUR = 3600e3;
  const SECRET = 'extras-secret';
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
  const row = (id) => db.one('bookings', { id });
  const told = (user, type, bookingId) => db.rows('notifications', { user_id: user, type, ...(bookingId ? { booking_id: bookingId } : null) });
  let n = 0;
  const newBooking = (extra = {}) => {
    n += 1;
    const id = 'ex' + n;
    db.insert('bookings', {
      id, booking_ref: 'FUR-E' + String(n).padStart(2, '0'), city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
      service_type: 'walk30', booking_date: DAY, time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
      status: 'pending', payment_status: 'unpaid', cancellation_policy: 'moderate', ...extra,
    });
    return id;
  };
  const sign = (orderId, paymentId) => crypto.createHmac('sha256', SECRET).update(orderId + '|' + paymentId).digest('hex');
  async function paidAndAccepted() {
    const id = newBooking();
    at(minus(200));
    db.signInAs(IDS.ananya);
    const order = await createOrder(id);
    await verifyPayment(id, { razorpay_order_id: order.order_id, razorpay_payment_id: 'pay_' + id, razorpay_signature: sign(order.order_id, 'pay_' + id) });
    db.signInAs(IDS.priyaUser);
    await capturePayment(id);
    return id;
  }

  beforeAll(() => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_extras';
    process.env.RAZORPAY_KEY_SECRET = SECRET;
    db.reset(buildSeed());
    db.table('bookings').splice(0);
    db.table('payment_events').splice(0);
    db.one('users', { id: IDS.ananya }).email = 'fursday.test.ananya@example.com';
    payments.reset();
  });
  afterEach(() => { global.Date = RealDate; });
  afterAll(() => { delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; });

  test('X19: an unanswered cancellation request nudges the admins after 4 hours and again after a day, once each', async () => {
    const id = await paidAndAccepted();
    at(minus(100));
    db.signInAs(IDS.ananya);
    await requestCancel(id, 'Change of plans');
    db.signInAs(IDS.admin);

    at(new RealDate(new RealDate(minus(100)).getTime() + 3 * HOUR).toISOString());
    expect(await runReleaseCheck()).toMatchObject({ cancelReminded: 0 });

    at(new RealDate(new RealDate(minus(100)).getTime() + 5 * HOUR).toISOString());
    expect(await runReleaseCheck()).toMatchObject({ cancelReminded: 1 });
    expect(told(IDS.admin, 'admin_cancel_reminder', id)[0].body).toMatch(/parent asked to cancel booking FUR-E\d+ 5 hours ago/);
    expect(await runReleaseCheck()).toMatchObject({ cancelReminded: 0 });
    expect(told(IDS.admin, 'admin_cancel_reminder', id)).toHaveLength(1);

    at(new RealDate(new RealDate(minus(100)).getTime() + 25 * HOUR).toISOString());
    expect(await runReleaseCheck()).toMatchObject({ cancelReminded: 1 });
    expect(told(IDS.admin, 'admin_cancel_reminder_late', id)).toHaveLength(1);
    expect(await runReleaseCheck()).toMatchObject({ cancelReminded: 0 });
  });

  test('X20: once an admin answers, no more nudges', async () => {
    const id = await paidAndAccepted();
    at(minus(100));
    db.signInAs(IDS.ananya);
    await requestCancel(id, 'Change of plans');
    db.signInAs(IDS.admin);
    await decideCancel(id, false, 'Host is already on the way');
    at(new RealDate(new RealDate(minus(100)).getTime() + 6 * HOUR).toISOString());
    expect(await runReleaseCheck()).toMatchObject({ cancelReminded: 0 });
  });

  test('X21: a rating is asked for once, 6 to 48 hours after the service, only if not rated', async () => {
    const asked = newBooking({ status: 'completed', payment_status: 'paid' });
    const rated = newBooking({ status: 'completed', payment_status: 'paid' });
    const meet = newBooking({ status: 'completed', payment_status: 'unpaid', service_type: 'meet_greet' });
    db.insert('reviews', { id: 'rv-x', booking_id: rated, reviewer_id: IDS.ananya, rating: 5, review_text: 'Great walker, thank you' });
    db.signInAs(IDS.admin);

    at(plus(3));
    expect(await runReleaseCheck()).toMatchObject({ ratingAsked: 0 });

    at(plus(8));
    expect(await runReleaseCheck()).toMatchObject({ ratingAsked: 1 });
    const ask = told(IDS.ananya, 'review_prompt', asked)[0];
    expect(ask.title).toMatch(/How was your .* with /);
    expect(told(IDS.ananya, 'review_prompt', rated)).toHaveLength(0);
    expect(told(IDS.ananya, 'review_prompt', meet)).toHaveLength(0);

    expect(await runReleaseCheck()).toMatchObject({ ratingAsked: 0 });
    expect(told(IDS.ananya, 'review_prompt', asked)).toHaveLength(1);
  });

  test('X22: a service finished more than two days ago is not asked about', async () => {
    const old = newBooking({ status: 'completed', payment_status: 'paid' });
    db.signInAs(IDS.admin);
    at(plus(60));
    expect(await runReleaseCheck()).toMatchObject({ ratingAsked: 0 });
    expect(told(IDS.ananya, 'review_prompt', old)).toHaveLength(0);
  });
});
