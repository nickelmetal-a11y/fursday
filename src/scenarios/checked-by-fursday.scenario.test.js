// "Checked by Fursday": the card on a host profile lists every check, done or not yet.
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import SitterProfile from '../SitterProfile';
import AdminPanel from '../AdminPanel';
import { toSitterCard } from '../sitterCard';
import { useLanguage } from '../i18n';
import { hostChecks, checksDone } from '../trustChecks';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

const priya = () => db.one('sitter_profiles', { id: IDS.priya });
const cardFor = (patch = {}, userPatch = {}) => toSitterCard({ ...priya(), ...patch, users: { name: 'Priya Kapoor', ...userPatch } }, 'Gurgaon');
const showProfile = async (card, lang = 'en') => {
  render(<SitterProfile sitter={card} city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} />);
  await screen.findByText('Priya Kapoor');
  return screen.getByRole('region', { name: lang === 'hi' ? 'Fursday की जाँच' : 'Checked by Fursday' });
};

let setLang;
function Probe() { setLang = useLanguage().setLang; return null; }

afterEach(() => { if (setLang) act(() => setLang('en')); });

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
});

describe('Checked by Fursday', () => {
  test('C1: walk hosts get KYC, phone and visit; boarding hosts also get home photos', () => {
    expect(hostChecks(cardFor({ provider_type: 'sitter' })).map(r => r.id)).toEqual(['kyc', 'phone', 'visit']);
    expect(hostChecks(cardFor({ provider_type: 'boarding' })).map(r => r.id)).toEqual(['kyc', 'phone', 'home', 'visit']);
    expect(hostChecks(cardFor({ provider_type: 'both' })).map(r => r.id)).toEqual(['kyc', 'phone', 'home', 'visit']);
  });

  test('C2: each check is done only when its own record says so', () => {
    const rows = hostChecks(cardFor(
      { provider_type: 'boarding', aadhaar_verified: true, aadhaar_verified_at: '2026-12-20T10:00:00Z', home_photos_reviewed_at: null, fursday_verified_at: '2026-12-22T10:00:00Z' },
      { phone_verified_at: null },
    ));
    expect(Object.fromEntries(rows.map(r => [r.id, r.done]))).toEqual({ kyc: true, phone: false, home: false, visit: true });
    expect(checksDone(rows)).toBe(2);
  });

  test('C3: a fully checked host shows every row with its month and a count', async () => {
    const region = await showProfile(cardFor(
      { provider_type: 'boarding', aadhaar_verified: true, aadhaar_verified_at: '2026-12-20T10:00:00Z', home_photos_reviewed_at: '2026-12-21T10:00:00Z', fursday_verified_at: '2026-12-22T10:00:00Z' },
      { phone_verified_at: '2026-12-19T10:00:00Z' },
    ));
    expect(within(region).getByText('4 of 4 checks done')).toBeInTheDocument();
    expect(within(region).getByText('KYC verified')).toBeInTheDocument();
    expect(within(region).getByText('Home photos reviewed')).toBeInTheDocument();
    expect(within(region).queryByText('Not yet')).toBeNull();
    expect(within(region).getAllByText(/^Done Dec 2026$/)).toHaveLength(4);
  });

  test('C4: a host with nothing checked says "Not yet" on every row and never claims a background check', async () => {
    const region = await showProfile(cardFor({ aadhaar_verified: false, fursday_verified_at: null }));
    expect(within(region).getByText('0 of 3 checks done')).toBeInTheDocument();
    expect(within(region).getAllByText('Not yet')).toHaveLength(3);
    expect(screen.queryByText(/Background checked/i)).toBeNull();
  });

  test('C5: the card is in Hindi when the language is Hindi', async () => {
    render(<Probe />);
    act(() => setLang('hi'));
    const region = await showProfile(cardFor({ aadhaar_verified: true, aadhaar_verified_at: '2026-12-20T10:00:00Z' }), 'hi');
    expect(within(region).getByText('केवाईसी सत्यापित')).toBeInTheDocument();
    expect(within(region).getAllByText('अभी नहीं').length).toBe(2);
  });
});

describe('Checked by Fursday: the admin home photos check', () => {
  async function openHost(name) {
    db.signInAs(IDS.admin);
    render(<AdminPanel />);
    await screen.findByText(/^Hosts \([1-9]\d*\)$/);
    fireEvent.click(screen.getByText(/^Hosts \(/));
    fireEvent.click(await screen.findByRole('button', { name: 'Open ' + name }));
  }

  test('H1: a boarding host can be marked as having reviewed home photos, with a note kept in the history', async () => {
    Object.assign(priya(), { provider_type: 'boarding' });
    await openHost('Priya Kapoor');
    window.prompt = jest.fn(() => '6 clear photos, balcony is fenced and matches the description');
    fireEvent.click(await screen.findByRole('button', { name: 'Mark home photos reviewed' }));
    await waitFor(() => expect(priya().home_photos_reviewed_at).toBeTruthy());
    expect(db.rows('admin_audit_logs', { action: 'review_home_photos', resource_id: IDS.priya })).toHaveLength(1);
    expect(await screen.findByRole('button', { name: 'Remove home photos check' })).toBeInTheDocument();
  });

  test('H2: a short note changes nothing', async () => {
    Object.assign(priya(), { provider_type: 'boarding' });
    await openHost('Priya Kapoor');
    window.prompt = jest.fn(() => 'ok');
    fireEvent.click(await screen.findByRole('button', { name: 'Mark home photos reviewed' }));
    expect(await screen.findByText(/at least 10 characters/)).toBeInTheDocument();
    expect(priya().home_photos_reviewed_at).toBeFalsy();
  });

  test('H3: a walk-only host has no home photos button', async () => {
    Object.assign(priya(), { provider_type: 'sitter' });
    await openHost('Priya Kapoor');
    await screen.findByText('Scorecard');
    expect(screen.queryByRole('button', { name: 'Mark home photos reviewed' })).toBeNull();
  });
});
