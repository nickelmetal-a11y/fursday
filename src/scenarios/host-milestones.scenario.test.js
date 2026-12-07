// Host milestones (migration 051): the hourly job awards badges and locked bonuses, a bonus
// unlocks once Rs.500 of completed bookings are done, expires if it is not unlocked in
// time, and is paid by hand from Admin -> Payouts. Only real, undisputed business counts.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import { runReleaseCheck } from '../paymentsClient';
import HostJourney from '../HostJourney';
import AdminPayouts from '../AdminPayouts';
import { LADDER as SERVER_LADDER } from '../../api/payments/_milestones';
import { LADDER, UNLOCK_RS, EXPIRY_DAYS, badgeScore, cardBadges, businessPaise, bonusBalance } from '../hostMilestones';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const DAY = 24 * 3600e3;
const HOST = { user: 'u-asha', id: 'sp-asha' };
const rows = (key) => db.rows('host_milestones', { sitter_id: HOST.id }).filter(m => !key || m.key === key);
const host = () => db.one('sitter_profiles', { id: HOST.id });
const noticesFor = (userId, type) => db.rows('notifications', { user_id: userId, type });

let n = 0;
function job(rupees, extra = {}) {
  return db.insert('bookings', {
    id: 'bk-asha-' + (++n), booking_ref: 'FUR-A' + n, sitter_id: HOST.id, pet_parent_id: IDS.ananya, service_type: 'walk30',
    status: 'completed', payment_status: 'paid', payout_status: 'ready', sitter_payout_paise: rupees * 100, gross_amount_paise: rupees * 100, ...extra,
  });
}

beforeEach(() => {
  n = 0;
  db.reset(buildSeed());
  db.insert('users', { id: HOST.user, name: 'Asha Nair', email: 'asha@gmail.com', phone: '9877700001', city_id: IDS.gurgaon });
  db.insert('sitter_profiles', { id: HOST.id, user_id: HOST.user, city_id: IDS.gurgaon, status: 'active', avg_rating: 5, review_count: 0, badges: [] });
  db.signInAs(IDS.admin);
});

describe('profile complete', () => {
  test('H1: approved with a verified phone earns the badge and a locked Rs.50 bonus, once', async () => {
    await runReleaseCheck();
    expect(rows()).toEqual([]);

    db.one('users', { id: HOST.user }).phone_verified_at = new Date().toISOString();
    const result = await runReleaseCheck();
    expect(result.milestones.awarded).toBeGreaterThanOrEqual(1);
    const [m] = rows('profile_complete');
    expect(m).toMatchObject({ credit_paise: 5000, credit_status: 'locked', user_id: HOST.user });
    expect(new Date(m.expires_at).getTime() - Date.now()).toBeGreaterThan((EXPIRY_DAYS - 1) * DAY);
    expect(host().badges).toContain('profile_complete');
    expect(noticesFor(HOST.user, 'milestone_reached')).toHaveLength(1);

    await runReleaseCheck();
    expect(rows('profile_complete')).toHaveLength(1);
    expect(noticesFor(HOST.user, 'milestone_reached')).toHaveLength(1);
  });

  test('H1b: a host who is not approved earns nothing', async () => {
    db.one('users', { id: HOST.user }).phone_verified_at = new Date().toISOString();
    db.one('sitter_profiles', { id: HOST.id }).status = 'pending';
    await runReleaseCheck();
    expect(rows()).toEqual([]);
  });
});

