// Once a week a host who has something waiting gets one message that lists it
// (api/payments sweep, weeklyHostPending). Nothing waiting means no message.
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import { runReleaseCheck } from '../paymentsClient';
import { EMAIL_TYPES } from '../../api/notify';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const HOUR = 3600e3, DAY = 24 * HOUR;
const TYPE = 'host_weekly_pending';
const base = new Date();
const istMidnight = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()) - 5.5 * HOUR;
const clockAt = (istHour) => jest.spyOn(Date, 'now').mockReturnValue(istMidnight + istHour * HOUR);
const msgs = (userId) => db.rows('notifications', { user_id: userId }).filter(n => n.type === TYPE);
const soon = (days) => new Date(istMidnight + days * DAY).toISOString().slice(0, 10);
const request = (id, extra) => db.insert('bookings', {
  id, booking_ref: 'FUR-' + id.toUpperCase(), service_type: 'walk30', time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000,
  payment_status: 'unpaid', pet_parent_id: IDS.meera, sitter_id: IDS.sunita, pet_id: IDS.sheru, status: 'pending', booking_date: soon(3), ...extra,
});

beforeEach(() => {
  db.reset(buildSeed());
  db.table('bookings').splice(0);
  db.signInAs(IDS.admin);
});
afterEach(() => jest.restoreAllMocks());

test('W1: a host with unanswered requests gets one message a week, listing them', async () => {
  clockAt(12);
  request('w1a'); request('w1b');
  const first = await runReleaseCheck();
  expect(first.weeklyHost.sent).toBe(1);
  expect(msgs(IDS.sunitaUser)).toHaveLength(1);
  expect(msgs(IDS.sunitaUser)[0].body).toMatch(/2 booking requests are waiting for your answer/);

  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)).toHaveLength(1);

  db.rows('notifications', { user_id: IDS.sunitaUser, type: TYPE }).forEach(n => { n.sent_at = new Date(Date.now() - 6 * DAY).toISOString(); });
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)).toHaveLength(1);

  db.rows('notifications', { user_id: IDS.sunitaUser, type: TYPE }).forEach(n => { n.sent_at = new Date(Date.now() - 7 * DAY).toISOString(); });
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)).toHaveLength(2);
});

test('W2: hosts with nothing waiting get nothing, and nothing goes out at night', async () => {
  clockAt(12);
  const quiet = await runReleaseCheck();
  expect(quiet.weeklyHost.sent).toBe(0);

  request('w2a');
  clockAt(3);
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)).toHaveLength(0);

  clockAt(21);
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)).toHaveLength(0);

  clockAt(10);
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)).toHaveLength(1);
});

test('W3: only real waiting requests count', async () => {
  clockAt(12);
  request('w3-past', { booking_date: soon(-2) });
  request('w3-checkout', { razorpay_order_id: 'order_1', payment_status: 'unpaid' });
  request('w3-accepted', { status: 'confirmed' });
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)).toHaveLength(0);

  request('w3-paid', { razorpay_order_id: 'order_2', payment_status: 'held' });
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)[0].body).toMatch(/^1 booking request is waiting/);
});

test('W4: a draft host is left alone for 4 days, then reminded to finish', async () => {
  clockAt(12);
  db.insert('users', { id: 'u-draft', name: 'Dev Patel', email: 'dev@gmail.com' });
  db.insert('sitter_profiles', { id: 'sp-draft', user_id: 'u-draft', status: 'draft', created_at: new Date(Date.now() - 2 * DAY).toISOString() });
  await runReleaseCheck();
  expect(msgs('u-draft')).toHaveLength(0);

  db.one('sitter_profiles', { id: 'sp-draft' }).created_at = new Date(Date.now() - 5 * DAY).toISOString();
  await runReleaseCheck();
  expect(msgs('u-draft')).toHaveLength(1);
  expect(msgs('u-draft')[0].body).toMatch(/saved but not submitted/);

  db.one('sitter_profiles', { id: 'sp-draft' }).created_at = new Date(Date.now() - 90 * DAY).toISOString();
  db.rows('notifications', { user_id: 'u-draft', type: TYPE }).forEach(n => { n.sent_at = new Date(Date.now() - 8 * DAY).toISOString(); });
  await runReleaseCheck();
  expect(msgs('u-draft')).toHaveLength(1);
});

test('W5: a host asked for changes is told what to change', async () => {
  clockAt(12);
  db.one('sitter_profiles', { id: IDS.ram }).status = 'needs_changes';
  db.one('sitter_profiles', { id: IDS.ram }).review_notes = 'Please add a clearer profile photo';
  await runReleaseCheck();
  expect(msgs(IDS.ramUser)[0].body).toMatch(/asked for a change to your application: Please add a clearer profile photo\./);
});

test('W6: a payout the host has not confirmed after being asked is listed; one never asked about is not', async () => {
  clockAt(12);
  request('w6a', { status: 'completed', payout_status: 'paid' });
  request('w6b', { status: 'completed', payout_status: 'paid' });
  db.insert('notifications', { user_id: IDS.sunitaUser, type: 'payout_confirm_prompt', title: 'Did it reach you?', booking_id: 'w6a' });
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)[0].body).toMatch(/1 payout needs your confirmation/);

  db.one('bookings', { id: 'w6a' }).payout_confirmed_at = new Date().toISOString();
  db.rows('notifications', { user_id: IDS.sunitaUser, type: TYPE }).forEach(n => { n.sent_at = new Date(Date.now() - 8 * DAY).toISOString(); });
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)).toHaveLength(1);
});

test('W7: several things in one message, and admins, test accounts and blocked hosts are skipped', async () => {
  clockAt(12);
  request('w7a');
  request('w7b', { status: 'completed', payout_status: 'paid' });
  db.insert('notifications', { user_id: IDS.sunitaUser, type: 'payout_confirm_prompt', title: 'x', booking_id: 'w7b' });
  db.one('users', { id: IDS.ramUser }).email = 'ram@example.com';
  request('w7c', { sitter_id: IDS.ram });
  db.one('users', { id: IDS.priyaUser }).is_blocked = true;
  request('w7d', { sitter_id: IDS.priya });
  await runReleaseCheck();
  const body = msgs(IDS.sunitaUser)[0].body;
  expect(body).toMatch(/1 booking request is waiting/);
  expect(body).toMatch(/1 payout needs your confirmation/);
  expect(msgs(IDS.sunitaUser)[0].title).toBe('A few things are waiting for you on Fursday');
  expect(msgs(IDS.ramUser)).toHaveLength(0);
  expect(msgs(IDS.priyaUser)).toHaveLength(0);
});

test('W8: the weekly note stops after 8 sends', async () => {
  clockAt(12);
  request('w8a');
  for (let i = 0; i < 8; i++) db.insert('notifications', { user_id: IDS.sunitaUser, type: TYPE, title: 't', sent_at: new Date(Date.now() - (30 + i) * DAY).toISOString() });
  await runReleaseCheck();
  expect(msgs(IDS.sunitaUser)).toHaveLength(8);
});

test('W9: it is an emailed type', () => {
  expect(EMAIL_TYPES.has(TYPE)).toBe(true);
});
