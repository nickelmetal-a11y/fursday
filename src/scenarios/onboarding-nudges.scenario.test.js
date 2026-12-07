// People who start signing up and stop get three reminder emails about a day apart
// (api/payments sweep, onboardingNudges). Parents are accounts that never added a
// name; hosts are drafts. Each step goes out once, on schedule, and stops when they finish.
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import { runReleaseCheck } from '../paymentsClient';
import { NUDGE } from '../../api/notify';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const HOUR = 3600e3;
const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
const nudgesFor = (userId) => db.rows('notifications', { user_id: userId }).filter(n => n.type.startsWith('onboarding_')).map(n => n.type);

beforeEach(() => {
  db.reset(buildSeed());
  db.insert('users', { id: 'u-newbie', name: null, email: 'newbie@gmail.com', created_at: ago(25) });
  db.signInAs(IDS.admin);
});

test('N1: a parent who never added a name gets reminder 1 after a day, then 2 and 3 a day apart', async () => {
  await runReleaseCheck();
  expect(nudgesFor('u-newbie')).toEqual(['onboarding_parent_1']);

  await runReleaseCheck();
  expect(nudgesFor('u-newbie')).toEqual(['onboarding_parent_1']);

  db.one('users', { id: 'u-newbie' }).created_at = ago(49);
  db.rows('notifications', { user_id: 'u-newbie' }).forEach(n => { n.sent_at = ago(24); });
  await runReleaseCheck();
  expect(nudgesFor('u-newbie')).toEqual(['onboarding_parent_1', 'onboarding_parent_2']);

  db.one('users', { id: 'u-newbie' }).created_at = ago(73);
  db.rows('notifications', { user_id: 'u-newbie' }).forEach(n => { n.sent_at = ago(24); });
  await runReleaseCheck();
  expect(nudgesFor('u-newbie')).toEqual(['onboarding_parent_1', 'onboarding_parent_2', 'onboarding_parent_3']);

  db.one('users', { id: 'u-newbie' }).created_at = ago(97);
  await runReleaseCheck();
  expect(nudgesFor('u-newbie')).toHaveLength(3);
});

test('N2: people who finished, admins, test accounts and old signups get nothing', async () => {
  db.insert('users', { id: 'u-named', name: 'Kavya Rao', email: 'kavya@gmail.com', created_at: ago(25) });
  db.insert('users', { id: 'u-test', name: null, email: 'someone@example.com', created_at: ago(25) });
  db.insert('users', { id: 'u-old', name: null, email: 'old@gmail.com', created_at: ago(24 * 20) });
  db.insert('users', { id: 'u-email-name', name: 'emailname@gmail.com', email: 'emailname@gmail.com', created_at: ago(25) });
  const result = await runReleaseCheck();
  expect(nudgesFor('u-named')).toEqual([]);
  expect(nudgesFor('u-test')).toEqual([]);
  expect(nudgesFor('u-old')).toEqual([]);
  expect(nudgesFor(IDS.admin)).toEqual([]);
  expect(nudgesFor('u-email-name')).toEqual(['onboarding_parent_1']);
  expect(result.nudged).toEqual({ parent: 2, host: 0 });
});

test('N3: a host who left the application as a draft gets the host reminders, and stops once they submit', async () => {
  db.insert('users', { id: 'u-draft', name: 'Dev Patel', email: 'dev@gmail.com', created_at: ago(30) });
  db.insert('sitter_profiles', { id: 'sp-draft', user_id: 'u-draft', status: 'draft', created_at: ago(25) });
  await runReleaseCheck();
  expect(nudgesFor('u-draft')).toEqual(['onboarding_host_1']);

  db.one('sitter_profiles', { id: 'sp-draft' }).status = 'pending';
  db.one('sitter_profiles', { id: 'sp-draft' }).created_at = ago(49);
  db.rows('notifications', { user_id: 'u-draft' }).forEach(n => { n.sent_at = ago(24); });
  await runReleaseCheck();
  expect(nudgesFor('u-draft')).toEqual(['onboarding_host_1']);
});

test('N4: hosts and parents get different copy, all from hello@fursday.in templates', () => {
  const host = NUDGE.onboarding_host_3('Dev Patel');
  expect(host.subject).toMatch(/money and the pet cuddles/);
  expect(host.points.flat().join(' ')).toMatch(/Founding Host/);
  expect(NUDGE.onboarding_parent_2('a@b.com').points.flat().join(' ')).toMatch(/Rs\.100 off your first booking/);
  expect(NUDGE.onboarding_parent_1('a@b.com').title).toBe('Hi there, your Fursday account is almost ready');
  expect(Object.keys(NUDGE)).toHaveLength(6);
});