describe('business and the bonus unlock', () => {
  beforeEach(async () => {
    db.one('users', { id: HOST.user }).phone_verified_at = new Date().toISOString();
    await runReleaseCheck();
  });

  test('H2: the bonus stays locked below Rs.500 and unlocks at Rs.500, with the Rising host badge', async () => {
    job(300);
    await runReleaseCheck();
    expect(rows('first_job')).toHaveLength(1);
    expect(host().badges).toEqual(expect.arrayContaining(['first_job']));
    expect(rows('profile_complete')[0].credit_status).toBe('locked');
    expect(rows('business_500')).toHaveLength(0);

    job(250);
    await runReleaseCheck();
    expect(rows('profile_complete')[0]).toMatchObject({ credit_status: 'unlocked', expires_at: null });
    expect(rows('business_500')).toHaveLength(1);
    expect(host().badges).toEqual(expect.arrayContaining(['rising_host']));
    expect(noticesFor(HOST.user, 'bonus_unlocked')).toHaveLength(1);

    await runReleaseCheck();
    expect(noticesFor(HOST.user, 'bonus_unlocked')).toHaveLength(1);
  });

  test('H3: a locked bonus that is not unlocked in time expires, and the badge stays', async () => {
    rows('profile_complete')[0].expires_at = new Date(Date.now() - DAY).toISOString();
    await runReleaseCheck();
    expect(rows('profile_complete')[0].credit_status).toBe('expired');
    expect(noticesFor(HOST.user, 'bonus_expired')).toHaveLength(1);
    expect(host().badges).toContain('profile_complete');
  });

  test('H4: tips, cancelled jobs, disputed payouts, meet and greets and unpaid payouts do not count', async () => {
    job(500, { tip_paise: 20000, sitter_payout_paise: 60000 });
    job(900, { status: 'cancelled' });
    const disputed = job(900, { payout_status: 'disputed' });
    db.insert('disputes', { id: 'd-open', booking_id: disputed.id, status: 'open' });
    job(900, { service_type: 'meet_greet' });
    job(900, { payout_status: 'on_hold', payout_release_at: new Date(Date.now() + 5 * DAY).toISOString() });
    await runReleaseCheck();
    expect(rows('business_500')).toHaveLength(0);
    expect(rows('profile_complete')[0].credit_status).toBe('locked');

    job(150);
    await runReleaseCheck();
    expect(rows('business_500')).toHaveLength(1);
  });

  test('H5: Rs.2,000 earns Regular host and a Rs.50 bonus that is already unlocked', async () => {
    job(2100);
    await runReleaseCheck();
    expect(rows('business_2000')[0]).toMatchObject({ credit_paise: 5000, credit_status: 'unlocked' });
    expect(host().badges).toEqual(expect.arrayContaining(['rising_host', 'regular_host']));
    expect(rows('business_7000')).toHaveLength(0);
  });

  test('H6: Trusted host needs Rs.7,000 and a clean record: no open dispute, and a good rating once reviewed', async () => {
    job(7100);
    db.insert('disputes', { id: 'd-asha', booking_id: 'bk-asha-1', reported_user_id: HOST.user, status: 'open' });
    await runReleaseCheck();
    expect(rows('business_7000')).toHaveLength(0);

    db.one('disputes', { id: 'd-asha' }).status = 'resolved';
    Object.assign(host(), { review_count: 4, avg_rating: 4.0 });
    await runReleaseCheck();
    expect(rows('business_7000')).toHaveLength(0);

    host().avg_rating = 4.6;
    await runReleaseCheck();
    expect(rows('business_7000')[0]).toMatchObject({ credit_paise: 10000, credit_status: 'unlocked' });
    expect(host().badges).toContain('trusted_host');
  });

  test('H7: a first 5-star review earns Loved by pets', async () => {
    db.insert('reviews', { id: 'rv-1', sitter_id: HOST.id, reviewer_id: IDS.ananya, rating: 4 });
    await runReleaseCheck();
    expect(rows('loved_by_pets')).toHaveLength(0);
    db.insert('reviews', { id: 'rv-2', sitter_id: HOST.id, reviewer_id: IDS.rohit, rating: 5 });
    await runReleaseCheck();
    expect(rows('loved_by_pets')).toHaveLength(1);
    expect(host().badges).toContain('loved_by_pets');
  });

  test('H8: a Star host at Rs.15,000 earns Rs.150 and tells the admins to feature them', async () => {
    job(15500);
    await runReleaseCheck();
    expect(rows('business_15000')[0]).toMatchObject({ credit_paise: 15000, credit_status: 'unlocked' });
    expect(noticesFor(IDS.admin, 'milestone_reached').map(x => x.title)).toEqual(['Star host: Asha Nair']);
  });
});

