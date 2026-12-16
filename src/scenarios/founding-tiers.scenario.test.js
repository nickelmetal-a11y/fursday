import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import AdminPanel from '../AdminPanel';
import AdminSettings from '../AdminSettings';
import SitterEarningsDashboard from '../SitterEarningsDashboard';
import { commissionPctOf, sitterNetPaise } from '../adminInsights';
import { foundingConfig, foundingPctOf, foundingPlan, foundingUsed, nextFoundingTier } from '../foundingTiers';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

const DAY = 24 * 3600 * 1000;
const inDays = (n) => new Date(Date.now() + n * DAY).toISOString();
const cfg = foundingConfig([]);

beforeEach(() => {
  db.reset(buildSeed());
  db.signInAs(IDS.admin);
  window.prompt = jest.fn(() => null);
});

async function openHostDrawer(name) {
  render(<AdminPanel />);
  await screen.findByText(/^Hosts \([1-9]\d*\)$/);
  fireEvent.click(screen.getByText(/^Hosts \(/));
  fireEvent.click(await screen.findByRole('button', { name: 'Open ' + name }));
}

describe('Founding Host tiers: the rules', () => {
  test('F1: batch 1 pays 0%, batch 2 pays 5%, then 15% once the period is over', () => {
    const tier1 = { is_founding_sitter: true, founding_tier: 1, founding_pct: 0, founding_until: inDays(30) };
    const tier2 = { is_founding_sitter: true, founding_tier: 2, founding_pct: 5, founding_until: inDays(30) };
    const over = { is_founding_sitter: true, founding_tier: 1, founding_pct: 0, founding_until: inDays(-1) };
    expect(commissionPctOf({}, tier1)).toBe(0);
    expect(commissionPctOf({}, tier2)).toBe(5);
    expect(commissionPctOf({}, over)).toBe(15);
    expect(commissionPctOf({}, { is_founding_sitter: false })).toBe(15);
    expect(foundingPctOf(over)).toBeNull();
  });

  test('F2: a host from before the tiers (no end date) keeps 0%, and a booking keeps the rate it was made with', () => {
    expect(commissionPctOf({}, { is_founding_sitter: true })).toBe(0);
    const old = { commission_pct: 0, sitter_payout_paise: 40000 };
    const expired = { is_founding_sitter: true, founding_until: inDays(-5), founding_pct: 0 };
    expect(commissionPctOf(old, expired)).toBe(0);
    expect(sitterNetPaise(old, expired)).toBe(40000);
    expect(sitterNetPaise({ commission_pct: 5, sitter_payout_paise: 40000 }, expired)).toBe(38000);
  });

  test('F3: slots fill batch 1 first, then batch 2, then nothing; removing the perk frees a slot', () => {
    const batch1 = Array.from({ length: 10 }, (_, i) => ({ id: 'a' + i, is_founding_sitter: true, founding_tier: 1 }));
    expect(nextFoundingTier(batch1.slice(0, 9), cfg)).toBe(1);
    expect(nextFoundingTier(batch1, cfg)).toBe(2);
    const batch2 = Array.from({ length: 10 }, (_, i) => ({ id: 'b' + i, is_founding_sitter: true, founding_tier: 2 }));
    expect(nextFoundingTier([...batch1, ...batch2], cfg)).toBeNull();
    expect(nextFoundingTier([...batch1, ...batch2.slice(1), { id: 'x', is_founding_sitter: false, founding_tier: null }], cfg)).toBe(2);
    expect(foundingUsed([...batch1, ...batch2.slice(0, 3)])).toEqual({ 1: 10, 2: 3 });
  });

  test('F4: a host whose period ended still uses up their slot', () => {
    const ended = Array.from({ length: 10 }, (_, i) => ({ id: 'e' + i, is_founding_sitter: true, founding_tier: 1, founding_until: inDays(-1) }));
    expect(nextFoundingTier(ended, cfg)).toBe(2);
  });

  test('F5: the plan copies the batch rate and ends after the batch months', () => {
    const plan = foundingPlan(2, cfg, new Date('2026-12-10T00:00:00Z'));
    expect(plan.founding_tier).toBe(2);
    expect(plan.founding_pct).toBe(5);
    expect(plan.founding_until.slice(0, 10)).toBe('2027-03-10');
  });

  test('F6: slots, rates and months come from settings', () => {
    const c = foundingConfig([{ key: 'founding_tier1_slots', value: '3' }, { key: 'founding_tier2_pct', value: '8' }, { key: 'founding_tier2_months', value: '6' }]);
    expect(c[0].slots).toBe(3);
    expect(c[1]).toMatchObject({ slots: 10, pct: 8, months: 6 });
  });
});

describe('Founding Host tiers: the admin screens', () => {
  test('F7: Make Founding Host gives the next free batch, its rate and end date, and tells the host', async () => {
    await openHostDrawer('Priya Kapoor');
    fireEvent.click(await screen.findByRole('button', { name: 'Make Founding Host' }));

    await waitFor(() => expect(db.one('sitter_profiles', { id: IDS.priya }).is_founding_sitter).toBe(true));
    const p = db.one('sitter_profiles', { id: IDS.priya });
    expect(p.founding_tier).toBe(1);
    expect(p.founding_pct).toBe(0);
    const days = (new Date(p.founding_until) - Date.now()) / DAY;
    expect(days).toBeGreaterThan(85);
    expect(days).toBeLessThan(95);
    const note = db.rows('notifications', { user_id: IDS.priyaUser, type: 'founding_granted' });
    expect(note).toHaveLength(1);
    expect(note[0].body).toMatch(/^Fursday's fee on your bookings is 0% until /);
    expect(await screen.findByText(/Founding Host granted \(batch 1\): 0% commission until/)).toBeInTheDocument();
  });

  test('F8: when batch 1 is full the next host is put in batch 2 at 5%', async () => {
    db.insert('app_settings', { key: 'founding_tier1_slots', value: '1' });
    Object.assign(db.one('sitter_profiles', { id: IDS.sunita }), { founding_tier: 1, founding_pct: 0, founding_until: inDays(40) });

    await openHostDrawer('Priya Kapoor');
    fireEvent.click(await screen.findByRole('button', { name: 'Make Founding Host' }));

    await waitFor(() => expect(db.one('sitter_profiles', { id: IDS.priya }).is_founding_sitter).toBe(true));
    const p = db.one('sitter_profiles', { id: IDS.priya });
    expect([p.founding_tier, p.founding_pct]).toEqual([2, 5]);
    expect(db.rows('notifications', { user_id: IDS.priyaUser, type: 'founding_granted' })[0].body).toMatch(/^Fursday's fee on your bookings is 5% until /);
  });

  test('F9: with both batches full the button is disabled and nothing changes', async () => {
    db.insert('app_settings', { key: 'founding_tier1_slots', value: '1' });
    db.insert('app_settings', { key: 'founding_tier2_slots', value: '0' });
    Object.assign(db.one('sitter_profiles', { id: IDS.sunita }), { founding_tier: 1, founding_pct: 0, founding_until: inDays(40) });

    await openHostDrawer('Priya Kapoor');
    const button = await screen.findByRole('button', { name: 'Make Founding Host' });
    await waitFor(() => expect(screen.getByText(/all batches full/)).toBeInTheDocument());
    expect(button).toBeDisabled();
    expect(db.one('sitter_profiles', { id: IDS.priya }).is_founding_sitter).toBeFalsy();
  });

  test('F10: Remove Founding clears the tier, rate and end date, freeing the slot', async () => {
    Object.assign(db.one('sitter_profiles', { id: IDS.sunita }), { founding_tier: 1, founding_pct: 0, founding_until: inDays(40) });
    await openHostDrawer('सुनीता देवी');
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Founding' }));

    await waitFor(() => expect(db.one('sitter_profiles', { id: IDS.sunita }).is_founding_sitter).toBe(false));
    expect(db.one('sitter_profiles', { id: IDS.sunita })).toMatchObject({ founding_tier: null, founding_pct: null, founding_until: null });
  });

  test('F11: Settings edits the batch terms and rejects bad numbers', async () => {
    render(<AdminSettings />);
    fireEvent.change(await screen.findByLabelText('Batch 1: number of hosts'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Batch 2: commission (%)'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Founding Host terms' }));
    expect(await screen.findByText(/Batch 2: commission \(%\) must be a whole number from 0 to 15/)).toBeInTheDocument();
    expect(db.one('app_settings', { key: 'founding_tier1_slots' })).toBeUndefined();

    fireEvent.change(screen.getByLabelText('Batch 2: commission (%)'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Batch 2: months'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Founding Host terms' }));
    expect(await screen.findByText(/hosts already granted keep their own rate/)).toBeInTheDocument();
    expect(db.one('app_settings', { key: 'founding_tier1_slots' }).value).toBe('12');
    expect(db.one('app_settings', { key: 'founding_tier2_pct' }).value).toBe('7');
    expect(db.one('app_settings', { key: 'founding_tier2_months' }).value).toBe('6');
    expect(db.one('app_settings', { key: 'founding_tier1_pct' }).value).toBe('0');
  });
});

describe('Founding Host tiers: what the host sees', () => {
  const open = async () => {
    db.signInAs(IDS.priyaUser);
    const r = render(<SitterEarningsDashboard city="Gurgaon" onBack={() => {}} />);
    await waitFor(() => expect(screen.queryByText('Loading your earnings...')).not.toBeInTheDocument());
    await screen.findByText('Total Earnings (All Time)');
    return within(r.container);
  };

  test('F12: a batch 2 host sees the rate and the end date', async () => {
    Object.assign(db.one('sitter_profiles', { id: IDS.priya }), { is_founding_sitter: true, founding_tier: 2, founding_pct: 5, founding_until: '2027-03-10T00:00:00.000Z' });
    const c = await open();
    expect(c.getByText(/Founding Host: 5% commission until 10 Mar 2027/)).toBeInTheDocument();
  });

  test('F13: after the period the banner says the standard rate applies', async () => {
    Object.assign(db.one('sitter_profiles', { id: IDS.priya }), { is_founding_sitter: true, founding_tier: 1, founding_pct: 0, founding_until: '2026-01-10T00:00:00.000Z' });
    const c = await open();
    expect(c.getByText(/Your Founding Host period ended on 10 Jan 2026. New bookings pay the standard 15% commission./)).toBeInTheDocument();
  });
});
