import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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

test('S51: admin blocks a pet parent with a reason, and can unblock', async () => {
  const flags = { [IDS.rohit]: { id: IDS.rohit, is_admin: false, is_blocked: false, blocked_reason: null } };
  const calls = [];
  db.onRpc('admin_test_accounts', () => []);
  db.onRpc('admin_people_flags', () => Object.values(flags));
  db.onRpc('admin_set_blocked', (a) => { calls.push(a); flags[a.target] = { ...flags[a.target], is_blocked: a.blocked, blocked_reason: a.reason }; return null; });
  render(<AdminUsers />);
  fireEvent.click(await screen.findByRole('button', { name: 'Block Rohit Verma' }));
  const confirm = screen.getByRole('button', { name: 'Block' });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Reason for blocking'), { target: { value: 'Abusive messages to hosts' } });
  fireEvent.click(confirm);
  expect(await screen.findByText('Rohit Verma is blocked')).toBeInTheDocument();
  expect(calls[0]).toEqual({ target: IDS.rohit, blocked: true, reason: 'Abusive messages to hosts' });
  expect(await screen.findByText('Blocked')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Unblock' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Unblock' }));
  expect(await screen.findByText('Rohit Verma is unblocked')).toBeInTheDocument();
});

test('S52: admin makes someone an admin after a warning; no admin or block buttons on yourself', async () => {
  const calls = [];
  db.onRpc('admin_test_accounts', () => []);
  db.onRpc('admin_people_flags', () => [{ id: IDS.rohit, is_admin: false, is_blocked: false }, { id: IDS.admin, is_admin: true, is_blocked: false }]);
  db.onRpc('admin_set_admin', (a) => { calls.push(a); return null; });
  render(<AdminUsers />);
  fireEvent.click(await screen.findByRole('button', { name: 'Make Rohit Verma an admin' }));
  expect(screen.getByText(/see every booking, payment, phone number and host ID details/)).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Make admin' }));
  expect(await screen.findByText('Rohit Verma is now an admin')).toBeInTheDocument();
  expect(calls).toEqual([{ target: IDS.rohit, make: true }]);
  const adminName = db.one('users', { id: IDS.admin }).name;
  expect(screen.queryByRole('button', { name: 'Block ' + adminName })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Delete ' + adminName })).toBeNull();
});
