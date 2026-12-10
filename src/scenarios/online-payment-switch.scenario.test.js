import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import BookingsDashboard from '../BookingsDashboard';
import AdminSettings from '../AdminSettings';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

const setOnlinePayments = (value) => {
  const rows = db.table('app_settings');
  const at = rows.findIndex(r => r.key === 'online_payments');
  if (value === undefined) { if (at >= 0) rows.splice(at, 1); return; }
  if (at >= 0) rows[at].value = value; else rows.push({ key: 'online_payments', value });
};

// Rohit's accepted, unpaid Rs.400 walk with Priya Kapoor is seeded as bk-unpaid.
async function openRohitsBookings() {
  db.signInAs(IDS.rohit);
  const onPayNow = jest.fn();
  render(<BookingsDashboard onBack={() => {}} city="Gurgaon" onPayNow={onPayNow} />);
  await screen.findAllByText('Message');
  return onPayNow;
}

beforeEach(() => {
  db.reset(buildSeed());
});

describe('Online payment switch', () => {
  test('O1: with it off, the accepted booking says to pay the host directly and shows no Pay button', async () => {
    setOnlinePayments('off');
    const onPayNow = await openRohitsBookings();
    expect(await screen.findByText('Priya Kapoor accepted! Pay Rs.400 to Priya Kapoor directly')).toBeInTheDocument();
    expect(screen.getByText(/\(UPI or cash\) at the meeting or after the service\. Never send money in advance.*Nothing is charged in the app\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay Rs\.400 now/ })).toBeNull();
    expect(onPayNow).not.toHaveBeenCalled();
  });

  test('O2: a missing setting counts as off, so a parent is never sent to a checkout that cannot open', async () => {
    setOnlinePayments(undefined);
    await openRohitsBookings();
    expect(await screen.findByText(/to Priya Kapoor directly/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay Rs\.400 now/ })).toBeNull();
  });

  test('O3: with it on, the Pay button shows and opens payment for that booking', async () => {
    setOnlinePayments('on');
    const onPayNow = await openRohitsBookings();
    fireEvent.click(await screen.findByRole('button', { name: 'Priya Kapoor accepted! Pay Rs.400 now' }));
    expect(onPayNow.mock.calls.map(c => c[0].id)).toEqual(['bk-unpaid']);
    expect(screen.queryByText(/directly/)).toBeNull();
  });

  test('O4: bookings that are already paid show neither the Pay button nor the direct-pay note', async () => {
    setOnlinePayments('off');
    db.signInAs(IDS.ananya);
    render(<BookingsDashboard onBack={() => {}} city="Gurgaon" onPayNow={jest.fn()} />);
    await screen.findAllByText('Message');
    expect(screen.queryByText(/directly/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Pay Rs\./ })).toBeNull();
  });

  test('O6: with it off, the parent sees the start code on an unpaid accepted booking so the host can start the job', async () => {
    setOnlinePayments('off');
    db.table('bookings').find(b => b.id === 'bk-unpaid').start_otp = '4821';
    await openRohitsBookings();
    expect(await screen.findByText('4821')).toBeInTheDocument();
  });

  test('O8: an admin sees the Pay button even with it off, so payments can be tested before launch', async () => {
    setOnlinePayments('off');
    db.table('bookings').find(b => b.id === 'bk-unpaid').pet_parent_id = IDS.admin;
    db.signInAs(IDS.admin);
    const onPayNow = jest.fn();
    render(<BookingsDashboard onBack={() => {}} city="Gurgaon" onPayNow={onPayNow} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Priya Kapoor accepted! Pay Rs.400 now' }));
    expect(onPayNow.mock.calls.map(c => c[0].id)).toEqual(['bk-unpaid']);
    expect(screen.queryByText(/directly/)).toBeNull();
  });

  test('O7: with it on, an unpaid accepted booking still hides the start code until it is paid', async () => {
    setOnlinePayments('on');
    db.table('bookings').find(b => b.id === 'bk-unpaid').start_otp = '4821';
    await openRohitsBookings();
    await screen.findByRole('button', { name: 'Priya Kapoor accepted! Pay Rs.400 now' });
    expect(screen.queryByText('4821')).toBeNull();
  });

  test('O5: Admin Settings turns it on and off, writing the setting row', async () => {
    setOnlinePayments(undefined);
    db.signInAs(IDS.admin);
    render(<AdminSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn online payment on' }));
    expect(await screen.findByText(/Online payment is on\./)).toBeInTheDocument();
    expect(db.one('app_settings', { key: 'online_payments' }).value).toBe('on');

    fireEvent.click(screen.getByRole('button', { name: 'Turn online payment off' }));
    await waitFor(() => expect(db.one('app_settings', { key: 'online_payments' }).value).toBe('off'));
    expect(await screen.findByText(/Online payment is off\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn online payment on' })).toBeInTheDocument();
  });
});
