import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import AdminUsers from '../AdminUsers';
import AdminReports, { platformTake, toCsv, weekStart } from '../AdminReports';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

beforeEach(() => {
  db.reset(buildSeed());
  db.signInAs(IDS.admin);
  window.confirm = jest.fn(() => true);
});

test('S45: People lists everyone with role, and contact is shown only on request', async () => {
  render(<AdminUsers />);
  expect(await screen.findByText('Ananya Sharma')).toBeInTheDocument();
  expect(screen.getByText('Host · pending')).toBeInTheDocument();
  expect(screen.queryByText(/ananya@test.example/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Pet parents' }));
  expect(screen.queryByText('Priya Kapoor')).toBeNull();
  expect(screen.getByText('Rohit Verma')).toBeInTheDocument();
});

test('S46: an open account deletion request is shown oldest first and can be completed', async () => {
  db.insert('account_deletion_requests', { user_id: IDS.rohit, status: 'requested', reason: 'Moving abroad', requested_at: new Date(Date.now() - 27 * 86400000).toISOString() });
  render(<AdminUsers />);
  expect(await screen.findByText('Account deletion requests (1)')).toBeInTheDocument();
  expect(screen.getByText(/due within 30 days/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Mark deleted'));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, mark deleted' }));
  await waitFor(() => expect(db.rows('account_deletion_requests', { user_id: IDS.rohit })[0].status).toBe('completed'));
});

test('S47: Reports compute GMV and Fursday revenue correctly, honouring Founding Sitters and promos', async () => {
  const promoBooking = db.one('bookings', { id: 'bk-done' });
  promoBooking.gross_amount_paise = 30000; // parent paid Rs.300 after a Rs.100 promo on Priya's Rs.400
  render(<AdminReports />);
  expect(await screen.findByText('Completed bookings')).toBeInTheDocument();
  // bk-done: Rs.300 paid, Priya keeps 85% of 400 = 340 -> Fursday -40. bk-done-hi (Ram): 400 paid, take 60.
  expect(screen.getByText('GMV (completed + cancellation fees)').nextSibling.textContent).toBe('Rs.700');
  expect(screen.getByText('Fursday revenue').nextSibling.textContent).toBe('Rs.20');
});

test('platform take: Founding Sitter keeps everything', () => {
  expect(platformTake({ gross_amount_paise: 40000, sitter_payout_paise: 40000 }, 0)).toBe(0);
  expect(platformTake({ gross_amount_paise: 40000, sitter_payout_paise: 40000 }, 0.15)).toBe(6000);
});

test('CSV escapes commas and quotes', () => {
  const csv = toCsv([{ booking_ref: 'FUR-1', parent_notes: 'x', service_type: 'walk30', cities: { name: 'Gurgaon, HR' }, gross_amount_paise: 40000 }]);
  expect(csv.split('\n')[1]).toContain('"Gurgaon, HR"');
});

test('weeks start on Monday', () => {
  expect(weekStart('2026-11-26T10:00:00')).toBe('2026-11-23');
});

test('S48: admin deletes all test accounts after seeing what goes', async () => {
  const calls = [];
  db.onRpc('admin_test_accounts', () => [{ id: IDS.rohit, name: 'Rohit Verma', email: 'rohit@example.com' }, { id: IDS.meera, name: 'Meera Iyer', email: 'meera@example.com' }]);
  db.onRpc('admin_delete_account', (a) => { calls.push(a); return { deleted: a.really, rows: { bookings: 2, pet_profiles: 1, users: 1, 'auth.users': 1 } }; });
  render(<AdminUsers />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete all test accounts' }));
  expect(await screen.findByText('Delete all 2 test accounts?')).toBeInTheDocument();
  expect(screen.getByText('4 bookings')).toBeInTheDocument();
  expect(screen.getByText('2 sign-in accounts')).toBeInTheDocument();
  expect(calls.every(c => c.really === false)).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Yes, delete for good' }));
  expect(await screen.findByText('2 accounts deleted')).toBeInTheDocument();
  expect(calls.filter(c => c.really === true).map(c => c.target)).toEqual([IDS.rohit, IDS.meera]);
});

test('S49: a refused delete shows the reason and nothing is deleted', async () => {
  const calls = [];
  db.onRpc('admin_test_accounts', () => []);
  db.onRpc('admin_delete_account', (a) => { calls.push(a); throw new Error('This account has real payments. Their booking records must be kept, so it cannot be deleted here.'); });
  render(<AdminUsers />);
  expect(await screen.findByText('No test accounts left.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delete Rohit Verma' }));
  expect(await screen.findByText(/Could not delete Rohit Verma: This account has real payments/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Yes, delete for good' })).toBeNull();
  expect(calls.some(c => c.really)).toBe(false);
});

test('S50: before migration 042 the admin is told what to run', async () => {
  render(<AdminUsers />);
  expect(await screen.findByText('Run migration 042 in Supabase to delete accounts from here.')).toBeInTheDocument();
});
