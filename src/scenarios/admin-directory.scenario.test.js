import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import AdminPanel from '../AdminPanel';
import { commissionText, hostStats, hostType, parentStats } from '../adminDirectory';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const DAY = 24 * 3600 * 1000;
const inDays = (n) => new Date(Date.now() + n * DAY).toISOString();
const fmt = (iso) => iso.slice(0, 10);

beforeEach(() => {
  db.reset(buildSeed());
  db.signInAs(IDS.admin);
});

async function openTab(label) {
  render(<AdminPanel />);
  const tab = await screen.findByText(label);
  fireEvent.click(tab);
}
const rowOf = (tableName, text) => within(screen.getByRole('table', { name: tableName })).getByText(text).closest('tr');
const cellsOf = (row) => within(row).getAllByRole('cell').map(c => c.textContent);

describe('Admin Parents tab', () => {
  test('P1: lists every non-host with pets and booking numbers, and leaves hosts out', async () => {
    await openTab(/^Parents \(4\)$/);
    await screen.findByRole('table', { name: 'Parents' });
    expect(within(screen.getByRole('table', { name: 'Parents' })).queryByText('Priya Kapoor')).toBeNull();

    const cells = cellsOf(rowOf('Parents', 'Ananya Sharma'));
    expect(cells[2]).toBe('Bruno');
    expect(cells[3]).toBe('3');
    expect(cells[4]).toBe('1');
    expect(cells[6]).toBe('Rs.400');
    expect(cells[7]).toBe('2');
  });

  test('P2: "No bookings yet" keeps only people who never booked; search also finds a pet name', async () => {
    await openTab(/^Parents \(4\)$/);
    await screen.findByRole('table', { name: 'Parents' });
    fireEvent.click(screen.getByRole('button', { name: 'No bookings yet' }));
    const table = screen.getByRole('table', { name: 'Parents' });
    expect(within(table).getByText('Fursday Admin')).toBeInTheDocument();
    expect(within(table).queryByText('Ananya Sharma')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'All parents' }));
    fireEvent.change(screen.getByLabelText('Search parents'), { target: { value: 'coco' } });
    const filtered = screen.getByRole('table', { name: 'Parents' });
    expect(within(filtered).getByText('Rohit Verma')).toBeInTheDocument();
    expect(within(filtered).queryByText('Ananya Sharma')).toBeNull();
  });

  test('P3: the drawer shows contact, pets, recent bookings and admin history', async () => {
    db.insert('admin_audit_logs', { admin_id: IDS.admin, action: 'send_message', resource_type: 'users', resource_id: IDS.ananya, reason: 'About your booking', status: 'success' });
    await openTab(/^Parents \(4\)$/);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Ananya Sharma' }));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('9810000001')).toBeInTheDocument();
    expect(within(drawer).getByText('ananya@test.example')).toBeInTheDocument();
    expect(within(drawer).getByText('Bruno · Labrador')).toBeInTheDocument();
    expect(within(drawer).getByText('FUR--FAR')).toBeInTheDocument();
    expect(await within(drawer).findByText('Message sent')).toBeInTheDocument();
  });

  test('P4: blocking needs a reason, calls the block function and shows the result', async () => {
    const flags = { [IDS.ananya]: { id: IDS.ananya, is_admin: false, is_blocked: false, blocked_reason: null } };
    const calls = [];
    db.onRpc('admin_people_flags', () => Object.values(flags));
    db.onRpc('admin_set_blocked', (a) => { calls.push(a); flags[a.target] = { ...flags[a.target], is_blocked: a.blocked, blocked_reason: a.reason }; return null; });
    await openTab(/^Parents \(4\)$/);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Ananya Sharma' }));
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Block' }));
    const confirm = within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Block' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Reason for blocking'), { target: { value: 'Abusive messages to hosts' } });
    fireEvent.click(confirm);
    expect(await screen.findByText('Ananya Sharma is blocked')).toBeInTheDocument();
    expect(calls).toEqual([{ target: IDS.ananya, blocked: true, reason: 'Abusive messages to hosts' }]);
    expect(await screen.findByText('Blocked: Abusive messages to hosts')).toBeInTheDocument();
  });

  test('P5: before migration 044 the tab still works and says what to run', async () => {
    await openTab(/^Parents \(4\)$/);
    expect(await screen.findByText('Run migration 044 in Supabase to block people from here.')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Parents' })).getByText('Ananya Sharma')).toBeInTheDocument();
  });

  test('P6: Message on a parent row opens the Messages tab with that person already chosen', async () => {
    await openTab(/^Parents \(4\)$/);
    fireEvent.click(await screen.findByRole('button', { name: 'Message Ananya Sharma' }));
    expect(await screen.findByLabelText('Message title')).toBeInTheDocument();
    expect(screen.getByText('Ananya Sharma')).toBeInTheDocument();
    expect(screen.getByText(/· Parent/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Find a person')).toBeNull();
  });
});

describe('Admin Hosts table: the details an admin needs', () => {
  test('H1: shows type, checks, services, earnings, commission, open requests and last job', async () => {
    await openTab(/^Hosts \(/);
    await screen.findByRole('table', { name: 'Hosts' });

    const priya = cellsOf(rowOf('Hosts', 'Priya Kapoor')).join(' | ');
    expect(priya).toContain('Walk');
    expect(priya).toContain('Phone ✗');
    expect(priya).toContain('KYC ✓');
    expect(priya).toContain('UPI ✓');
    expect(priya).toContain('30-min walk Rs.400 · Boarding Rs.1,200');
    expect(priya).toContain('Rs.340');
    expect(priya).toContain('15%');

    const sunita = cellsOf(rowOf('Hosts', 'सुनीता देवी')).join(' | ');
    expect(sunita).toContain('0% (Founding)');
    expect(cellsOf(rowOf('Hosts', 'सुनीता देवी'))[7]).toBe('1');
  });

  test('H2: a boarding host is labelled, and a Founding host shows the rate and end date', async () => {
    const end = inDays(60);
    Object.assign(db.one('sitter_profiles', { id: IDS.ram }), { provider_type: 'boarding', base_area: 'Sector 54', is_founding_sitter: true, founding_tier: 2, founding_pct: 5, founding_until: end });
    await openTab(/^Hosts \(/);
    await screen.findByRole('table', { name: 'Hosts' });
    const ram = cellsOf(rowOf('Hosts', 'राम सिंह')).join(' | ');
    expect(ram).toContain('Home boarding');
    expect(ram).toContain('Gurgaon · Sector 54');
    expect(ram).toContain('5% until ');
  });

  test('H3: Message on a host row opens Messages with the host chosen', async () => {
    await openTab(/^Hosts \(/);
    fireEvent.click(await screen.findByRole('button', { name: 'Message Priya Kapoor' }));
    expect(await screen.findByLabelText('Message title')).toBeInTheDocument();
    expect(screen.getByText('Priya Kapoor')).toBeInTheDocument();
    expect(screen.getByText(/· Host/)).toBeInTheDocument();
  });

  test('H4: the host drawer adds earnings, open requests, type and commission', async () => {
    await openTab(/^Hosts \(/);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Priya Kapoor' }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('Earned (net)')).toBeInTheDocument();
    expect(within(drawer).getByText('Open requests')).toBeInTheDocument();
    expect(within(drawer).getByText('Commission now').nextSibling.textContent).toBe('15%');
    expect(within(drawer).getByText('Host type').nextSibling.textContent).toBe('Walk');
    await waitFor(() => expect(within(drawer).getByRole('button', { name: /Message/ })).toBeInTheDocument());
  });
});

describe('Directory numbers', () => {
  const bookings = buildSeed().bookings;

  test('D1: parentStats counts totals, cancellations, value and open bookings', () => {
    const extra = [...bookings, { id: 'x', pet_parent_id: IDS.ananya, status: 'cancelled', gross_amount_paise: 40000, booking_date: '2026-01-01' }];
    const s = parentStats(IDS.ananya, extra);
    expect(s).toMatchObject({ total: 4, completed: 1, cancelled: 1, cancelRate: 25, bookedPaise: 40000, upcoming: 2 });
    expect(parentStats('nobody', extra)).toMatchObject({ total: 0, cancelRate: 0, lastBooking: null });
  });

  test('D2: hostStats sums the host share of completed jobs and counts pending requests', () => {
    const priya = { id: IDS.priya, is_founding_sitter: false };
    expect(hostStats(priya, bookings)).toMatchObject({ earnedPaise: 34000, open: 0 });
    expect(hostStats({ id: IDS.sunita, is_founding_sitter: true }, bookings)).toMatchObject({ earnedPaise: 0, open: 1 });
  });

  test('D3: host type and commission wording', () => {
    expect(hostType({})).toBe('Walk');
    expect(hostType({ provider_type: 'both' })).toBe('Walk + boarding');
    const until = inDays(30);
    expect(commissionText({ is_founding_sitter: true, founding_pct: 0, founding_until: until }, fmt)).toBe('0% until ' + fmt(until));
    expect(commissionText({ is_founding_sitter: true, founding_pct: 0, founding_until: inDays(-1) }, fmt)).toBe('15% (Founding ended)');
    expect(commissionText({ is_founding_sitter: false }, fmt)).toBe('15%');
  });
});
