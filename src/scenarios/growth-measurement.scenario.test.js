// Growth measurement: link tags, the signup question, the team flag, the Admin funnel and the host family link.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import { getGrowthReport, setTeamAccount, getHostFamilies, runReleaseCheck, setGrowthSpend } from '../paymentsClient';
import { captureLanding, trackEvent, storedSource, cleanTag } from '../growth';
import FirstLoginPrompt from '../FirstLoginPrompt';
import PickReason from '../ui/PickReason';
import { readout, wilson, HYPOTHESES } from '../growthTargets';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const HOUR = 3600e3, DAY = 24 * HOUR;
const ago = (ms) => new Date(Date.now() - ms).toISOString();

beforeEach(() => {
  db.reset(buildSeed());
  db.table('bookings').splice(0);
  localStorage.clear(); sessionStorage.clear();
});

describe('link tags', () => {
  test('G1: the first ?src= tag is kept and cleaned, later ones do not replace it, one landing per visit', () => {
    captureLanding('?src=WA-DLF Phase3!');
    expect(storedSource()).toBe('wa-dlfphase3');
    captureLanding('?src=instagram-reel');
    expect(storedSource()).toBe('wa-dlfphase3');
    return waitFor(() => expect(db.rows('app_events', { name: 'landing' })).toHaveLength(1)).then(() => {
      expect(db.rows('app_events')[0].src).toBe('wa-dlfphase3');
      expect(cleanTag('x'.repeat(90))).toHaveLength(60);
    });
  });

  test('G2: a person who finishes signup gets the tag and the answer saved, once', async () => {
    db.insert('users', { id: 'u-new', name: 'new@gmail.com', email: 'new@gmail.com' });
    db.signInAs('u-new');
    captureLanding('?src=wa-society-a');
    const onDone = jest.fn();
    render(<FirstLoginPrompt user={{ id: 'u-new', email: 'new@gmail.com' }} onDone={onDone} />);
    fireEvent.change(document.querySelector('#fl-name'), { target: { value: 'Kavya Rao' } });
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp group' }));
    fireEvent.click(screen.getByRole('button', { name: /get started|start/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const row = db.one('users', { id: 'u-new' });
    expect(row.signup_source).toBe('wa-society-a');
    expect(row.heard_from).toBe('whatsapp');

    localStorage.setItem('fursday_src', 'something-else');
    await require('../growth').saveSignupSource('google');
    expect(db.one('users', { id: 'u-new' }).signup_source).toBe('wa-society-a');
    expect(db.one('users', { id: 'u-new' }).heard_from).toBe('whatsapp');
  });

  test('G3: the signup question is optional', async () => {
    db.insert('users', { id: 'u-new', name: 'new@gmail.com', email: 'new@gmail.com' });
    db.signInAs('u-new');
    const onDone = jest.fn();
    render(<FirstLoginPrompt user={{ id: 'u-new', email: 'new@gmail.com' }} onDone={onDone} />);
    fireEvent.change(document.querySelector('#fl-name'), { target: { value: 'Kavya Rao' } });
    fireEvent.click(screen.getByRole('button', { name: /get started|start/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.one('users', { id: 'u-new' }).heard_from).toBeUndefined();
  });
});

describe('why this host', () => {
  test('G4: one tap records the reason and is not asked again', async () => {
    db.signInAs(IDS.ananya);
    const { unmount } = render(<PickReason sitterId={IDS.priya} sitterName="Priya" bookingRef="FUR-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reviews' }));
    await waitFor(() => expect(db.rows('app_events', { name: 'pick_reason' })).toHaveLength(1));
    expect(db.rows('app_events', { name: 'pick_reason' })[0].meta.reason).toBe('reviews');
    expect(screen.getByRole('status')).toBeTruthy();
    unmount();
    render(<PickReason sitterId={IDS.priya} sitterName="Priya" bookingRef="FUR-2" />);
    await new Promise(r => setTimeout(r, 30));
    expect(screen.queryByRole('button', { name: 'Reviews' })).toBeNull();
  });
});

describe('Admin growth report', () => {
  beforeEach(() => {
    db.signInAs(IDS.admin);
    db.one('users', { id: IDS.ananya }).created_at = ago(2 * DAY);
    db.one('users', { id: IDS.ananya }).signup_source = 'wa-society-a';
    db.one('users', { id: IDS.rohit }).created_at = ago(2 * DAY);
    db.one('users', { id: IDS.rohit }).signup_source = 'wa-society-a';
    db.one('users', { id: IDS.meera }).created_at = ago(2 * DAY);
    db.insert('users', { id: 'u-family', name: 'Aunty', email: 'aunty@gmail.com', created_at: ago(2 * DAY), is_team: true });
  });
  const booking = (id, who, extra) => db.insert('bookings', { id, booking_ref: id, pet_parent_id: who, sitter_id: IDS.priya, service_type: 'walk30', status: 'pending', payment_status: 'unpaid', created_at: ago(DAY), ...extra });

  test('G5: the funnel counts each step, leaves the team out, and reads host reply time', async () => {
    booking('b1', IDS.ananya, { razorpay_order_id: 'o1', payment_status: 'held', status: 'confirmed' });
    booking('b2', IDS.rohit);
    booking('b3', 'u-family', { razorpay_order_id: 'o3', payment_status: 'held', status: 'confirmed' });
    booking('b4', IDS.meera, { created_at: ago(3 * DAY) });
    db.insert('notifications', { user_id: IDS.ananya, type: 'booking_accepted', booking_id: 'b1', sent_at: new Date(Date.now() - DAY + 30 * 60000).toISOString() });
    ['s1', 's2', 's3'].forEach(s => db.insert('app_events', { name: 'landing', session_id: s, src: 'wa-society-a', created_at: ago(HOUR) }));
    ['s1', 's2'].forEach(s => db.insert('app_events', { name: 'profile_view', session_id: s, sitter_id: IDS.priya, created_at: ago(HOUR) }));
    db.insert('app_events', { name: 'profile_view', session_id: 's9', user_id: 'u-family', created_at: ago(HOUR) });
    db.insert('app_events', { name: 'pick_reason', session_id: 's1', user_id: IDS.ananya, meta: { reason: 'price' }, created_at: ago(HOUR) });

    const r = await getGrowthReport(30);
    expect(r.funnel).toEqual({ landed: 3, profile_viewed: 2, requested: 3, checkout: 1, paid: 1, accepted: 1 });
    expect(r.reply.n).toBe(1);
    expect(r.reply.median_min).toBe(30);
    expect(r.reply.due_2h).toBe(3);
    expect(r.reply.within_2h).toBe(1);
    expect(r.reply.within_2h_pct).toBe(33);
    expect(r.reply.waiting_over_24h).toBe(2);
    expect(r.picks).toEqual({ price: 1 });
    const tagged = r.sources.find(x => x.src === 'wa-society-a');
    expect(tagged).toMatchObject({ landings: 3, signups: 2, requested: 2, paid: 1 });
    expect(r.team.map(t => t.name)).toEqual(expect.arrayContaining(['Aunty', 'Fursday Admin']));
    expect(r.team.find(t => t.name === 'Fursday Admin').locked).toBe(true);
    expect(r.team.find(t => t.name === 'Aunty').locked).toBe(false);
  });

  test('G6: an admin marks and unmarks a team account, and nobody else can', async () => {
    booking('b1', IDS.rohit);
    expect((await getGrowthReport(30)).funnel.requested).toBe(1);
    await setTeamAccount(IDS.rohit, true);
    expect(db.one('users', { id: IDS.rohit }).is_team).toBe(true);
    expect((await getGrowthReport(30)).funnel.requested).toBe(0);
    expect(db.rows('admin_audit_logs', { action: 'mark_team_account' })).toHaveLength(1);
    await setTeamAccount(IDS.rohit, false);
    expect((await getGrowthReport(30)).funnel.requested).toBe(1);

    db.signInAs(IDS.ananya);
    await expect(setTeamAccount(IDS.rohit, true)).rejects.toThrow();
    await expect(getGrowthReport(30)).rejects.toThrow();
  });

});

describe('host family link', () => {
  test('G8: a host counts the families who signed up through their link and booked them', async () => {
    db.one('sitter_profiles', { id: IDS.priya }).share_slug = 'priya-sector-56-a1b2c3';
    const tag = 'host-priya-sector-56-a1b2c3';
    db.one('users', { id: IDS.ananya }).signup_source = tag;
    db.one('users', { id: IDS.rohit }).signup_source = tag;
    db.one('users', { id: IDS.meera }).signup_source = 'someone-else';
    db.insert('bookings', { id: 'f1', booking_ref: 'f1', pet_parent_id: IDS.ananya, sitter_id: IDS.priya, status: 'completed', created_at: ago(DAY) });
    db.insert('bookings', { id: 'f2', booking_ref: 'f2', pet_parent_id: IDS.meera, sitter_id: IDS.priya, status: 'completed', created_at: ago(DAY) });
    db.signInAs(IDS.priyaUser);
    expect(await getHostFamilies()).toMatchObject({ tag, joined: 2, booked: 1, completed: 1 });

    db.signInAs(IDS.ananya);
    await expect(getHostFamilies()).rejects.toThrow();
  });
});

describe('rebook nudge', () => {
  const finished = (id, extra) => db.insert('bookings', {
    id, booking_ref: id, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno, service_type: 'walk30', time_slot: '07:00 AM',
    status: 'completed', created_at: ago(9 * DAY), booking_date: new Date(Date.now() - 7.5 * DAY).toISOString().slice(0, 10), ...extra,
  });
  const base = new Date();
  const istNoon = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()) + (12 - 5.5) * HOUR;
  const at = (ms) => jest.spyOn(Date, 'now').mockReturnValue(ms);
  afterEach(() => jest.restoreAllMocks());
  const nudges = () => db.rows('notifications', { user_id: IDS.ananya }).filter(n => n.type === 'rebook_nudge');

  test('G9: a week after a finished booking the parent is asked once, by the pet\'s name', async () => {
    db.signInAs(IDS.admin);
    const dayMs = istNoon;
    db.one('users', { id: IDS.ananya }).email = 'ananya@gmail.com';
    finished('r1', { booking_date: new Date(dayMs - 7.5 * DAY).toISOString().slice(0, 10) });
    at(dayMs);
    const r = await runReleaseCheck();
    expect(r.rebook.sent).toBe(1);
    expect(nudges()[0].title).toBe('Book Priya again?');
    expect(nudges()[0].body).toMatch(/another walk for Bruno with Priya/);
    expect(nudges()[0].booking_id).toBe('r1');
    await runReleaseCheck();
    expect(nudges()).toHaveLength(1);
  });

  test('G10: no nudge when they already booked again, the host is paused, it is too soon, or they are team', async () => {
    db.signInAs(IDS.admin);
    const dayMs = istNoon;
    at(dayMs);
    db.one('users', { id: IDS.ananya }).email = 'ananya@gmail.com';
    const date = new Date(dayMs - 7.5 * DAY).toISOString().slice(0, 10);
    finished('r1', { booking_date: date });
    db.insert('bookings', { id: 'again', booking_ref: 'again', pet_parent_id: IDS.ananya, sitter_id: IDS.priya, status: 'pending', created_at: ago(DAY) });
    await runReleaseCheck();
    expect(nudges()).toHaveLength(0);

    db.table('bookings').splice(0);
    finished('r2', { booking_date: date });
    db.one('sitter_profiles', { id: IDS.priya }).is_paused = true;
    await runReleaseCheck();
    expect(nudges()).toHaveLength(0);

    db.one('sitter_profiles', { id: IDS.priya }).is_paused = false;
    db.one('bookings', { id: 'r2' }).booking_date = new Date(dayMs - 3 * DAY).toISOString().slice(0, 10);
    await runReleaseCheck();
    expect(nudges()).toHaveLength(0);

    db.one('bookings', { id: 'r2' }).booking_date = date;
    db.one('users', { id: IDS.ananya }).is_team = true;
    await runReleaseCheck();
    expect(nudges()).toHaveLength(0);
  });
});

describe('pass and kill readings', () => {
  test('G11: a small sample reads as a range and only gets a verdict when the whole range is past a line', () => {
    const h = { id: 'H', metric: () => ({ num: 6, den: 20 }), passAt: 30, killAt: 10 };
    expect(readout(h, {})).toMatchObject({ verdict: 'Keep testing' });
    expect(readout(h, {}).text).toMatch(/likely \d+–\d+%/);
    expect(readout({ ...h, metric: () => ({ num: 190, den: 400 }) }, {}).verdict).toBe('Pass');
    expect(readout({ ...h, metric: () => ({ num: 1, den: 400 }) }, {}).verdict).toBe('Kill');
    expect(readout({ ...h, metric: () => ({ num: 0, den: 0 }) }, {}).verdict).toBe('No data');
    expect(readout({ type: 'manual' }, {}).verdict).toBe('Manual');
    expect(readout({ type: 'untestable' }, {}).verdict).toBe("Can't test yet");
    const w = wilson(6, 20);
    expect(Math.round(w.low * 100)).toBe(15);
    expect(Math.round(w.high * 100)).toBe(52);
  });
});

describe('pass and kill lines H1 to H13', () => {
  const h = (id) => HYPOTHESES.find(x => x.id === id);
  const base = {
    funnel: { paid: 0, checkout: 0 }, reply: { within_2h: 0, due_2h: 0, accepted: 0, answered: 0 }, sources: [],
    measures: { boarding: { requested: 0, paid: 0, parents: 0 }, walk: { requested: 0, paid: 0, parents: 0 }, cluster: { hosts: 0 }, host_link_hosts: 0,
      rebook30: { eligible: 0, rebooked: 0 }, leakage: { pairs: 0, leaked: 0 }, keep_per_400: { n: 0, rupees: null }, verified_lift: { views_v: 0, views_n: 0, req_v: 0, req_n: 0 } },
  };
  const rep = (over) => ({ ...base, ...over, measures: { ...base.measures, ...(over.measures || {}) } });

  test('G14: all thirteen lines are listed, the survey and unbuilt ones show no verdict', () => {
    expect(HYPOTHESES.map(x => x.id)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9', 'H10', 'H11', 'H12', 'H13']);
    expect(readout(h('H1'), base).verdict).toBe('Manual');
    expect(readout(h('H8'), base).verdict).toBe('Manual');
    expect(readout(h('H11'), base).verdict).toBe("Can't test yet");
  });

  test('G15: counts pass at the line and kill below the kill line (H2, H5, H6)', () => {
    expect(readout(h('H2'), rep({ measures: { boarding: { parents: 20 } } })).verdict).toBe('Pass');
    expect(readout(h('H2'), rep({ measures: { boarding: { parents: 4 } } })).verdict).toBe('Kill');
    expect(readout(h('H2'), rep({ measures: { boarding: { parents: 9 } } })).verdict).toBe('Keep testing');
    expect(readout(h('H5'), rep({ measures: { cluster: { hosts: 3, area: 'DLF Phase 3', live: 5 } } })).verdict).toBe('Kill');
    expect(readout(h('H6'), rep({ measures: { host_link_hosts: 0 } })).verdict).toBe('Kill');
    expect(readout(h('H6'), rep({ measures: { host_link_hosts: 3 } })).verdict).toBe('Pass');
  });

  test('G16: boarding against walks needs the whole range past the line (H3)', () => {
    const big = rep({ measures: { boarding: { requested: 200, paid: 120 }, walk: { requested: 400, paid: 80 } } });
    expect(readout(h('H3'), big).verdict).toBe('Pass');
    const worse = rep({ measures: { boarding: { requested: 200, paid: 10 }, walk: { requested: 200, paid: 120 } } });
    expect(readout(h('H3'), worse).verdict).toBe('Kill');
    const small = rep({ measures: { boarding: { requested: 5, paid: 3 }, walk: { requested: 10, paid: 2 } } });
    expect(readout(h('H3'), small).verdict).toBe('Keep testing');
  });

  test('G17: speed needs 80% in 2h and 70% accepted to pass (H7); lower leakage is better (H10)', () => {
    const fast = { within_2h: 90, due_2h: 100, accepted: 80, answered: 100 };
    expect(readout(h('H7'), rep({ reply: fast })).verdict).toBe('Pass');
    expect(readout(h('H7'), rep({ reply: { ...fast, accepted: 30 } })).verdict).toBe('Keep testing');
    expect(readout(h('H7'), rep({ reply: { within_2h: 20, due_2h: 100, accepted: 10, answered: 20 } })).verdict).toBe('Kill');
    expect(readout(h('H10'), rep({ measures: { leakage: { pairs: 200, leaked: 10 } } })).verdict).toBe('Pass');
    expect(readout(h('H10'), rep({ measures: { leakage: { pairs: 200, leaked: 100 } } })).verdict).toBe('Kill');
  });

  test('G18: margin needs 10 bookings (H12); cost per family reads the spend entered (H13)', () => {
    expect(readout(h('H12'), rep({ measures: { keep_per_400: { n: 3, rupees: 80 } } })).verdict).toBe('Keep testing');
    expect(readout(h('H12'), rep({ measures: { keep_per_400: { n: 30, rupees: 55 } } })).verdict).toBe('Pass');
    expect(readout(h('H12'), rep({ measures: { keep_per_400: { n: 30, rupees: -5 } } })).verdict).toBe('Kill');
    expect(readout(h('H13'), rep({})).verdict).toBe('No data');
    expect(readout(h('H13'), rep({ sources: [{ src: 'a', spend: 4000, paid: 10 }] })).verdict).toBe('Pass');
    expect(readout(h('H13'), rep({ sources: [{ src: 'a', spend: 4000, paid: 2 }] })).verdict).toBe('Kill');
    expect(readout(h('H13'), rep({ sources: [{ src: 'a', spend: 4000, paid: 0 }] })).verdict).toBe('Keep testing');
  });

  test('G19: the report carries the new numbers, and an admin can enter spend per tag', async () => {
    db.signInAs(IDS.admin);
    db.one('users', { id: IDS.ananya }).created_at = ago(DAY);
    db.one('users', { id: IDS.ananya }).signup_source = 'flyer-park';
    db.insert('bookings', { id: 'k1', booking_ref: 'k1', pet_parent_id: IDS.ananya, sitter_id: IDS.priya, service_type: 'boarding', status: 'confirmed', payment_status: 'held', razorpay_order_id: 'o', created_at: ago(HOUR) });
    db.insert('bookings', { id: 'k2', booking_ref: 'k2', pet_parent_id: IDS.ananya, sitter_id: IDS.priya, service_type: 'walk30', status: 'pending', payment_status: 'unpaid', created_at: ago(HOUR) });
    await setGrowthSpend('flyer-park', 800);
    const r = await getGrowthReport(30);
    expect(r.measures.boarding).toEqual({ requested: 1, paid: 1, parents: 1 });
    expect(r.measures.walk).toEqual({ requested: 1, paid: 0, parents: 0 });
    expect(r.sources.find(x => x.src === 'flyer-park')).toMatchObject({ spend: 800, paid: 1 });
    await setGrowthSpend('flyer-park', 0);
    expect((await getGrowthReport(30)).sources.find(x => x.src === 'flyer-park').spend).toBe(0);
  });
});

describe('screens', () => {
  const AdminGrowth = require('../AdminGrowth').default;
  const BringFamilies = require('../ui/BringFamilies').default;

  test('G12: the Admin Growth page shows the funnel, the sources and lets an admin add a team account', async () => {
    db.signInAs(IDS.admin);
    db.one('users', { id: IDS.rohit }).created_at = ago(DAY);
    db.one('users', { id: IDS.rohit }).signup_source = 'flyer-park';
    db.insert('bookings', { id: 'x1', booking_ref: 'x1', pet_parent_id: IDS.rohit, sitter_id: IDS.priya, status: 'pending', payment_status: 'unpaid', created_at: ago(HOUR) });
    const users = db.rows('users').map(u => ({ id: u.id, name: u.name }));
    render(<AdminGrowth users={users} showMsg={() => {}} />);
    expect(await screen.findByText('Sent a booking request')).toBeTruthy();
    expect(screen.getByText('flyer-park')).toBeTruthy();
    expect(screen.getByText(/Fewer than 100 people/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Find a person to leave out'), { target: { value: 'Rohit' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Leave out of the numbers' }));
    await waitFor(() => expect(db.one('users', { id: IDS.rohit }).is_team).toBe(true));
    await waitFor(() => expect(screen.queryByText('flyer-park')).toBeNull());
  });

  test('G13: a host sees their own tagged link and the families it brought', async () => {
    db.one('sitter_profiles', { id: IDS.priya }).share_slug = 'priya-sector-56-a1b2c3';
    db.one('users', { id: IDS.ananya }).signup_source = 'host-priya-sector-56-a1b2c3';
    db.signInAs(IDS.priyaUser);
    render(<BringFamilies profile={{ id: IDS.priya, share_slug: 'priya-sector-56-a1b2c3', users: { name: 'Priya' } }} />);
    expect(await screen.findByText('https://app.fursday.in/s/priya-sector-56-a1b2c3?src=host-priya-sector-56-a1b2c3')).toBeTruthy();
    expect(await screen.findByText('1 joined · 0 booked · 0 completed')).toBeTruthy();
  });
});
