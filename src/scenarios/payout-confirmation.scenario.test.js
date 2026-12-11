// After Fursday marks a payout paid, the host says whether the money reached their UPI:
// "Received" closes it, "Not received" alerts the admins until they send it again. The hourly job
// asks the host after a day and tells the admins after two days if nobody answered.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { payments } from '../testing/fakePayments';
import { buildSeed, IDS } from '../testing/seed';
import SitterEarningsDashboard from '../SitterEarningsDashboard';
import AdminPayouts from '../AdminPayouts';
import { confirmPayout, reopenPayout, runReleaseCheck } from '../paymentsClient';
import { attentionItems } from '../adminInsights';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const SLOW = { timeout: 8000 };
const RealDate = Date;
const HOUR = 3600e3;
const BASE = '2027-01-15T10:00:00.000Z';
const at = (iso) => {
  const target = new RealDate(iso).getTime();
  class MockDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(target); else super(...a); }
    static now() { return target; }
  }
  global.Date = MockDate;
};
const plus = (h) => new RealDate(new RealDate(BASE).getTime() + h * HOUR).toISOString();
const told = (user, type, bookingId) => db.rows('notifications', { user_id: user, type, ...(bookingId ? { booking_id: bookingId } : null) });
const row = (id) => db.one('bookings', { id });
let n = 0;

function paidOutBooking(extra = {}, paidAt = BASE) {
  n += 1;
  const id = 'po' + n;
  db.insert('bookings', {
    id, booking_ref: 'FUR-P' + String(n).padStart(2, '0'), city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
    service_type: 'walk30', booking_date: '2027-01-12', time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000, commission_pct: 15,
    status: 'completed', payment_status: 'held', payout_status: 'paid', payout_confirmed_at: null, payout_not_received_at: null, ...extra,
  });
  db.insert('payment_events', { id: 'ev' + n, booking_id: id, kind: 'paid_out', amount_paise: 34000, note: "Paid to the host's UPI", created_at: paidAt });
  return id;
}

beforeAll(() => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_payout';
  process.env.RAZORPAY_KEY_SECRET = 'payout-secret';
  db.reset(buildSeed());
  db.table('bookings').splice(0);
  db.table('payment_events').splice(0);
  payments.reset();
});
afterEach(() => { global.Date = RealDate; });
afterAll(() => { delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; });

describe('The host answers', () => {
  test('C1: Received closes the payout, is written to the ledger and can be pressed twice', async () => {
    const id = paidOutBooking();
    db.signInAs(IDS.priyaUser);
    await confirmPayout(id, true);
    expect(row(id).payout_confirmed_at).toBeTruthy();
    expect(row(id).payout_not_received_at).toBeNull();
    expect(db.rows('payment_events', { booking_id: id, kind: 'payout_confirmed' })).toHaveLength(1);
    await confirmPayout(id, true);
    expect(db.rows('payment_events', { booking_id: id, kind: 'payout_confirmed' })).toHaveLength(1);
  });

  test('C2: Not received alerts every admin and tells the host Fursday is looking', async () => {
    const id = paidOutBooking();
    db.signInAs(IDS.priyaUser);
    const res = await confirmPayout(id, false);
    expect(res.reported).toBe(true);
    expect(row(id).payout_not_received_at).toBeTruthy();
    expect(row(id).payout_confirmed_at).toBeNull();
    const alert = told(IDS.admin, 'admin_payout_not_received', id);
    expect(alert).toHaveLength(1);
    expect(alert[0].body).toMatch(/Rs\.340/);
    expect(told(IDS.priyaUser, 'payout_confirm_prompt', id)).toHaveLength(1);
    await confirmPayout(id, false);
    expect(told(IDS.admin, 'admin_payout_not_received', id)).toHaveLength(1);
  });

  test('C3: an admin sends it again and reopens, so the host is asked to answer once more', async () => {
    const id = paidOutBooking({ payout_not_received_at: plus(0) });
    db.signInAs(IDS.admin);
    const res = await reopenPayout(id);
    expect(res.reopened).toBe(true);
    expect(row(id).payout_not_received_at).toBeNull();
    expect(db.rows('payment_events', { booking_id: id, kind: 'payout_reopened' })).toHaveLength(1);
    expect(told(IDS.priyaUser, 'payout_confirm_prompt', id).some(x => /sent again/i.test(x.title))).toBe(true);
  });

  test('C4: only the host of that booking can answer, and only for a payout marked paid', async () => {
    const id = paidOutBooking();
    db.signInAs(IDS.sunitaUser);
    await expect(confirmPayout(id, true)).rejects.toMatchObject({ status: 403 });
    db.signInAs(IDS.ananya);
    await expect(confirmPayout(id, true)).rejects.toMatchObject({ status: 403 });
    const waiting = paidOutBooking({ payout_status: 'ready' });
    db.signInAs(IDS.priyaUser);
    await expect(confirmPayout(waiting, true)).rejects.toMatchObject({ status: 409 });
    db.signInAs(IDS.admin);
    await expect(confirmPayout(id, true)).rejects.toMatchObject({ status: 400 });
    expect(row(id).payout_confirmed_at).toBeNull();
  });
});

