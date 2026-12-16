// Markup pricing (migration 062, Admin -> Settings -> Markup pricing): the host keeps the price they set,
// the parent pays it plus Fursday's service fee. The switch is app_settings.markup_pricing; off keeps the old
// rule (commission taken out of the host's price). The fake database mirrors the 062 trigger.
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { payments, simulatePayment, cancelBooking } from '../testing/fakePayments';
import { buildSeed, IDS } from '../testing/seed';
import BookingFlow from '../BookingFlow';
import SitterDashboard from '../SitterDashboard';
import SitterEarningsDashboard from '../SitterEarningsDashboard';
import ReceiptModal from '../ReceiptModal';
import AdminSettings from '../AdminSettings';
import { toSitterCard } from '../sitterCard';
import { ledgerFor } from '../moneyLedger';
import { sitterNetPaise } from '../adminInsights';
import {
  feeRupees, feePaise, feePctOf, parentRupees, parentPaise, hostShareOfTotal, hostPricePaise,
  loadServiceFeeModel, refreshServiceFeeModel, resetServiceFeeModel, serviceFeeOn, markupOn,
} from '../serviceFee';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const DAY = 24 * 3600 * 1000;
const isoDate = (offsetMs) => new Date(Date.now() + offsetMs).toISOString().split('T')[0];
const PRIYA = { id: IDS.priya, name: 'Priya Kapoor', area: 'Gurgaon' };
const markup = (value = 'on') => {
  const row = db.one('app_settings', { key: 'markup_pricing' });
  if (row) row.value = value; else db.insert('app_settings', { key: 'markup_pricing', value });
  resetServiceFeeModel();
};

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
  payments.reset();
  resetServiceFeeModel();
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  db.one('users', { id: IDS.ananya }).email = 'fursday.test.ananya@example.com';
  window.alert = jest.fn();
  window.confirm = jest.fn(() => true);
});

function addBooking(id, extra) {
  return db.insert('bookings', {
    id, booking_ref: 'FUR-' + id.toUpperCase(), city_id: IDS.gurgaon, pet_parent_id: IDS.ananya, sitter_id: IDS.priya, pet_id: IDS.bruno,
    service_type: 'walk30', time_slot: '07:00 AM', gross_amount_paise: 46000, sitter_payout_paise: 40000, commission_pct: 0, service_fee_pct: 15,
    status: 'pending', booking_date: isoDate(6 * DAY), ...extra,
  });
}

async function walkToReview() {
  fireEvent.click(screen.getByText('Request a walker'));
  fireEvent.click(screen.getByText('Continue →'));
  await screen.findByText('Pick a time');
  await new Promise(r => setTimeout(r, 30));
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const tileFor = (date) => screen.getAllByText(String(date.getDate()))[0].closest('[role="button"]');
  while (tileFor(d).getAttribute('aria-disabled') === 'true') d.setDate(d.getDate() + 1);
  fireEvent.click(tileFor(d));
  fireEvent.click(screen.getByText('7:00 AM'));
  fireEvent.click(screen.getByText('Continue →'));
  fireEvent.click(await screen.findByText('Bruno'));
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('Continue →'));
  await screen.findByText('Review booking');
}

