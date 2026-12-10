// A host can block dates (one day, or a whole range) and pause bookings, and a parent can
// tell which hosts are free: busy and paused hosts stay listed but greyed and last, and the
// host's profile shows a read-only calendar.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import AvailabilityCalendar, { toISODate } from '../AvailabilityCalendar';
import AvailabilityView from '../AvailabilityView';
import SitterProfile from '../SitterProfile';
import SitterDashboard from '../SitterDashboard';
import ExploreScreen from '../ExploreScreen';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../compressImage', () => ({ compressImage: (file) => Promise.resolve(file) }));

const inDays = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const iso = (n) => toISODate(inDays(n));
const shortDate = (n) => inDays(n).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const everyDay = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const rowsFor = (sitterId) => db.table('sitter_availability').filter(r => r.sitter_id === sitterId);

beforeEach(() => {
  db.reset(buildSeed());
  db.one('sitter_profiles', { id: IDS.priya }).availability_days = everyDay;
});

describe('A host blocks several days at once', () => {
  const openCalendar = () => {
    db.signInAs(IDS.priyaUser);
    render(<AvailabilityCalendar sitterId={IDS.priya} weekly={db.one('sitter_profiles', { id: IDS.priya })} onBack={jest.fn()} />);
    return screen.findByLabelText('From');
  };

  test('A1: a from-to range blocks every day in it and tells the host how many', async () => {
    const from = await openCalendar();
    fireEvent.change(from, { target: { value: iso(3) } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: iso(6) } });
    fireEvent.click(screen.getByRole('button', { name: 'Block these days' }));
    expect(await screen.findByText('4 days blocked.')).toBeInTheDocument();
    const blocked = rowsFor(IDS.priya).filter(r => r.is_available === false).map(r => r.date).sort();
    expect(blocked).toEqual([iso(3), iso(4), iso(5), iso(6)]);
  });

  test('A2: a day that already had custom slots is switched to blocked, not duplicated', async () => {
    db.insert('sitter_availability', { sitter_id: IDS.priya, date: iso(4), is_available: true, time_slots: ['morning'] });
    const from = await openCalendar();
    fireEvent.change(from, { target: { value: iso(3) } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: iso(5) } });
    fireEvent.click(screen.getByRole('button', { name: 'Block these days' }));
    expect(await screen.findByText('3 days blocked.')).toBeInTheDocument();
    const rows = rowsFor(IDS.priya);
    expect(rows.filter(r => r.date === iso(4))).toHaveLength(1);
    expect(rows.every(r => r.is_available === false)).toBe(true);
    expect(rows).toHaveLength(3);
  });

  test('A3: dates in the past are refused with a clear message and nothing is saved', async () => {
    const from = await openCalendar();
    fireEvent.change(from, { target: { value: iso(-5) } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: iso(-2) } });
    fireEvent.click(screen.getByRole('button', { name: 'Block these days' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Pick a start date, and an end date on or after it.');
    expect(rowsFor(IDS.priya)).toHaveLength(0);
  });

  test('A4: the button stays off until both dates are chosen', async () => {
    const from = await openCalendar();
    expect(screen.getByRole('button', { name: 'Block these days' })).toBeDisabled();
    fireEvent.change(from, { target: { value: iso(3) } });
    expect(screen.getByRole('button', { name: 'Block these days' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('To'), { target: { value: iso(3) } });
    expect(screen.getByRole('button', { name: 'Block these days' })).toBeEnabled();
  });
});

describe('A parent sees a host\'s calendar', () => {
  test('V1: a blocked day shows as busy and an open day as free, read-only', async () => {
    db.insert('sitter_availability', { sitter_id: IDS.priya, date: iso(0), is_available: false, time_slots: [] });
    render(<AvailabilityView sitterId={IDS.priya} profile={db.one('sitter_profiles', { id: IDS.priya })} />);
    const busy = await screen.findByRole('img', { name: shortDate(0) + ': busy' });
    expect(busy).toBeInTheDocument();
    if (inDays(1).getMonth() === inDays(0).getMonth()) {
      expect(screen.getByRole('img', { name: shortDate(1) + ': free' })).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: /Mark unavailable/ })).toBeNull();
  });

  test('V2: the host\'s profile carries the calendar section', async () => {
    db.insert('sitter_availability', { sitter_id: IDS.priya, date: iso(0), is_available: false, time_slots: [] });
    render(<SitterProfile city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} sitter={{ id: IDS.priya, name: 'Priya Kapoor', profile: db.one('sitter_profiles', { id: IDS.priya }) }} />);
    const section = await screen.findByRole('region', { name: 'Availability' });
    expect(await within(section).findByRole('img', { name: shortDate(0) + ': busy' })).toBeInTheDocument();
  });

  test('V3: a paused host shows "not taking bookings", has no calendar and cannot be booked', async () => {
    db.one('sitter_profiles', { id: IDS.priya }).is_paused = true;
    const onBook = jest.fn();
    render(<SitterProfile city="Gurgaon" onBack={jest.fn()} onBook={onBook} sitter={{ id: IDS.priya, name: 'Priya Kapoor', profile: db.one('sitter_profiles', { id: IDS.priya }) }} />);
    expect(await screen.findByText(/Priya isn't taking bookings right now/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Availability' })).toBeNull();
    const button = screen.getByRole('button', { name: 'Not taking bookings' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onBook).not.toHaveBeenCalled();
  });
});

describe('Explore tells free hosts from busy and paused ones', () => {
  const nameOrder = () => screen.getAllByText(/^(Priya Kapoor|सुनीता देवी|राम सिंह)$/).map(n => n.textContent);

  test('E1: a paused host is greyed, last in the list, and cannot be booked from the card', async () => {
    db.one('sitter_profiles', { id: IDS.priya }).is_paused = true;
    const onBook = jest.fn();
    render(<ExploreScreen city="Gurgaon" onBack={jest.fn()} onBook={onBook} />);
    await screen.findByText('सुनीता देवी');
    expect(screen.getAllByText('Not taking bookings right now')).toHaveLength(1);
    const order = nameOrder();
    expect(order[order.length - 1]).toBe('Priya Kapoor');
    const button = screen.getByRole('button', { name: 'Not taking bookings' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onBook).not.toHaveBeenCalled();
  });

  test('E2: with no dates chosen, free hosts carry no availability badge', async () => {
    render(<ExploreScreen city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} />);
    await screen.findByText('Priya Kapoor');
    expect(screen.queryByText('Busy on your dates')).toBeNull();
    expect(screen.queryByText('Free on your dates')).toBeNull();
    expect(screen.queryByText('Not taking bookings right now')).toBeNull();
  });
});

describe('A host pauses and resumes bookings from the Jobs screen', () => {
  test('P1: Pause bookings sets is_paused, the button flips, and Take bookings again undoes it', async () => {
    db.signInAs(IDS.priyaUser);
    render(<SitterDashboard city="Gurgaon" onBack={jest.fn()} />);
    await waitFor(() => expect(screen.queryByText('Loading your jobs...')).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: 'Pause bookings' }));
    expect(await screen.findByRole('button', { name: 'Take bookings again' })).toBeInTheDocument();
    expect(db.one('sitter_profiles', { id: IDS.priya }).is_paused).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Take bookings again' }));
    expect(await screen.findByRole('button', { name: 'Pause bookings' })).toBeInTheDocument();
    expect(db.one('sitter_profiles', { id: IDS.priya }).is_paused).toBe(false);
  });
});