describe('the host and the admin see it', () => {
  test('H9: the host sees the locked bonus, progress and the badge ladder', async () => {
    db.one('users', { id: HOST.user }).phone_verified_at = new Date().toISOString();
    job(300);
    await runReleaseCheck();
    db.signInAs(HOST.user);
    render(<HostJourney />);
    expect(await screen.findByText('Your journey')).toBeInTheDocument();
    expect(screen.getByText('Rs.300 of bookings done through Fursday')).toBeInTheDocument();
    expect(screen.getByText('Rs.50 bonus locked')).toBeInTheDocument();
    expect(screen.getByText(/Do Rs\.200 more of bookings to reach Rs\.500/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Rs.50 bonus locked' })).toHaveAttribute('aria-valuenow', '300');
    expect(screen.getByText('Trusted host')).toBeInTheDocument();
    expect(screen.getByText(/Next: Rising host at Rs\.500/)).toBeInTheDocument();
  });

  test('H9b: the journey shows nothing for a parent or before the migration', async () => {
    db.signInAs(IDS.ananya);
    const { container } = render(<HostJourney />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  test('H10: an unlocked bonus appears in Admin Payouts and Mark bonus paid closes it and tells the host', async () => {
    db.one('users', { id: HOST.user }).phone_verified_at = new Date().toISOString();
    job(600);
    await runReleaseCheck();
    await runReleaseCheck();
    expect(rows('profile_complete')[0].credit_status).toBe('unlocked');

    render(<AdminPayouts bookings={db.table('bookings')} sitters={db.table('sitter_profiles').map(sp => ({ ...sp, users: db.one('users', { id: sp.user_id }) }))} showMsg={jest.fn()} onChanged={jest.fn()} />);
    const list = await screen.findByRole('region', { name: 'Bonuses to pay' });
    expect(list).toHaveTextContent('Asha');
    fireEvent.click(screen.getByRole('button', { name: 'Mark bonus paid' }));
    await waitFor(() => expect(rows('profile_complete')[0].credit_status).toBe('paid'));
    expect(rows('profile_complete')[0].paid_at).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Bonuses to pay' })).toBeNull());
    await waitFor(() => expect(noticesFor(HOST.user, 'bonus_paid')).toHaveLength(1));
  });
});

describe('rules shared with the server', () => {
  test('H11: the app ladder matches the server ladder step by step', () => {
    expect(LADDER.map(s => s.key)).toEqual(SERVER_LADDER.map(s => s.key));
    SERVER_LADDER.forEach((server) => {
      const app = LADDER.find(s => s.key === server.key);
      expect(app.badge).toBe(server.badge);
      expect(app.creditRs || 0).toBe((server.creditPaise || 0) / 100);
      if (server.businessPaise) expect(app.businessRs).toBe(server.businessPaise / 100);
      if (server.unlock) expect(app.businessRs).toBe(UNLOCK_RS);
    });
  });

  test('H12: helpers: business, balances, card badges and ranking', () => {
    expect(businessPaise([
      { status: 'completed', payout_status: 'paid', sitter_payout_paise: 50000, tip_paise: 10000 },
      { status: 'completed', payout_status: 'on_hold', sitter_payout_paise: 90000 },
      { status: 'cancelled', payout_status: 'ready', sitter_payout_paise: 90000 },
    ])).toBe(40000);
    expect(bonusBalance([{ credit_status: 'locked', credit_paise: 5000 }, { credit_status: 'unlocked', credit_paise: 10000 }, { credit_status: 'paid', credit_paise: 5000 }]))
      .toEqual({ locked: 50, unlocked: 100, paid: 50, expired: 0 });
    expect(cardBadges(['profile_complete', 'regular_host', 'trusted_host', 'loved_by_pets', 'first_job'])).toEqual(['trusted_host', 'loved_by_pets', 'profile_complete']);
    expect(badgeScore(['trusted_host']) > badgeScore(['profile_complete'])).toBe(true);
    expect(badgeScore([])).toBe(0);
  });
});
