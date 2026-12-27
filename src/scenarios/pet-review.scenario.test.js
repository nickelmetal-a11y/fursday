// Pet profile review: the Fursday team marks a pet's profile as reviewed; parents see the status; nothing is blocked.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import AdminParents from '../AdminParents';
import UserProfile from '../UserProfile';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

const bruno = () => db.rows('pet_profiles').find(p => p.user_id === IDS.ananya);

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
});

const renderAdmin = () => {
  db.signInAs(IDS.admin);
  render(<AdminParents users={db.rows('users')} sitters={db.rows('sitter_profiles')} bookings={db.rows('bookings')} cities={db.rows('cities')} />);
};

describe('Pet profile review', () => {
  test('P1: a parent sees "Under review by Fursday" on a new pet and "Reviewed by Fursday" after the team marks it', async () => {
    db.signInAs(IDS.ananya);
    const view = render(<UserProfile onBack={jest.fn()} onNav={jest.fn()} onAddPet={jest.fn()} onEditPet={jest.fn()} />);
    expect(await screen.findByText('Under review by Fursday')).toBeInTheDocument();
    view.unmount();

    Object.assign(bruno(), { reviewed_at: new Date().toISOString() });
    render(<UserProfile onBack={jest.fn()} onNav={jest.fn()} onAddPet={jest.fn()} onEditPet={jest.fn()} />);
    expect(await screen.findByText('Reviewed by Fursday')).toBeInTheDocument();
  });

  test('P2: an admin marks a pet reviewed from the parent drawer; the date is saved with who did it', async () => {
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: /^Open Ananya/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark reviewed ' + bruno().name }));
    await waitFor(() => expect(bruno().reviewed_at).toBeTruthy());
    expect(bruno().reviewed_by).toBe(IDS.admin);
    expect(await screen.findByRole('button', { name: 'Remove review from ' + bruno().name })).toBeInTheDocument();
  });

  test('P3: removing the mark clears it', async () => {
    Object.assign(bruno(), { reviewed_at: new Date().toISOString(), reviewed_by: IDS.admin });
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: /^Open Ananya/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove review from ' + bruno().name }));
    await waitFor(() => expect(bruno().reviewed_at).toBeNull());
  });

  test('P4: the "Pets to review" filter lists only parents with an unreviewed pet', async () => {
    Object.assign(bruno(), { reviewed_at: new Date().toISOString() });
    renderAdmin();
    await screen.findByRole('button', { name: /^Open Ananya/ });
    fireEvent.click(screen.getByRole('button', { name: 'Pets to review' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Open Ananya/ })).toBeNull());
  });

  test('P5: a booking is never blocked by an unreviewed pet (no booking rule reads reviewed_at)', () => {
    const fs = require('fs');
    const flow = fs.readFileSync(require('path').join(__dirname, '..', 'BookingFlow.js'), 'utf8');
    expect(flow).not.toMatch(/reviewed_at/);
  });
});
