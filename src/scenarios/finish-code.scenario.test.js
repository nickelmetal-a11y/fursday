// The finish code: the host enters the parent's same code again when the dog is handed back,
// the result is recorded on the booking, and admins can read it.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import BookingsDashboard from '../BookingsDashboard';
import SitterDashboard from '../SitterDashboard';
import StayHandover from '../StayHandover';
import AdminBookings, { codeCheck } from '../AdminBookings';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../compressImage', () => ({ compressImage: (file) => Promise.resolve(file) }));

beforeEach(() => {
  db.reset(buildSeed());
});

describe('Host finishes a walk with the parent\'s code', () => {
  async function openActiveWalk(extra = {}) {
    Object.assign(db.one('bookings', { id: 'bk-mid' }), { status: 'active', start_otp: '4321', start_verified_at: new Date().toISOString(), ...extra });
    db.signInAs(IDS.sunitaUser);
    render(<SitterDashboard city="Gurgaon" onBack={jest.fn()} />);
    await waitFor(() => expect(screen.queryByText('Loading your jobs...')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Active' }));
    return screen.findByRole('button', { name: /^Complete walk/ });
  }
  const row = () => db.one('bookings', { id: 'bk-mid' });

  test('F1: a wrong finish code is refused and the job stays active', async () => {
    const done = await openActiveWalk();
    fireEvent.change(screen.getByLabelText('Enter the code to finish'), { target: { value: '9999' } });
    fireEvent.click(done);
    expect(await screen.findByRole('alert')).toHaveTextContent("That code doesn't match this booking.");
    expect(row().status).toBe('active');
    expect(row().end_verified_at).toBeUndefined();
  });

  test('F2: the right code completes the walk and records the match', async () => {
    const done = await openActiveWalk();
    fireEvent.change(screen.getByLabelText('Enter the code to finish'), { target: { value: '4321' } });
    fireEvent.click(done);
    await waitFor(() => expect(row().status).toBe('completed'));
    expect(row().end_verified_at).toEqual(expect.any(String));
    expect(row().end_code_skipped_at).toBeUndefined();
  });

  test('F3: finishing without the code works but is recorded as skipped, never as matched', async () => {
    await openActiveWalk();
    fireEvent.click(screen.getByRole('button', { name: /Finish without the code/ }));
    await waitFor(() => expect(row().status).toBe('completed'));
    expect(row().end_code_skipped_at).toEqual(expect.any(String));
    expect(row().end_verified_at).toBeUndefined();
  });

  test('F4: a booking with no code on file finishes as before, with no code box', async () => {
    const done = await openActiveWalk({ start_otp: null });
    expect(screen.queryByLabelText('Enter the code to finish')).toBeNull();
    expect(screen.queryByRole('button', { name: /Finish without the code/ })).toBeNull();
    fireEvent.click(done);
    await waitFor(() => expect(row().status).toBe('completed'));
    expect(row().end_verified_at).toBeUndefined();
    expect(row().end_code_skipped_at).toBeUndefined();
  });
});

test('F5: the parent sees the code again while the job is active, with the instruction to show it at the finish', async () => {
  Object.assign(db.one('bookings', { id: 'bk-unpaid' }), { status: 'active', start_otp: '4821' });
  db.signInAs(IDS.rohit);
  render(<BookingsDashboard onBack={() => {}} city="Gurgaon" onPayNow={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: /^Active/ }));
  expect(await screen.findByText('4821')).toBeInTheDocument();
  expect(screen.getByText(/hands your baby back, show this same code again/)).toBeInTheDocument();
});

describe('Stay check-out also checks the code', () => {
  const active = (extra = {}) => db.insert('bookings', {
    id: 'bk-stay', booking_ref: 'FUR-STAY', city_id: IDS.gurgaon, service_type: 'boarding', pet_parent_id: IDS.ananya,
    sitter_id: IDS.priya, pet_id: IDS.bruno, status: 'active', payment_status: 'unpaid', start_otp: '4821', ...extra,
  });
  const row = () => db.one('bookings', { id: 'bk-stay' });
  const checkout = () => fireEvent.click(screen.getByRole('button', { name: 'Confirm check-out' }));

  test('F6: a wrong code is refused, the right one checks out and records the match', async () => {
    render(<StayHandover booking={active()} sitterName="Priya Kapoor" petName="Bruno" mode="checkout" />);
    fireEvent.change(screen.getByLabelText('Code from the pet parent to check out'), { target: { value: '0000' } });
    checkout();
    expect(await screen.findByRole('alert')).toHaveTextContent("That code doesn't match this booking.");
    expect(row().status).toBe('active');
    fireEvent.change(screen.getByLabelText('Code from the pet parent to check out'), { target: { value: '4821' } });
    checkout();
    await waitFor(() => expect(row().status).toBe('completed'));
    expect(row().end_verified_at).toEqual(expect.any(String));
    expect(row().end_code_skipped_at).toBeUndefined();
  });

  test('F7: checking out without the code is recorded as skipped', async () => {
    render(<StayHandover booking={active()} sitterName="Priya Kapoor" petName="Bruno" mode="checkout" />);
    fireEvent.click(screen.getByRole('button', { name: /Finish without the code/ }));
    expect(screen.queryByLabelText('Code from the pet parent to check out')).toBeNull();
    checkout();
    await waitFor(() => expect(row().status).toBe('completed'));
    expect(row().end_code_skipped_at).toEqual(expect.any(String));
    expect(row().end_verified_at).toBeUndefined();
  });
});

describe('Admin sees whether the codes were matched', () => {
  const T = '2026-12-09T10:00:00.000Z';

  test('F8: codeCheck reads matched, skipped, not checked and not started', () => {
    expect(codeCheck({ status: 'completed', start_verified_at: T, end_verified_at: T })).toMatchObject({ start: { tone: 'success', short: 'Start ✓' }, end: { tone: 'success', short: 'Finish ✓' } });
    expect(codeCheck({ status: 'completed', start_verified_at: T, end_code_skipped_at: T }).end).toMatchObject({ tone: 'warning', short: 'Finish skipped' });
    expect(codeCheck({ status: 'completed', start_verified_at: T }).end).toMatchObject({ tone: 'warning', short: 'Finish ✗', text: 'Not checked' });
    expect(codeCheck({ status: 'completed' }).start).toMatchObject({ tone: 'warning', text: 'Not recorded' });
    expect(codeCheck({ status: 'active', start_verified_at: T }).end.text).toBe('Waiting for the finish');
    expect(codeCheck({ status: 'confirmed' })).toMatchObject({ start: { short: '' }, end: { short: '' } });
  });

  test('F9: the booking drawer shows both checks in words', async () => {
    const booking = { id: 'bk-x', booking_ref: 'FUR-X', status: 'completed', service_type: 'walk30', booking_date: '2026-12-09', sitter_id: IDS.priya, start_verified_at: T, end_code_skipped_at: T, users: { name: 'Rohit' }, cities: { name: 'Gurgaon' } };
    render(<AdminBookings bookings={[booking]} sitters={[{ id: IDS.priya, users: { name: 'Priya Kapoor' } }]} focusId="bk-x" onChanged={() => {}} />);
    expect(await screen.findByText('Start code')).toBeInTheDocument();
    expect(screen.getByText(/^Matched /)).toBeInTheDocument();
    expect(screen.getByText(/^Skipped, parent not there/)).toBeInTheDocument();
  });
});
