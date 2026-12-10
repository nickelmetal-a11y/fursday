// Follow-ups to the end-to-end money suites: cancellation fees in Reports,
// tips that arrive after a payout, paused weekly plans on the sitter's Jobs,
// and who may create a notification (migration 039).
import React from 'react';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { db, supabase } from '../testing/fakeSupabase';
import { payments } from '../testing/fakePayments';
import { buildSeed, IDS } from '../testing/seed';
import { cancelBooking, capturePayment, simulateTip, requestCancel, decideCancel } from '../paymentsClient';
import AdminPanel from '../AdminPanel';
import AdminReports, { toCsv } from '../AdminReports';
import BookingsDashboard from '../BookingsDashboard';
import SitterDashboard from '../SitterDashboard';
import SitterEarningsDashboard from '../SitterEarningsDashboard';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const SLOW = { timeout: 8000 };
const RealDate = Date;
const CARD = 'div[style*="border-radius: 20px"][style*="margin-bottom: 12px"]';
const LOADING = /Loading your jobs|Loading your bookings|Loading earnings/;

function freezeTime(iso) {
  const target = new RealDate(iso).getTime();
  class MockDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(target); else super(...a); }
    static now() { return target; }
  }
  global.Date = MockDate;
}
const futureDate = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const row = (id) => db.one('bookings', { id });
const events = (id, kind) => db.rows('payment_events', { booking_id: id, kind });
const removeBookings = (...ids) => { const t = db.table('bookings'); ids.forEach(id => t.splice(t.findIndex(b => b.id === id), 1)); };

function addBooking(id, extra) {
  return db.insert('bookings', {
    id, booking_ref: 'FUR-' + id.toUpperCase(), city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
    service_type: 'walk30', time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000, status: 'pending',
    payment_status: 'unpaid', ...extra,
  });
}
const heldBooking = (id, date, extra) => addBooking(id, {
  booking_date: date, status: 'confirmed', payment_status: 'held', payment_mode: 'simulated', payment_id: 'sim_' + id,
  payout_status: 'on_hold', payout_release_at: new Date(Date.now() + 3 * DAY).toISOString(), ...extra,
});
const doneBooking = (id, date, extra) => heldBooking(id, date, { status: 'completed', completed_at: new Date().toISOString(), ...extra });

const settle = async (view) => { await waitFor(() => expect(within(view.container).queryByText(LOADING)).toBeNull(), SLOW); return view; };
const cardOn = (view, text) => within(view.container).getByText(text).closest(CARD);
const tile = (view, label) => within(view.container).getByText(label).parentElement.nextSibling.textContent;

async function sitterJobs(userId = IDS.priyaUser) {
  db.signInAs(userId);
  return settle(render(<SitterDashboard city="Gurgaon" onBack={() => {}} />));
}
async function sitterEarnings() {
  db.signInAs(IDS.priyaUser);
  return settle(render(<SitterEarningsDashboard city="Gurgaon" onBack={() => {}} />));
}
async function adminTab(name) {
  db.signInAs(IDS.admin);
  const view = render(<AdminPanel />);
  const nav = await screen.findByRole('navigation', { name: 'Admin sections' }, SLOW);
  await within(nav).findByText(/^Hosts \([1-9]\d*\)$/, {}, SLOW);
  fireEvent.click(within(nav).getByText(new RegExp('^' + name)));
  return view;
}

// Every notification a signed-in browser writes, with who wrote it, to check against migration 039's rule.
let sent = [];
const realFrom = supabase.from;

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
  payments.reset();
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  db.one('users', { id: IDS.ananya }).email = 'fursday.test.ananya@example.com';
  window.alert = jest.fn();
  window.confirm = jest.fn(() => true);
  window.prompt = jest.fn(() => 'Family emergency');
  sent = [];
  supabase.from = (t) => {
    const q = realFrom(t);
    if (t === 'notifications') {
      const insert = q.insert;
      q.insert = (rows) => { [].concat(rows).forEach(r => sent.push({ by: db.user?.id || null, row: r })); return insert(rows); };
    }
    return q;
  };
});

