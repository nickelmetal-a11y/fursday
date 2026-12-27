// The start code and the host's face must match the booking: the parent's code card says
// what the booked service is and shows the host's photo and ID status, the host's code box
// is labelled for the same service, and a stay check-in needs the parent's code.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import BookingsDashboard from '../BookingsDashboard';
import SitterDashboard from '../SitterDashboard';
import StayHandover from '../StayHandover';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../compressImage', () => ({ compressImage: (file) => Promise.resolve(file) }));

const setOnlinePayments = (value) => {
  const row = db.table('app_settings').find(r => r.key === 'online_payments');
  if (row) row.value = value; else db.table('app_settings').push({ key: 'online_payments', value });
};

async function openParentBookings(service) {
  setOnlinePayments('off');
  Object.assign(db.one('bookings', { id: 'bk-unpaid' }), { service_type: service, start_otp: '4821' });
  db.signInAs(IDS.rohit);
  render(<BookingsDashboard onBack={() => {}} city="Gurgaon" onPayNow={jest.fn()} />);
  return screen.findByText('4821');
}

beforeEach(() => {
  db.reset(buildSeed());
});

describe('Parent code card matches the booked service', () => {
  test.each([
    ['walk30', 'Your start code', 'Show this to Priya Kapoor when they arrive to start the walk.'],
    ['dropin', 'Your start code', 'Show this to Priya Kapoor when they arrive for the visit.'],
    ['daycare', 'Your drop-off code', 'Show this to Priya Kapoor when they arrive to take your baby.'],
    ['boarding', 'Your drop-off code', 'Show this to Priya Kapoor when they arrive to take your baby.'],
    ['housesit', 'Your start code', 'Show this to Priya Kapoor when they arrive to start the stay at your home.'],
  ])('C1: %s shows "%s" and the matching instruction', async (service, title, hint) => {
    const code = await openParentBookings(service);
    const card = code.parentElement;
    expect(within(card).getByText(title)).toBeInTheDocument();
    expect(within(card).getByText(hint)).toBeInTheDocument();
    expect(within(card).queryByText(service === 'walk30' ? /for the visit|start the stay/ : /to start the walk/)).toBeNull();
  });

  test('C2: the card shows the host\'s photo, name and "KYC verified" so the parent can check who arrives', async () => {
    const code = await openParentBookings('walk30');
    const card = code.parentElement;
    expect(within(card).getByAltText('Photo of Priya Kapoor')).toHaveAttribute('src', 'https://storage.test/p.jpg');
    expect(within(card).getByText('Priya Kapoor')).toBeInTheDocument();
    expect(within(card).getByText('KYC verified by Fursday')).toBeInTheDocument();
    expect(within(card).getByText('Check that this is Priya Kapoor before you share the code.')).toBeInTheDocument();
  });

  test('C3: a host without a photo or an approved ID shows an initial and "KYC not completed yet", never a false claim', async () => {
    Object.assign(db.one('sitter_profiles', { id: IDS.priya }), { profile_photo_url: null, aadhaar_verified: false });
    const code = await openParentBookings('walk30');
    const card = code.parentElement;
    expect(within(card).queryByRole('img')).toBeNull();
    expect(within(card).getByText('P')).toBeInTheDocument();
    expect(within(card).getByText('KYC not completed yet')).toBeInTheDocument();
    expect(within(card).queryByText('KYC verified by Fursday')).toBeNull();
  });
});

describe('Host code box matches the booked service', () => {
  async function openHostJobs(service) {
    const row = db.one('bookings', { id: 'bk-mid' });
    Object.assign(row, { service_type: service, start_otp: '4321' });
    db.signInAs(IDS.sunitaUser);
    render(<SitterDashboard city="Gurgaon" onBack={jest.fn()} />);
    await waitFor(() => expect(screen.queryByText('Loading your jobs...')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Upcoming' }));
  }

  test.each([
    ['walk30', 'Enter OTP to start the walk'],
    ['dropin', 'Enter OTP to start the visit'],
    ['daycare', 'Enter drop-off OTP to start'],
  ])('C4: a %s job asks "%s"', async (service, label) => {
    await openHostJobs(service);
    expect(await screen.findByLabelText(label)).toBeInTheDocument();
  });
});

describe('Stay check-in needs the parent\'s code', () => {
  const stay = (extra = {}) => db.insert('bookings', {
    id: 'bk-stay', booking_ref: 'FUR-STAY', city_id: IDS.gurgaon, service_type: 'boarding', pet_parent_id: IDS.ananya,
    sitter_id: IDS.priya, pet_id: IDS.bruno, status: 'confirmed', payment_status: 'unpaid', start_otp: '4821', ...extra,
  });
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const confirm = () => fireEvent.click(screen.getByRole('button', { name: 'Confirm check-in' }));

  test('C5: a wrong code is refused and nothing is saved', async () => {
    const booking = stay();
    render(<StayHandover booking={booking} sitterName="Priya Kapoor" petName="Bruno" mode="checkin" />);
    fill('Code from the pet parent', '1111');
    fill('Food and amounts', 'Rice and chicken');
    confirm();
    expect(await screen.findByRole('alert')).toHaveTextContent("That code doesn't match this booking.");
    expect(db.one('bookings', { id: 'bk-stay' }).status).toBe('confirmed');
    expect(db.one('bookings', { id: 'bk-stay' }).checked_in_at).toBeUndefined();
  });

  test('C6: the right code checks the dog in', async () => {
    const booking = stay();
    const onDone = jest.fn();
    render(<StayHandover booking={booking} sitterName="Priya Kapoor" petName="Bruno" mode="checkin" onDone={onDone} />);
    fill('Code from the pet parent', '4821');
    fill('Food and amounts', 'Rice and chicken');
    confirm();
    await waitFor(() => expect(db.one('bookings', { id: 'bk-stay' }).status).toBe('active'));
    expect(onDone).toHaveBeenCalled();
  });

  test('C7: a booking with no code on file still checks in, and check-out never asks for a code', async () => {
    const booking = stay({ start_otp: null });
    render(<StayHandover booking={booking} sitterName="Priya Kapoor" petName="Bruno" mode="checkin" />);
    expect(screen.queryByLabelText('Code from the pet parent')).toBeNull();
    fill('Food and amounts', 'Rice and chicken');
    confirm();
    await waitFor(() => expect(db.one('bookings', { id: 'bk-stay' }).status).toBe('active'));
  });

  test('C8: check-out has no code box', () => {
    render(<StayHandover booking={stay({ status: 'active' })} sitterName="Priya Kapoor" petName="Bruno" mode="checkout" />);
    expect(screen.queryByLabelText('Code from the pet parent')).toBeNull();
  });
});
