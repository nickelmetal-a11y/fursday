// The blue "Fursday Verified" tick: only an admin can give it, after meeting the
// host or seeing the home in person. Played against the in-memory database.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import AdminPanel from '../AdminPanel';
import ExploreScreen from '../ExploreScreen';
import SitterProfile from '../SitterProfile';
import { toSitterCard } from '../sitterCard';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

const NOTE = 'Met Priya at her home in Sector 50 and saw the fenced balcony';
const tick = () => screen.queryAllByRole('img', { name: 'Fursday Verified' });
const priya = () => db.one('sitter_profiles', { id: IDS.priya });

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
  window.prompt = jest.fn(() => null);
});

describe('Fursday Verified: what parents see', () => {
  test('V1: the card mapping turns the date into a flag', () => {
    expect(toSitterCard({ ...priya(), fursday_verified_at: '2026-12-19T10:00:00Z', users: { name: 'Priya Kapoor' } }, 'Gurgaon').fursdayVerified).toBe(true);
    expect(toSitterCard({ ...priya(), users: { name: 'Priya Kapoor' } }, 'Gurgaon').fursdayVerified).toBe(false);
  });

  test('V2: Explore shows the blue tick on the verified host only', async () => {
    Object.assign(priya(), { fursday_verified_at: new Date().toISOString() });
    render(<ExploreScreen city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} />);
    await screen.findByText('Priya Kapoor');
    await screen.findByText('राम सिंह');
    expect(tick()).toHaveLength(1);
    expect(tick()[0].parentElement.textContent).toContain('Priya Kapoor');
  });

  test('V3: a verified host profile shows the tick and a plain explanation; an unverified one shows the visit check as not yet', async () => {
    const verified = toSitterCard({ ...priya(), fursday_verified_at: new Date().toISOString(), users: { name: 'Priya Kapoor' } }, 'Gurgaon');
    const view = render(<SitterProfile sitter={verified} city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} />);
    await screen.findByText('Priya Kapoor');
    expect(tick().length).toBeGreaterThan(0);
    expect(screen.getByText(/A team member met the host or saw their home in person/)).toBeInTheDocument();
    view.unmount();

    const plain = toSitterCard({ ...priya(), users: { name: 'Priya Kapoor' } }, 'Gurgaon');
    render(<SitterProfile sitter={plain} city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} />);
    await screen.findByText('Priya Kapoor');
    expect(tick()).toHaveLength(0);
    expect(screen.getByText('Visited by Fursday')).toBeInTheDocument();
    expect(screen.getAllByText('Not yet').length).toBeGreaterThan(0);
  });
});

describe('Fursday Verified: what an admin does', () => {
  async function openHost(name) {
    db.signInAs(IDS.admin);
    render(<AdminPanel />);
    await screen.findByText(/^Hosts \([1-9]\d*\)$/);
    fireEvent.click(screen.getByText(/^Hosts \(/));
    fireEvent.click(await screen.findByRole('button', { name: 'Open ' + name }));
  }

  test('A1: giving the tick needs a real note; a short or empty one changes nothing', async () => {
    await openHost('Priya Kapoor');
    window.prompt = jest.fn(() => 'ok');
    fireEvent.click(await screen.findByRole('button', { name: 'Give Fursday Verified' }));
    expect(await screen.findByText(/at least 10 characters/)).toBeInTheDocument();
    expect(priya().fursday_verified_at).toBeFalsy();
    expect(db.rows('admin_audit_logs', { action: 'grant_fursday_verified' })).toHaveLength(0);
  });

  test('A2: giving the tick saves the date, writes who and why to the history, and tells the host', async () => {
    await openHost('Priya Kapoor');
    window.prompt = jest.fn(() => NOTE);
    fireEvent.click(await screen.findByRole('button', { name: 'Give Fursday Verified' }));

    await waitFor(() => expect(priya().fursday_verified_at).toBeTruthy());
    const log = db.rows('admin_audit_logs', { action: 'grant_fursday_verified' });
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ admin_id: IDS.admin, resource_id: IDS.priya, reason: NOTE });
    const note = db.rows('notifications', { user_id: IDS.priyaUser, type: 'host_verified' });
    expect(note).toHaveLength(1);
    expect(note[0].body).toMatch(/blue tick/);
    expect(await screen.findByRole('button', { name: 'Remove Fursday Verified' })).toBeInTheDocument();
    expect(await screen.findByText(/Fursday Verified \d/)).toBeInTheDocument();
  });

  test('A3: removing the tick needs a reason, clears the date and is kept in the history', async () => {
    Object.assign(priya(), { fursday_verified_at: new Date().toISOString() });
    await openHost('Priya Kapoor');
    window.prompt = jest.fn(() => 'Home was changed, will visit again');
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Fursday Verified' }));

    await waitFor(() => expect(priya().fursday_verified_at).toBeNull());
    expect(db.rows('admin_audit_logs', { action: 'remove_fursday_verified' })).toHaveLength(1);
    expect(db.rows('notifications', { user_id: IDS.priyaUser, type: 'host_verified' })).toHaveLength(0);
  });

  test('A4: a host who is not live yet cannot be given the tick', async () => {
    await openHost('Vikram Rao');
    await screen.findByText('Scorecard');
    expect(screen.queryByRole('button', { name: 'Give Fursday Verified' })).toBeNull();
  });

  test('A5: the Hosts table shows the tick beside the name', async () => {
    Object.assign(priya(), { fursday_verified_at: new Date().toISOString() });
    db.signInAs(IDS.admin);
    render(<AdminPanel />);
    await screen.findByText(/^Hosts \([1-9]\d*\)$/);
    fireEvent.click(screen.getByText(/^Hosts \(/));
    const nameButton = await screen.findByRole('button', { name: 'Open Priya Kapoor' });
    const row = nameButton.closest('tr');
    expect(within(row).getAllByRole('img', { name: 'Fursday Verified' })).toHaveLength(1);
    const other = screen.getByRole('button', { name: 'Open राम सिंह' }).closest('tr');
    expect(within(other).queryByRole('img', { name: 'Fursday Verified' })).toBeNull();
  });
});