describe('The rules', () => {
  test('X1: the fee is whole rupees and the server rounds the same way', () => {
    expect(feeRupees(400, 15)).toBe(60);
    expect(feeRupees(349, 15)).toBe(52);
    expect(feeRupees(333, 15)).toBe(50);
    expect(feeRupees(400, 0)).toBe(0);
    expect(feePaise(34900, 15)).toBe(5200);
    for (const rs of [199, 249, 349, 399, 449, 649, 849, 1000, 1337]) {
      for (const pct of [0, 5, 15]) expect(feePaise(rs * 100, pct)).toBe(feeRupees(rs, pct) * 100);
    }
  });

  test('X2: a parent sees host price plus fee only when the switch is on; a Founding host\'s parents pay less', () => {
    const standard = { is_founding_sitter: false };
    const tier2 = { is_founding_sitter: true, founding_pct: 5, founding_until: new Date(Date.now() + 30 * DAY).toISOString() };
    const tier1 = { is_founding_sitter: true, founding_pct: 0, founding_until: new Date(Date.now() + 30 * DAY).toISOString() };
    const ended = { is_founding_sitter: true, founding_pct: 0, founding_until: new Date(Date.now() - DAY).toISOString() };
    expect(parentRupees(1000, standard, true)).toBe(1150);
    expect(parentRupees(1000, standard, false)).toBe(1000);
    expect(parentRupees(1000, tier2, true)).toBe(1050);
    expect(parentRupees(1000, tier1, true)).toBe(1000);
    expect(parentRupees(1000, ended, true)).toBe(1150);
    expect(parentPaise(100000, standard, true)).toBe(115000);
    expect(feePctOf(tier2)).toBe(5);
  });

  test('X3: a host\'s view of an all-in budget gives back the part that is theirs', () => {
    expect(hostShareOfTotal(1150, { is_founding_sitter: false }, true)).toBe(1000);
    expect(hostShareOfTotal(1150, { is_founding_sitter: false }, false)).toBe(1150);
    expect(hostPricePaise({ service_fee_pct: 15, sitter_payout_paise: 40000, gross_amount_paise: 46000 })).toBe(40000);
    expect(hostPricePaise({ sitter_payout_paise: 40000, gross_amount_paise: 34000 })).toBe(34000);
  });

  test('X4: the switch is read from app_settings; missing or broken means off', async () => {
    expect(markupOn('on')).toBe(true);
    expect(markupOn(' ON ')).toBe(true);
    expect(markupOn('off')).toBe(false);
    expect(markupOn(null)).toBe(false);
    expect(await loadServiceFeeModel()).toBe(false);
    expect(serviceFeeOn()).toBe(false);
    markup('on');
    expect(await loadServiceFeeModel()).toBe(true);
    expect(serviceFeeOn()).toBe(true);
    db.one('app_settings', { key: 'markup_pricing' }).value = 'off';
    expect(await loadServiceFeeModel()).toBe(true);
    expect(await refreshServiceFeeModel()).toBe(false);
  });

  test('X5: cards show the all-in price, and the host\'s own price stays in the booking flow', async () => {
    markup('on');
    await loadServiceFeeModel();
    const row = { ...db.one('sitter_profiles', { id: IDS.priya }), users: { name: 'Priya Kapoor' }, sitter_services: [{ service_type: 'walk30', price_paise: 40000 }] };
    const card = toSitterCard(row, 'Gurgaon');
    expect(card.services[0].price_paise).toBe(46000);
    expect(card.price).toMatch(/460/);
    resetServiceFeeModel(false);
    expect(toSitterCard(row, 'Gurgaon').services[0].price_paise).toBe(40000);
  });
});

