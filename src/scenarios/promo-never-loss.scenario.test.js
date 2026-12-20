// A promo can never make Fursday lose money (migration 064). The most a code may take off a booking is
// Fursday's earnings on it (the fee under markup pricing) less the gateway's cost on the full price; a code
// worth more is cut down, and refused where Fursday earns nothing. The fake database mirrors 064.
import { db, supabase } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import { promoCapRupees, feeRupees } from '../serviceFee';

const GATEWAY = 0.025;

const addPromo = (extra) => db.insert('promo_codes', {
  id: 'pc-' + extra.code, status: 'active', times_used: 0, min_booking_amount: 0,
  valid_from: '2020-01-01T00:00:00Z', valid_until: '2099-01-01T00:00:00Z', discount_amount: null, discount_percent: 0, ...extra,
});

// A booking the parent has just made: host price in sitter_payout_paise, the fee on top in gross_amount_paise.
const addBooking = (hostRupees, feePct) => {
  const payout = hostRupees * 100;
  const fee = Math.round(payout * feePct / 10000) * 100;
  return db.insert('bookings', {
    id: 'b-' + hostRupees + '-' + feePct, pet_parent_id: IDS.meera, sitter_id: IDS.priya,
    sitter_payout_paise: payout, gross_amount_paise: payout + fee, service_fee_pct: feePct, commission_pct: 0, payment_status: 'unpaid',
  });
};

// What Fursday keeps from one booking after the host's price and the gateway's cost.
const fursdayKeeps = (b) => (b.gross_amount_paise - b.sitter_payout_paise) / 100 - (b.gross_amount_paise / 100) * GATEWAY;

beforeEach(() => {
  db.reset(buildSeed());
  db.signInAs(IDS.meera);
});

describe('the cap', () => {
  test('N1: the cap is Fursday\'s cut less the gateway cost, never below zero', () => {
    expect(promoCapRupees(401, 52)).toBe(41);
    expect(promoCapRupees(345, 45)).toBe(36);
    expect(promoCapRupees(300, 0)).toBe(0);
    expect(promoCapRupees(100, 1)).toBe(0);
    expect(feeRupees(349, 15)).toBe(52);
  });
});

describe('what a parent can take off', () => {
  test('N2: an 80% code on a Rs.349 walk is cut to Rs.41, and Fursday still earns something', async () => {
    addPromo({ code: 'LAUNCH', discount_percent: 80 });
    const b = addBooking(349, 15);
    const { data } = await supabase.rpc('apply_promo_to_booking', { p_booking_id: b.id, p_code: 'LAUNCH' });
    expect(data).toMatchObject({ discount: 41, capped: true });
    expect(db.one('bookings', { id: b.id }).gross_amount_paise).toBe(40100 - 4100);
    expect(fursdayKeeps(db.one('bookings', { id: b.id }))).toBeGreaterThan(0);
  });

  test('N3: a flat Rs.40 code on a Rs.300 booking is trimmed to what the fee allows', async () => {
    addPromo({ code: 'WELCOME100', discount_amount: 40, min_booking_amount: 300 });
    const b = addBooking(300, 15);
    const { data } = await supabase.rpc('apply_promo_to_booking', { p_booking_id: b.id, p_code: 'WELCOME100' });
    expect(data).toMatchObject({ discount: 36, capped: true });
    expect(fursdayKeeps(db.one('bookings', { id: b.id }))).toBeGreaterThanOrEqual(0);
  });

  test('N4: a small code on a big booking is not cut', async () => {
    addPromo({ code: 'SMALL', discount_amount: 30 });
    const b = addBooking(849, 15);
    const { data } = await supabase.rpc('apply_promo_to_booking', { p_booking_id: b.id, p_code: 'SMALL' });
    expect(data).toMatchObject({ discount: 30, capped: false });
  });

  test('N5: where Fursday earns nothing (a Founding host at 0%) any code is refused', async () => {
    addPromo({ code: 'LAUNCH', discount_percent: 80 });
    const b = addBooking(349, 0);
    const { data } = await supabase.rpc('apply_promo_to_booking', { p_booking_id: b.id, p_code: 'LAUNCH' });
    expect(data).toEqual({ error: 'no_margin' });
    expect(db.rows('promo_usage', { booking_id: b.id })).toHaveLength(0);
    expect(db.one('bookings', { id: b.id }).gross_amount_paise).toBe(34900);
  });

  test('N6: whatever the code, Fursday never loses on any price or rate', async () => {
    addPromo({ code: 'HUGE', discount_percent: 100 });
    for (const host of [149, 225, 349, 600, 849, 1249]) {
      for (const pct of [0, 5, 15]) {
        const b = addBooking(host, pct);
        const { data } = await supabase.rpc('apply_promo_to_booking', { p_booking_id: b.id, p_code: 'HUGE' });
        if (data.error) { expect(data.error).toBe('no_margin'); continue; }
        expect(fursdayKeeps(db.one('bookings', { id: b.id }))).toBeGreaterThanOrEqual(-0.0001);
        db.table('promo_usage').splice(0);
      }
    }
  });

  test('N7: the checkout preview shows the same capped discount', async () => {
    addPromo({ code: 'LAUNCH', discount_percent: 80 });
    const { data } = await supabase.rpc('preview_promo', { p_code: 'LAUNCH', p_amount_rupees: 401, p_cap_rupees: promoCapRupees(401, 52) });
    expect(data).toMatchObject({ discount: 41, capped: true });
  });
});
