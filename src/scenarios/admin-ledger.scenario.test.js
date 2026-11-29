// Admin → Ledger: every booking's money with its history, flags for rows that
// don't add up, and a correction that keeps the old value and the reason.
import React from 'react';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import AdminLedger from '../AdminLedger';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

const SLOW = { timeout: 8000 };
const booking = (id, extra) => db.insert('bookings', {
  id, booking_ref: 'FUR-' + id.toUpperCase(), pet_parent_id: IDS.ananya, sitter_id: IDS.priya, service_type: 'walk30', booking_date: '2027-01-15',
  time_slot: '07:00 AM', gross_amount_paise: 40000, sitter_payout_paise: 40000, users: { name: 'Ananya Sharma' }, ...extra,
});

function renderLedger() {
  const sitters = db.table('sitter_profiles').map(s => ({ ...s, users: { name: db.one('users', { id: s.user_id })?.name } }));
  const props = { sitters, showMsg: jest.fn(), onChanged: jest.fn() };
  const view = render(<AdminLedger bookings={db.table('bookings')} {...props} />);
  return { ...view, props, rerender: () => view.rerender(<AdminLedger bookings={[...db.table('bookings')]} {...props} />) };
}

beforeEach(() => {
  db.reset(buildSeed());
  db.table('bookings').splice(0);
  db.signInAs(IDS.admin);
  booking('done', { status: 'completed', payment_status: 'held', payment_mode: 'test', payout_status: 'ready' });
  ['authorized', 'captured', 'released'].forEach(kind => db.insert('payment_events', { booking_id: 'done', kind, amount_paise: 40000 }));
  booking('owed', { status: 'cancelled', payment_status: 'paid', refund_percentage: 100, refund_amount_paise: 40000, refunded_amount_paise: 0 });
  db.insert('payment_events', { booking_id: 'owed', kind: 'refund_due', amount_paise: 40000, note: 'Refund by hand: 100% refund (moderate policy). Plans changed' });
});

test('totals and rows show where the money went; a refund still owed is flagged', async () => {
  renderLedger();
  const table = await screen.findByRole('table', { name: 'Money ledger' }, SLOW);
  expect(within(screen.getByText('Charged to parents').parentElement).getByText('Rs.800')).toBeInTheDocument();
  expect(within(screen.getByText('Refunds still owed').parentElement).getByText('Rs.400')).toBeInTheDocument();
  expect(within(screen.getByText('Fursday keeps').parentElement).getByText('Rs.60')).toBeInTheDocument();
  const done = within(table).getByText('FUR-DONE').closest('tr');
  expect(done).toHaveTextContent('Rs.400Rs.0Rs.340Rs.60Ready to pay');

  fireEvent.click(screen.getByRole('button', { name: 'Needs a look' }));
  expect(within(table).queryByText('FUR-DONE')).toBeNull();
  expect(within(table).getByLabelText('1 to check')).toBeInTheDocument();
});

test('the admin records a refund sent by hand; the history keeps the old value and the reason', async () => {
  const { rerender, props } = renderLedger();
  fireEvent.click(await screen.findByRole('button', { name: 'FUR-OWED' }, SLOW));
  const drawer = screen.getByRole('dialog');
  expect(within(drawer).getByText('Refund of Rs.400 still to send')).toBeInTheDocument();
  expect(within(drawer).getByText('Refund owed (send by hand)')).toBeInTheDocument();

  fireEvent.change(within(drawer).getByLabelText('What to change'), { target: { value: 'refunded_amount_paise' } });
  fireEvent.change(within(drawer).getByLabelText('New value'), { target: { value: '400' } });
  const save = within(drawer).getByRole('button', { name: 'Save correction' });
  expect(save).toBeDisabled();
  fireEvent.change(within(drawer).getByLabelText('Reason (kept in the history)'), { target: { value: 'Sent by UPI, ref 4412' } });
  fireEvent.click(save);
  expect(screen.getByText(/FUR-OWED: Refund sent \(Rs\.\) from Rs\.0 to Rs\.400\. Reason: Sent by UPI, ref 4412/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Yes, save it' }));

  await waitFor(() => expect(props.showMsg).toHaveBeenCalledWith('Refund sent (Rs.) changed to Rs.400 ✓'));
  expect(db.one('bookings', { id: 'owed' }).refunded_amount_paise).toBe(40000);
  expect(db.rows('payment_events', { booking_id: 'owed', kind: 'adjusted' }).map(e => e.note)).toEqual(['refunded_amount_paise: Rs.0 → Rs.400; payment_status: paid → refunded. Reason: Sent by UPI, ref 4412 (by admin@test.example)']);
  rerender();
  expect(await within(screen.getByRole('dialog')).findByText('Corrected by admin', {}, SLOW)).toBeInTheDocument();
  expect(within(screen.getByRole('dialog')).queryByText('Refund of Rs.400 still to send')).toBeNull();
});
