// "Get ready": three things to prepare on a confirmed booking that has not started.
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import BookingsDashboard from '../BookingsDashboard';
import PreStayChecklist from '../ui/PreStayChecklist';
import { useLanguage } from '../i18n';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const SLOW = { timeout: 8000 };
let setLang;
function Probe() { setLang = useLanguage().setLang; return null; }
afterEach(() => { if (setLang) act(() => setLang('en')); });

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
});

describe('Get ready checklist', () => {
  test('P1: a confirmed walk shows the three visit rows with the host name, none ticked', () => {
    render(<PreStayChecklist booking={{ id: 'b1', service_type: 'walk30' }} hostName="Priya" />);
    const region = screen.getByRole('region', { name: 'Get ready' });
    expect(within(region).getAllByRole('checkbox')).toHaveLength(3);
    expect(within(region).getByText('0 of 3 ready')).toBeInTheDocument();
    expect(within(region).getByText("Keep your baby's leash, food and bowls where Priya can find them")).toBeInTheDocument();
    expect(within(region).getByText(/Share it only after you check it is Priya/)).toBeInTheDocument();
  });

  test('P2: a boarding or daycare booking gets the packing rows instead', () => {
    render(<PreStayChecklist booking={{ id: 'b2', service_type: 'boarding' }} hostName="Priya" />);
    expect(screen.getByText("Pack your baby's food, bowls and a favourite toy or blanket")).toBeInTheDocument();
    expect(screen.getByText(/Tell Priya the feeding times/)).toBeInTheDocument();
    expect(screen.queryByText(/leash/)).toBeNull();
  });

  test('P3: ticks count up, can be undone, and are remembered for that booking only', () => {
    const { unmount } = render(<PreStayChecklist booking={{ id: 'b3', service_type: 'walk30' }} hostName="Priya" />);
    const boxes = screen.getAllByRole('checkbox');
    fireEvent.click(boxes[0]);
    fireEvent.click(boxes[2]);
    expect(screen.getByText('2 of 3 ready')).toBeInTheDocument();
    expect(boxes[0]).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(boxes[2]);
    expect(screen.getByText('1 of 3 ready')).toBeInTheDocument();
    unmount();

    render(<PreStayChecklist booking={{ id: 'b3', service_type: 'walk30' }} hostName="Priya" />);
    expect(screen.getByText('1 of 3 ready')).toBeInTheDocument();
    unmount();
    render(<PreStayChecklist booking={{ id: 'other', service_type: 'walk30' }} hostName="Priya" />);
    expect(screen.getByText('0 of 3 ready')).toBeInTheDocument();
  });

  test('P4: it appears on a confirmed booking that has not started, and not on a started one', async () => {
    db.signInAs(IDS.ananya);
    const { unmount } = render(<BookingsDashboard onBack={() => {}} city="Gurgaon" onNav={() => {}} onPayNow={jest.fn()} />);
    expect((await screen.findAllByRole('region', { name: 'Get ready' }, SLOW)).length).toBeGreaterThan(0);
    unmount();

    db.rows('bookings', { pet_parent_id: IDS.ananya, status: 'confirmed' }).forEach(b => { b.start_verified_at = '2027-01-01T01:00:00Z'; });
    render(<BookingsDashboard onBack={() => {}} city="Gurgaon" onNav={() => {}} onPayNow={jest.fn()} />);
    await screen.findAllByText(/Priya|सुनीता|राम/, {}, SLOW);
    expect(screen.queryByRole('region', { name: 'Get ready' })).toBeNull();
  });

  test('P5: the rows are in Hindi when the language is Hindi', () => {
    render(<Probe />);
    act(() => setLang('hi'));
    render(<PreStayChecklist booking={{ id: 'b5', service_type: 'daycare' }} hostName="प्रिया" />);
    expect(screen.getByText('3 में से 0 तैयार')).toBeInTheDocument();
    expect(screen.getByText('प्रिया को खाने का समय, दवा और अपने डॉक्टर की जानकारी बता दें')).toBeInTheDocument();
  });
});
