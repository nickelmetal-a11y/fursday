import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import AdminBroadcast from '../AdminBroadcast';
import { payments } from '../testing/fakePayments';
import { sendAdminMessage, listAdminMessages } from '../paymentsClient';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));

beforeEach(() => {
  payments.reset();
  db.reset(buildSeed());
  db.signInAs(IDS.admin);
});

const open = async (view) => {
  render(<AdminBroadcast />);
  await screen.findByText('Send an announcement');
  if (view) fireEvent.click(screen.getByRole('button', { name: view }));
};

async function writeTo(name, title, body) {
  fireEvent.change(await screen.findByLabelText('Find a person'), { target: { value: name } });
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(name) }));
  fireEvent.change(screen.getByLabelText('Message title'), { target: { value: title } });
  fireEvent.change(screen.getByLabelText('Message text'), { target: { value: body } });
}

describe('Admin messages to one person', () => {
  test('M1: finds a person, sends, and shows what was delivered', async () => {
    await open('One person');
    await writeTo('Ananya', 'About your booking', 'We saw your booking and wanted to say hello.');
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText(/Sent to Ananya Sharma\. In the app: delivered\. Email: email is not set up/)).toBeInTheDocument();
    const note = db.one('notifications', { user_id: IDS.ananya, type: 'admin_message' });
    expect(note).toMatchObject({ title: 'About your booking', body: 'We saw your booking and wanted to say hello.' });
    expect(db.rows('admin_audit_logs', { action: 'send_message', resource_id: IDS.ananya })).toHaveLength(1);
    expect(screen.getByLabelText('Message title')).toHaveValue('');
  });

  test('M2: Send stays off until someone is chosen and the text is long enough', async () => {
    await open('One person');
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
    await writeTo('Ananya', 'Hi', 'Hello there, friend.');
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Message title'), { target: { value: 'Hello' } });
    expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
  });

  test('M3: only an admin can send or read receipts', async () => {
    db.signInAs(IDS.ananya);
    await expect(sendAdminMessage(IDS.priyaUser, 'Hello there', 'A message from a parent')).rejects.toMatchObject({ status: 403 });
    await expect(listAdminMessages()).rejects.toMatchObject({ status: 403 });
    expect(db.rows('notifications', { type: 'admin_message' })).toHaveLength(0);
  });

  test('M4: the server refuses a short title, a short message and an unknown person', async () => {
    await expect(sendAdminMessage(IDS.ananya, 'Hi', 'A proper message body')).rejects.toMatchObject({ status: 400, code: 'bad_title' });
    await expect(sendAdminMessage(IDS.ananya, 'A title', 'Hey')).rejects.toMatchObject({ status: 400, code: 'bad_body' });
    await expect(sendAdminMessage('no-such-person-123', 'A title', 'A proper message body')).rejects.toMatchObject({ status: 404 });
  });

  test('M5: Sent messages shows "Not read yet", then "Read" once the person opens it', async () => {
    await sendAdminMessage(IDS.ananya, 'About your booking', 'We saw your booking and wanted to say hello.');
    await open('Sent messages');

    const table = await screen.findByRole('table', { name: 'Messages to one person' });
    const row = within(table).getByText('Ananya Sharma').closest('tr');
    expect(within(row).getByText('About your booking')).toBeInTheDocument();
    expect(within(row).getByText('In app')).toBeInTheDocument();
    expect(within(row).getByText('No email')).toBeInTheDocument();
    expect(within(row).getByText('Not read yet')).toBeInTheDocument();

    Object.assign(db.one('notifications', { user_id: IDS.ananya, type: 'admin_message' }), { read: true, read_at: '2026-12-08T10:30:00' });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'Messages to one person' })).getByText(/^Read /)).toBeInTheDocument());
    expect(within(screen.getByRole('table', { name: 'Messages to one person' })).queryByText('Not read yet')).toBeNull();
  });

  test('M6: an emailed message shows the Email receipt', async () => {
    await sendAdminMessage(IDS.ananya, 'About your booking', 'We saw your booking and wanted to say hello.');
    Object.assign(db.one('notifications', { type: 'admin_message' }), { emailed_at: '2026-12-08T09:00:00', pushed_at: '2026-12-08T09:00:01' });
    await open('Sent messages');
    const row = (await screen.findByText('Ananya Sharma')).closest('tr');
    expect(within(row).getByText('Email')).toBeInTheDocument();
    expect(within(row).getByText('Phone alert')).toBeInTheDocument();
    expect(within(row).queryByText('No email')).toBeNull();
  });

  test('M7: group announcements show how many people were reached and how many read', async () => {
    const stamp = '2026-12-08T08:00:00';
    [[IDS.ananya, true], [IDS.rohit, false], [IDS.priyaUser, true]].forEach(([id, read], i) => {
      db.insert('notifications', { user_id: id, type: 'announcement', title: 'Diwali week hours', body: 'We are open all week.', read, sent_at: '2026-12-08T08:00:0' + i });
    });
    db.insert('notifications', { user_id: IDS.ananya, type: 'announcement', title: 'Older notice', body: 'From last month.', read: false, sent_at: '2026-11-01T08:00:00' });
    await open('Sent messages');

    const table = await screen.findByRole('table', { name: 'Group announcements' });
    const diwali = within(table).getByText('Diwali week hours').closest('tr');
    expect(within(diwali).getByText('3 people')).toBeInTheDocument();
    expect(within(diwali).getByText('2 of 3 (67%)')).toBeInTheDocument();
    const older = within(table).getByText('Older notice').closest('tr');
    expect(within(older).getByText('1 person')).toBeInTheDocument();
    expect(stamp).toBeTruthy();
  });

  test('M8: the group message screen still works as before', async () => {
    await open();
    expect(screen.getByRole('radiogroup', { name: 'Audience' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Group message' })).toHaveAttribute('aria-pressed', 'true');
  });
});