describe('Booking with markup pricing', () => {
  test('X6: off: the parent pays the host price and the booking carries no fee (unchanged)', async () => {
    db.signInAs(IDS.ananya);
    render(<BookingFlow onBack={jest.fn()} sitter={PRIYA} city="Gurgaon" />);
    await walkToReview();
    expect(screen.getByText('Platform fee')).toBeInTheDocument();
    expect(screen.queryByText(/Fursday service fee/)).toBeNull();
    fireEvent.click(screen.getByText('Request booking 🐾'));
    fireEvent.click(await screen.findByRole('button', { name: 'Pay Rs.400 (test payment)' }));
    await waitFor(() => expect(db.rows('bookings', { pet_parent_id: IDS.ananya, status: 'pending' })[0]?.payment_status).toBe('authorized'));
    expect(db.rows('bookings', { pet_parent_id: IDS.ananya, status: 'pending' })[0]).toMatchObject({ gross_amount_paise: 40000, sitter_payout_paise: 40000 });
    expect(db.rows('bookings', { pet_parent_id: IDS.ananya, status: 'pending' })[0].service_fee_pct || 0).toBe(0);
  });

  test('X7: on: Rs.400 host price + Rs.60 fee = Rs.460 for the parent; the host still earns Rs.400', async () => {
    markup('on');
    db.signInAs(IDS.ananya);
    render(<BookingFlow onBack={jest.fn()} sitter={PRIYA} city="Gurgaon" />);
    await walkToReview();
    expect(await screen.findByText('Fursday service fee (15%)')).toBeInTheDocument();
    expect(screen.getByText('+Rs.60')).toBeInTheDocument();
    expect(screen.queryByText('Platform fee')).toBeNull();
    fireEvent.click(screen.getByText('Request booking 🐾'));
    fireEvent.click(await screen.findByRole('button', { name: 'Pay Rs.460 (test payment)' }));

    await waitFor(() => expect(db.rows('bookings', { pet_parent_id: IDS.ananya, status: 'pending' })[0]?.payment_status).toBe('authorized'));
    const [row] = db.rows('bookings', { pet_parent_id: IDS.ananya, status: 'pending' });
    expect(row).toMatchObject({ gross_amount_paise: 46000, sitter_payout_paise: 40000, service_fee_pct: 15, commission_pct: 0 });
    expect(sitterNetPaise(row, db.one('sitter_profiles', { id: IDS.priya }))).toBe(40000);
    const request = db.rows('notifications', { user_id: IDS.priyaUser, type: 'booking_request' })[0];
    expect(request.body).toMatch(/paid Rs\.460 .*you earn Rs\.400/);
  });

  test('X8: a Founding host\'s parents pay the lower fee: 5% is Rs.20, 0% is nothing', async () => {
    markup('on');
    Object.assign(db.one('sitter_profiles', { id: IDS.priya }), { is_founding_sitter: true, founding_tier: 2, founding_pct: 5, founding_until: new Date(Date.now() + 60 * DAY).toISOString() });
    db.signInAs(IDS.ananya);
    const view = render(<BookingFlow onBack={jest.fn()} sitter={PRIYA} city="Gurgaon" />);
    await walkToReview();
    expect(await screen.findByText('Fursday service fee (5%)')).toBeInTheDocument();
    expect(screen.getByText('+Rs.20')).toBeInTheDocument();
    view.unmount();

    Object.assign(db.one('sitter_profiles', { id: IDS.priya }), { founding_tier: 1, founding_pct: 0 });
    render(<BookingFlow onBack={jest.fn()} sitter={PRIYA} city="Gurgaon" />);
    await walkToReview();
    expect(screen.queryByText(/Fursday service fee/)).toBeNull();
    expect(screen.getByText('Platform fee')).toBeInTheDocument();
  });

  test('X9: a promo comes off what the parent pays, never the host\'s price', async () => {
    markup('on');
    db.insert('promo_codes', { id: 'p50', code: 'TEST50', discount_amount: 50, status: 'active', times_used: 0, valid_from: new Date(Date.now() - DAY).toISOString(), valid_until: new Date(Date.now() + 30 * DAY).toISOString() });
    db.signInAs(IDS.ananya);
    render(<BookingFlow onBack={jest.fn()} sitter={PRIYA} city="Gurgaon" />);
    await walkToReview();
    fireEvent.change(screen.getByPlaceholderText(/code/i), { target: { value: 'test50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await screen.findByText('Promo discount (TEST50)');
    fireEvent.click(screen.getByText('Request booking 🐾'));
    fireEvent.click(await screen.findByRole('button', { name: 'Pay Rs.410 (test payment)' }));

    await waitFor(() => expect(db.rows('bookings', { pet_parent_id: IDS.ananya, status: 'pending' })[0]?.payment_status).toBe('authorized'));
    const [row] = db.rows('bookings', { pet_parent_id: IDS.ananya, status: 'pending' });
    expect(row).toMatchObject({ gross_amount_paise: 41000, sitter_payout_paise: 40000, service_fee_pct: 15 });
    expect(db.rows('promo_usage', { booking_id: row.id })[0].discount_amount).toBe(50);
  });
});

describe('The server and the money', () => {
  test('X10: a price that leaves the fee out (or doubles it) is refused', async () => {
    addBooking('mk-low', { gross_amount_paise: 40000, payment_status: 'unpaid' });
    db.signInAs(IDS.ananya);
    await expect(simulatePayment('mk-low')).rejects.toMatchObject({ code: 'price_mismatch' });
    addBooking('mk-high', { gross_amount_paise: 52000, payment_status: 'unpaid' });
    await expect(simulatePayment('mk-high')).rejects.toMatchObject({ code: 'price_mismatch' });
    addBooking('mk-ok', { payment_status: 'unpaid' });
    await expect(simulatePayment('mk-ok')).resolves.toBeTruthy();
  });

  test('X11: an old booking (no fee on it) still checks against the host price alone', async () => {
    addBooking('mk-old', { gross_amount_paise: 40000, service_fee_pct: 0, commission_pct: 15, payment_status: 'unpaid' });
    db.signInAs(IDS.ananya);
    await expect(simulatePayment('mk-old')).resolves.toBeTruthy();
  });

  test('X12: paid, accepted and done: the host gets Rs.400, Fursday keeps the Rs.60 fee, and the ledger adds up', async () => {
    addBooking('mk-done', { payment_status: 'unpaid' });
    db.signInAs(IDS.ananya);
    await simulatePayment('mk-done');
    db.signInAs(IDS.priyaUser);
    const dash = render(<SitterDashboard city="Gurgaon" onBack={() => {}} />);
    const card = (await within(dash.container).findByText('Rs.400')).closest('div[style*="border-radius: 20px"]');
    expect(within(dash.container).queryByText('Rs.460')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: /Accept/ }));
    await waitFor(() => expect(db.one('bookings', { id: 'mk-done' }).payment_status).toBe('held'));
    Object.assign(db.one('bookings', { id: 'mk-done' }), { status: 'completed', payout_status: 'ready' });

    const b = db.one('bookings', { id: 'mk-done' });
    const l = ledgerFor(b, db.one('sitter_profiles', { id: IDS.priya }), db.table('payment_events'));
    expect(l).toMatchObject({ charged: 46000, hostShare: 40000, fursday: 6000 });
    expect(l.checks).toEqual([]);
  });

  test('X13: a promo on a markup booking costs Fursday part of its fee, not the host anything', async () => {
    addBooking('mk-promo', { gross_amount_paise: 41000, payment_status: 'held', payment_mode: 'simulated', status: 'completed', payout_status: 'ready' });
    db.insert('payment_events', { booking_id: 'mk-promo', kind: 'captured', amount_paise: 41000 });
    const b = db.one('bookings', { id: 'mk-promo' });
    const l = ledgerFor(b, db.one('sitter_profiles', { id: IDS.priya }), db.table('payment_events'));
    expect(l).toMatchObject({ charged: 41000, hostShare: 40000, fursday: 1000 });
  });

  test('X14: cancelled in time, the parent gets all of it back, fee included', async () => {
    addBooking('mk-cancel', { payment_status: 'unpaid', booking_date: isoDate(6 * DAY) });
    db.signInAs(IDS.ananya);
    await simulatePayment('mk-cancel');
    await cancelBooking('mk-cancel', 'Plans changed');
    expect(db.one('bookings', { id: 'mk-cancel' })).toMatchObject({ status: 'cancelled', refund_percentage: 100, refund_amount_paise: 46000 });
  });
});

describe('What each side reads', () => {
  test('X15: the receipt lists the host price, the service fee and a promo, and the total is what was paid', () => {
    const booking = { id: 'r1', booking_ref: 'FUR1', booking_date: '2027-01-12', status: 'confirmed', service_type: 'walk30', gross_amount_paise: 41000, sitter_payout_paise: 40000, service_fee_pct: 15, payment_status: 'held', paid_at: new Date().toISOString() };
    render(<ReceiptModal booking={booking} sitter={{ name: 'Priya Kapoor' }} pet={{ name: 'Bruno' }} onClose={() => {}} />);
    expect(screen.getByText('Fursday service fee (15%)')).toBeInTheDocument();
    expect(screen.getByText('₹60')).toBeInTheDocument();
    expect(screen.getByText('-₹50')).toBeInTheDocument();
    expect(screen.getAllByText('₹400').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹410').length).toBeGreaterThan(0);
  });

  test('X16: the host\'s Earnings says they keep all of their price', async () => {
    markup('on');
    db.signInAs(IDS.priyaUser);
    render(<SitterEarningsDashboard onBack={() => {}} />);
    expect(await screen.findByText(/You keep 100% of the price you set/)).toBeInTheDocument();
  });

  test('X17: Admin -> Settings turns it on and off, and the app picks it up', async () => {
    db.signInAs(IDS.admin);
    render(<AdminSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn markup pricing on' }));
    expect(await screen.findByText(/Markup pricing is on/)).toBeInTheDocument();
    expect(db.one('app_settings', { key: 'markup_pricing' }).value).toBe('on');
    expect(await loadServiceFeeModel()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Turn markup pricing off' }));
    expect(await screen.findByText(/Markup pricing is off/)).toBeInTheDocument();
    expect(await loadServiceFeeModel()).toBe(false);
  });
});