afterEach(() => {
  global.Date = RealDate;
  supabase.from = realFrom;
});

// ─── 1. Cancellation fees in Reports ────────────────────────────────────────

describe('1. Reports count what late cancellations kept, once', () => {
  // Frozen 48h before a 07:00 walk on 3 Dec, so a moderate-policy cancel refunds 75%.
  async function cancellations() {
    freezeTime('2026-12-01T07:00:00+05:30');
    removeBookings('bk-done', 'bk-done-hi');
    doneBooking('r-done', '2026-12-02', { payout_status: 'ready' });
    heldBooking('r-late', '2026-12-03');
    heldBooking('r-promo', '2026-12-03', { gross_amount_paise: 30000 });
    heldBooking('r-found', '2026-12-03', { sitter_id: IDS.sunita, gross_amount_paise: 30000, sitter_payout_paise: 30000 });
    heldBooking('r-full', '2026-12-06');
    addBooking('r-void', { booking_date: '2026-12-03', payment_status: 'authorized', payment_mode: 'simulated', payment_id: 'sim_void', paid_at: new Date().toISOString() });
    addBooking('r-unpaid', { booking_date: '2026-12-03', status: 'confirmed' });
    db.signInAs(IDS.ananya);
    for (const id of ['r-late', 'r-promo', 'r-found', 'r-full']) await requestCancel(id, 'Change of plans');
    for (const id of ['r-void', 'r-unpaid']) await cancelBooking(id, 'Change of plans');
    db.signInAs(IDS.admin);
    for (const id of ['r-late', 'r-promo', 'r-found', 'r-full']) await decideCancel(id, true);
  }

  test('the server keeps the policy fee for the sitter; a void, a full refund and an unpaid cancel keep nothing', async () => {
    await cancellations();
    expect(row('r-late')).toMatchObject({ refund_percentage: 75, refunded_amount_paise: 30000, sitter_payout_paise: 10000, payout_status: 'on_hold' });
    expect(row('r-promo')).toMatchObject({ refund_percentage: 75, refunded_amount_paise: 22500, sitter_payout_paise: 10000 });
    expect(row('r-found')).toMatchObject({ refunded_amount_paise: 22500, sitter_payout_paise: 7500 });
    expect(row('r-full')).toMatchObject({ refund_percentage: 100, payment_status: 'refunded', payout_status: null });
    expect(row('r-void')).toMatchObject({ payment_status: 'voided', refund_amount_paise: 40000 });
    expect(row('r-unpaid')).toMatchObject({ status: 'cancelled', payment_status: 'unpaid', refund_amount_paise: 0 });
  });

  test('GMV, fees, revenue, refunds and the weekly row include the fees (net of the sitter share, Founding and promo) and skip voids', async () => {
    await cancellations();
    db.signInAs(IDS.admin);
    render(<AdminReports />);
    expect(await screen.findByText('Completed bookings')).toBeInTheDocument();
    // Fees kept: 100 + 75 + 75. Revenue: completed 60 + late 15 + promo (75 kept − 85 to Priya) −10 + Founding 0.
    expect(screen.getByText('GMV (completed + cancellation fees)').nextSibling.textContent).toBe('Rs.650');
    expect(screen.getByText('Cancellation fees kept').nextSibling.textContent).toBe('Rs.250');
    expect(screen.getByText('Fursday revenue').nextSibling.textContent).toBe('Rs.65');
    // Refunds sent: 300 + 225 + 225 + 400; the voided hold was never charged.
    expect(screen.getByText('Refunded').nextSibling.textContent).toBe('Rs.1,150');

    const week = [...screen.getByText('30 Nov 2026').closest('tr').querySelectorAll('td')].map(td => td.textContent);
    expect(week[2]).toBe('1');
    expect(week.slice(3)).toEqual(['Rs.650', 'Rs.250', 'Rs.65']);
  });

  test('the CSV carries refund, fee, GMV and revenue per booking, adding up to the tiles', async () => {
    await cancellations();
    const rate = (b) => (b.sitter_id === IDS.sunita ? 0 : 0.15);
    const [head, ...lines] = toCsv(db.table('bookings'), rate).split('\n');
    const cols = head.split(',');
    const rows = Object.fromEntries(lines.map(l => { const v = l.split(','); return [v[0], Object.fromEntries(cols.map((c, i) => [c, v[i]]))]; }));
    const money = (ref) => ['refund_rs', 'cancellation_fee_rs', 'gmv_rs', 'fursday_revenue_rs'].map(c => rows[ref][c]);
    expect(money('FUR-R-LATE')).toEqual(['300', '100', '100', '15']);
    expect(money('FUR-R-PROMO')).toEqual(['225', '75', '75', '-10']);
    expect(money('FUR-R-FOUND')).toEqual(['225', '75', '75', '0']);
    expect(money('FUR-R-FULL')).toEqual(['400', '0', '0', '0']);
    expect(money('FUR-R-VOID')).toEqual(['0', '0', '0', '0']);
    expect(money('FUR-R-DONE')).toEqual(['0', '0', '400', '60']);
    const total = (c) => Object.values(rows).reduce((a, r) => a + Number(r[c]), 0);
    expect([total('gmv_rs'), total('cancellation_fee_rs'), total('fursday_revenue_rs'), total('refund_rs')]).toEqual([650, 250, 65, 1150]);
  });
});