describe('The hourly job', () => {
  beforeEach(() => {
    db.table('bookings').splice(0);
    db.table('payment_events').splice(0);
    db.table('notifications').splice(0);
  });

  test('C5: asks the host after a day, tells the admins after two, each once', async () => {
    const id = paidOutBooking();
    db.signInAs(IDS.admin);

    at(plus(10));
    expect(await runReleaseCheck()).toMatchObject({ payoutAsked: 0, payoutUnconfirmed: 0 });

    at(plus(25));
    expect(await runReleaseCheck()).toMatchObject({ payoutAsked: 1, payoutUnconfirmed: 0 });
    expect(told(IDS.priyaUser, 'payout_confirm_prompt', id)).toHaveLength(1);
    expect(told(IDS.admin, 'admin_payout_unconfirmed', id)).toHaveLength(0);

    at(plus(49));
    expect(await runReleaseCheck()).toMatchObject({ payoutAsked: 0, payoutUnconfirmed: 1 });
    expect(told(IDS.admin, 'admin_payout_unconfirmed', id)).toHaveLength(1);

    at(plus(60));
    expect(await runReleaseCheck()).toMatchObject({ payoutAsked: 0, payoutUnconfirmed: 0 });
    expect(told(IDS.priyaUser, 'payout_confirm_prompt', id)).toHaveLength(1);
  });

  test('C6: nobody is chased for a payout already confirmed, already reported, or paid before the button existed', async () => {
    const done = paidOutBooking({ payout_confirmed_at: plus(1) });
    const reported = paidOutBooking({ payout_not_received_at: plus(1) });
    const old = paidOutBooking({}, '2026-12-01T10:00:00.000Z');
    db.signInAs(IDS.admin);
    at(plus(100));
    const out = await runReleaseCheck();
    expect(out.payoutAsked).toBe(0);
    expect(out.payoutUnconfirmed).toBe(0);
    [done, reported, old].forEach(id => {
      expect(told(IDS.priyaUser, 'payout_confirm_prompt', id)).toHaveLength(0);
      expect(told(IDS.admin, 'admin_payout_unconfirmed', id)).toHaveLength(0);
    });
  });
});

describe('Screens', () => {
  beforeEach(() => { db.table('bookings').splice(0); });
  const today = () => new RealDate().toISOString().slice(0, 10);

  test('U1: the host sees Received and Not received, answering closes the question', async () => {
    const id = paidOutBooking({ booking_date: today(), completed_at: new RealDate().toISOString() });
    db.signInAs(IDS.priyaUser);
    render(<SitterEarningsDashboard city="Gurgaon" onBack={() => {}} />);
    expect(await screen.findByText('Did your payout arrive?', undefined, SLOW)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Received' }));
    await waitFor(() => expect(row(id).payout_confirmed_at).toBeTruthy(), SLOW);
    await waitFor(() => expect(screen.queryByText('Did your payout arrive?')).not.toBeInTheDocument(), SLOW);
    expect(screen.getByText('You confirmed this arrived')).toBeInTheDocument();
  });

  test('U2: Not received keeps the card with a note that Fursday is checking', async () => {
    const id = paidOutBooking({ booking_date: today(), completed_at: new RealDate().toISOString() });
    db.signInAs(IDS.priyaUser);
    render(<SitterEarningsDashboard city="Gurgaon" onBack={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Not received' }, SLOW));
    await waitFor(() => expect(row(id).payout_not_received_at).toBeTruthy(), SLOW);
    expect(await screen.findByText(/did not arrive. Fursday is checking/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Received' })).not.toBeInTheDocument();
  });

  test('U3: before the database change there is nothing to press', async () => {
    paidOutBooking({ booking_date: today(), completed_at: new RealDate().toISOString() });
    const only = db.table('bookings')[0];
    delete only.payout_confirmed_at;
    delete only.payout_not_received_at;
    db.signInAs(IDS.priyaUser);
    render(<SitterEarningsDashboard city="Gurgaon" onBack={() => {}} />);
    await screen.findByText('Payout status', undefined, SLOW).catch(() => null);
    expect(screen.queryByText('Did your payout arrive?')).not.toBeInTheDocument();
  });

  test('U4: the admin sees a payout the host says is missing, and Paid again reopens it', async () => {
    const id = paidOutBooking({ payout_not_received_at: new RealDate().toISOString() });
    db.signInAs(IDS.admin);
    const sitters = [{ id: IDS.priya, user_id: IDS.priyaUser, upi_id: 'priya@upi', users: { name: 'Priya' } }];
    const onChanged = jest.fn();
    render(<AdminPayouts bookings={[row(id)]} sitters={sitters} showMsg={() => {}} onChanged={onChanged} />);
    expect(await screen.findByText(/Host says the money did not arrive/, undefined, SLOW)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Paid again' }));
    await waitFor(() => expect(row(id).payout_not_received_at).toBeNull(), SLOW);
    expect(onChanged).toHaveBeenCalled();
  });

  test('U5: a missing payout is a critical item on the admin Overview', () => {
    const b = { id: 'x1', booking_ref: 'FUR-X1', status: 'completed', payment_status: 'held', payout_status: 'paid', payout_not_received_at: '2027-01-15T10:00:00.000Z', sitter_id: IDS.priya, booking_date: '2027-01-12', time_slot: '7:00 AM' };
    const items = attentionItems({ bookings: [b], sitters: [{ id: IDS.priya, users: { name: 'Priya' } }], now: new RealDate('2027-01-15T12:00:00.000Z') });
    expect(items.some(i => i.kind === 'payout_not_received' && i.level === 'critical')).toBe(true);
  });
});