// ─── 2. Tips after the payout ───────────────────────────────────────────────

describe('2. A tip that arrives after the payout is owed, not shown as paid', () => {
  // migrated: rows carry tip_paid_out_paise (migration 039); otherwise the payment events are the record.
  async function paidWithLateTip(migrated) {
    removeBookings('bk-done');
    doneBooking('t1', futureDate(-3), { payout_status: 'ready', ...(migrated ? { tip_paid_out_paise: 0 } : null) });
    db.signInAs(IDS.ananya);
    await simulateTip('t1', 10000);
    await adminTab('Payouts');
    const priya = await screen.findByRole('region', { name: 'Payouts for Priya Kapoor' }, SLOW);
    expect(within(priya).getByText('Host gets: Rs.440')).toBeInTheDocument();
    fireEvent.click(within(priya).getByRole('button', { name: 'Mark paid' }));
    await waitFor(() => expect(row('t1').payout_status).toBe('paid'));
    cleanup();
    db.signInAs(IDS.ananya);
    await simulateTip('t1', 15000);
    expect(row('t1')).toMatchObject({ tip_paise: 25000, sitter_payout_paise: 65000 });
    expect(events('t1', 'tip_unpaid')).toEqual([expect.objectContaining({ amount_paise: 15000 })]);
  }

  async function expectEarnings(paid, ready, badge) {
    const earn = await sitterEarnings();
    expect(tile(earn, 'Paid to your UPI')).toBe(paid);
    expect(tile(earn, 'Ready — on its way')).toBe(ready);
    expect(within(earn.container).getByText('Total Earnings (All Time)').nextSibling.textContent).toBe('Rs. 590.00');
    expect(within(earn.container).getByText(badge)).toBeInTheDocument();
    earn.unmount();
  }

  async function adminPaysTheTip() {
    await adminTab('Payouts');
    const tips = await screen.findByRole('region', { name: 'Tips to pay' }, SLOW);
    expect(within(tips).getByText('FUR-T1 · Priya Kapoor')).toBeInTheDocument();
    expect(within(tips).getByText('Tip: Rs.150')).toBeInTheDocument();
    fireEvent.click(within(tips).getByRole('button', { name: 'Mark tip paid' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Tips to pay' })).toBeNull());
    expect(events('t1', 'tip_paid')).toEqual([expect.objectContaining({ amount_paise: 15000, gateway_ref: events('t1', 'tip_unpaid')[0].gateway_ref })]);
    expect(db.rows('notifications', { user_id: IDS.priyaUser, type: 'payout_marked' }).map(n => n.body)).toContain('Rs.150 tip sent to your UPI');
    cleanup();
  }

  test('after migration 039: the payout records the tip it carried, the late tip stays owed until the admin pays it', async () => {
    await paidWithLateTip(true);
    expect(row('t1').tip_paid_out_paise).toBe(10000);
    await expectEarnings('Rs. 440.00', 'Rs. 150.00', 'Ready');
    await adminPaysTheTip();
    expect(row('t1').tip_paid_out_paise).toBe(25000);
    await expectEarnings('Rs. 590.00', 'Rs. 0.00', '✓ Paid out');
  }, 40000);

  test('before migration 039: the same story is read from the tip_unpaid / tip_paid events, and no new column is written', async () => {
    await paidWithLateTip(false);
    expect('tip_paid_out_paise' in row('t1')).toBe(false);
    await expectEarnings('Rs. 440.00', 'Rs. 150.00', 'Ready');
    await adminPaysTheTip();
    expect('tip_paid_out_paise' in row('t1')).toBe(false);
    await expectEarnings('Rs. 590.00', 'Rs. 0.00', '✓ Paid out');
  }, 40000);

  test('a tip that lands between loading Payouts and pressing Mark paid is not counted as paid', async () => {
    removeBookings('bk-done');
    doneBooking('t2', futureDate(-3), { payout_status: 'ready', tip_paid_out_paise: 0 });
    await adminTab('Payouts');
    const priya = await screen.findByRole('region', { name: 'Payouts for Priya Kapoor' }, SLOW);
    db.signInAs(IDS.ananya);
    await simulateTip('t2', 5000);
    db.signInAs(IDS.admin);
    fireEvent.click(within(priya).getByRole('button', { name: 'Mark paid' }));
    await waitFor(() => expect(row('t2').payout_status).toBe('paid'));
    expect(row('t2')).toMatchObject({ tip_paise: 5000, tip_paid_out_paise: 0 });
    expect(events('t2', 'paid_out')[0].amount_paise).toBe(34000);
    expect(await screen.findByRole('region', { name: 'Tips to pay' }, SLOW)).toHaveTextContent('Tip: Rs.50');
  }, 30000);
});

// ─── 3. Paused weekly plans ─────────────────────────────────────────────────

describe('3. A paused weekly plan cannot be accepted or started by the sitter', () => {
  const PAUSED = /^Ananya Sharma paused this weekly plan\. Don't go until they resume it/;
  function plan(status = 'paused') {
    db.insert('booking_series', { id: 'ser-p', pet_parent_id: IDS.ananya, sitter_id: IDS.priya, service_type: 'walk30', weekdays: [1, 3], time_slot: '07:00 AM', status });
    addBooking('sp-new', { series_id: 'ser-p', booking_date: futureDate(9) });
    addBooking('sp-ok', { series_id: 'ser-p', booking_date: futureDate(11), status: 'confirmed', start_otp: '1234' });
    addBooking('sp-paid', { series_id: 'ser-p', booking_date: futureDate(13), payment_status: 'authorized', payment_mode: 'simulated', payment_id: 'sim_plan', paid_at: new Date().toISOString() });
    addBooking('np', { booking_date: futureDate(10) });
  }

  test('Jobs marks every visit of the paused plan, hides Accept and Start, and keeps Decline and Cancel', async () => {
    plan();
    const jobs = await sitterJobs();
    for (const date of [futureDate(9), futureDate(13)]) {
      const card = cardOn(jobs, date);
      expect(within(card).getByText('Plan paused')).toBeInTheDocument();
      expect(within(card).getByText(PAUSED)).toBeInTheDocument();
      expect(within(card).queryByRole('button', { name: /Accept/ })).toBeNull();
      expect(within(card).getByRole('button', { name: 'Decline' })).toBeInTheDocument();
    }
    expect(within(cardOn(jobs, futureDate(10))).getByRole('button', { name: /Accept/ })).toBeInTheDocument();

    fireEvent.click(within(jobs.container).getByRole('button', { name: 'Upcoming' }));
    const upcoming = cardOn(jobs, futureDate(11));
    expect(within(upcoming).getByText(PAUSED)).toBeInTheDocument();
    expect(within(upcoming).queryByPlaceholderText('0000')).toBeNull();
    expect(within(upcoming).queryByRole('button', { name: 'Start' })).toBeNull();
    expect(within(upcoming).getByRole('button', { name: 'Cancel this job' })).toBeInTheDocument();
  });

  test('the payments server refuses to capture (accept) a paused plan visit', async () => {
    plan();
    db.signInAs(IDS.priyaUser);
    await expect(capturePayment('sp-paid')).rejects.toMatchObject({ status: 409, code: 'plan_paused' });
    expect(row('sp-paid')).toMatchObject({ status: 'pending', payment_status: 'authorized' });
  });

  test('a plan paused after Jobs loaded: Accept is refused on tap and the card turns to paused', async () => {
    plan('active');
    const jobs = await sitterJobs();
    db.one('booking_series', { id: 'ser-p' }).status = 'paused';
    fireEvent.click(within(cardOn(jobs, futureDate(9))).getByRole('button', { name: /Accept/ }));
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(PAUSED)));
    expect(row('sp-new').status).toBe('pending');
    expect(await within(cardOn(jobs, futureDate(9))).findByText('Plan paused')).toBeInTheDocument();
  });

  test('a plan paused after Jobs loaded: the right start code still does not start the visit', async () => {
    plan('active');
    const jobs = await sitterJobs();
    fireEvent.click(within(jobs.container).getByRole('button', { name: 'Upcoming' }));
    const card = cardOn(jobs, futureDate(11));
    db.one('booking_series', { id: 'ser-p' }).status = 'paused';
    fireEvent.change(within(card).getByPlaceholderText('0000'), { target: { value: '1234' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(PAUSED)));
    expect(row('sp-ok')).toMatchObject({ status: 'confirmed' });
    expect(row('sp-ok').start_verified_at).toBeUndefined();
  });

  test('the parent pauses and resumes from Bookings; the sitter sees the same state each time', async () => {
    plan('active');
    db.signInAs(IDS.ananya);
    const parent = render(<BookingsDashboard city="Gurgaon" onBack={() => {}} onNav={() => {}} />);
    const card = await screen.findByRole('region', { name: /with Priya Kapoor/ }, SLOW);
    fireEvent.click(within(card).getByRole('button', { name: /Pause plan/ }));
    await waitFor(() => expect(db.one('booking_series', { id: 'ser-p' }).status).toBe('paused'));
    expect(db.rows('notifications', { user_id: IDS.priyaUser, type: 'series_update' })).toHaveLength(1);
    parent.unmount();

    let jobs = await sitterJobs();
    expect(within(cardOn(jobs, futureDate(9))).queryByRole('button', { name: /Accept/ })).toBeNull();
    jobs.unmount();

    db.signInAs(IDS.ananya);
    render(<BookingsDashboard city="Gurgaon" onBack={() => {}} onNav={() => {}} />);
    fireEvent.click(within(await screen.findByRole('region', { name: /with Priya Kapoor/ }, SLOW)).getByRole('button', { name: /Resume plan/ }));
    await waitFor(() => expect(db.one('booking_series', { id: 'ser-p' }).status).toBe('active'));
    cleanup();

    jobs = await sitterJobs();
    expect(within(cardOn(jobs, futureDate(9))).queryByText('Plan paused')).toBeNull();
    fireEvent.click(within(cardOn(jobs, futureDate(9))).getByRole('button', { name: /Accept/ }));
    await waitFor(() => expect(row('sp-new').status).toBe('confirmed'));
  }, 30000);
});

// ─── 4. Who may create a notification ───────────────────────────────────────

// Mirrors can_notify() and the insert policy in migration 039 (admins aside).
function allowedByPolicy(by, n) {
  const sitterUser = (sid) => db.one('sitter_profiles', { id: sid })?.user_id;
  const pair = (parent, sid) => (parent === by && sitterUser(sid) === n.user_id) || (sitterUser(sid) === by && parent === n.user_id);
  const invited = [...db.table('broadcast_recipients'), ...db.table('broadcast_responses')];
  const related = n.user_id === by
    || db.table('bookings').some(b => pair(b.pet_parent_id, b.sitter_id))
    || db.table('conversations').some(c => pair(c.pet_parent_id, c.sitter_id))
    || db.table('broadcast_requests').some(q => invited.some(r => r.request_id === q.id && pair(q.pet_parent_id, r.sitter_id)));
  const booking = n.booking_id ? db.one('bookings', { id: n.booking_id }) : null;
  const inBooking = !n.booking_id || (booking && (booking.pet_parent_id === by || sitterUser(booking.sitter_id) === by));
  return related && inBooking;
}

describe('4. Notifications go only to yourself or someone you deal with', () => {
  test('a stranger is refused; the booking parties, a conversation and a nearby request are allowed', () => {
    expect(allowedByPolicy(IDS.rohit, { user_id: IDS.sunitaUser })).toBe(false);
    expect(allowedByPolicy(IDS.rohit, { user_id: IDS.priyaUser })).toBe(true);
    expect(allowedByPolicy(IDS.priyaUser, { user_id: IDS.rohit, booking_id: 'bk-unpaid' })).toBe(true);
    expect(allowedByPolicy(IDS.priyaUser, { user_id: IDS.meera, booking_id: 'bk-done-hi' })).toBe(false);
    expect(allowedByPolicy(IDS.rohit, { user_id: IDS.rohit })).toBe(true);
    db.insert('conversations', { id: 'cv', pet_parent_id: IDS.rohit, sitter_id: IDS.sunita });
    expect(allowedByPolicy(IDS.sunitaUser, { user_id: IDS.rohit })).toBe(true);
    db.insert('broadcast_requests', { id: 'rq', pet_parent_id: IDS.meera });
    db.insert('broadcast_recipients', { request_id: 'rq', sitter_id: IDS.vikram });
    expect(allowedByPolicy(IDS.meera, { user_id: IDS.vikramUser })).toBe(true);
    expect(allowedByPolicy(IDS.vikramUser, { user_id: IDS.meera })).toBe(true);
  });

  test('every notification the sitter and parent screens write in these flows passes the rule', async () => {
    addBooking('nn', { booking_date: futureDate(15) });
    addBooking('nd', { booking_date: futureDate(16) });
    db.insert('booking_series', { id: 'ser-n', pet_parent_id: IDS.ananya, sitter_id: IDS.priya, service_type: 'walk30', weekdays: [2], time_slot: '07:00 AM', status: 'active' });
    addBooking('ns', { series_id: 'ser-n', booking_date: futureDate(17) });

    const jobs = await sitterJobs();
    fireEvent.click(within(cardOn(jobs, futureDate(15))).getByRole('button', { name: /Accept/ }));
    await waitFor(() => expect(row('nn').status).toBe('confirmed'));
    await waitFor(() => expect(within(cardOn(jobs, futureDate(16))).getByRole('button', { name: 'Decline' })).toBeInTheDocument());
    fireEvent.click(within(cardOn(jobs, futureDate(16))).getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(row('nd').status).toBe('cancelled'));
    jobs.unmount();

    db.signInAs(IDS.ananya);
    render(<BookingsDashboard city="Gurgaon" onBack={() => {}} onNav={() => {}} />);
    fireEvent.click(within(await screen.findByRole('region', { name: /with Priya Kapoor/ }, SLOW)).getByRole('button', { name: /Pause plan/ }));
    await waitFor(() => expect(db.one('booking_series', { id: 'ser-n' }).status).toBe('paused'));

    await waitFor(() => expect(sent.map(s => s.row.type)).toEqual(expect.arrayContaining(['booking_accepted', 'booking_declined', 'series_update'])));
    sent.forEach(s => expect({ ...s, ok: allowedByPolicy(s.by, s.row) }).toMatchObject({ ok: true }));
  }, 30000);
});
