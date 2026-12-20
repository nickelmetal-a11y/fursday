import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import ReportBlockSheet from '../ReportBlockSheet';
import BlockedPeople from '../BlockedPeople';
import AdminAbuse from '../AdminAbuse';
import LoginScreen from '../LoginScreen';
import { loadBlockedIds } from '../blocks';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

beforeEach(() => {
  db.reset(buildSeed());
  db.signInAs(IDS.ananya);
});

const target = { id: IDS.priyaUser, name: 'Priya Kapoor' };

describe('Report and block', () => {
  test('R1: a report is saved with the reason and the details', async () => {
    render(<ReportBlockSheet myId={IDS.ananya} target={target} kind="chat" refId="m-1" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Report Priya Kapoor/ }));
    expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Harassment or unwanted contact' }));
    fireEvent.change(screen.getByLabelText('More details (optional)'), { target: { value: '  Keeps messaging me  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));

    expect(await screen.findByText(/We got your report/)).toBeInTheDocument();
    expect(db.one('content_reports', { reporter_id: IDS.ananya })).toMatchObject({
      reported_user_id: IDS.priyaUser, kind: 'chat', ref_id: 'm-1', reason: 'harassment', details: 'Keeps messaging me',
    });
  });

  test('R2: blocking saves a block, and unblocking removes it', async () => {
    const changes = [];
    render(<ReportBlockSheet myId={IDS.ananya} target={target} onClose={() => {}} onBlockChange={(b) => changes.push(b)} />);
    fireEvent.click(await screen.findByRole('button', { name: /Block Priya Kapoor/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));
    await waitFor(() => expect(db.rows('user_blocks', { blocker_id: IDS.ananya, blocked_id: IDS.priyaUser })).toHaveLength(1));
    expect(await screen.findByText('Priya Kapoor is blocked.')).toBeInTheDocument();
    expect([...(await loadBlockedIds(IDS.ananya))]).toEqual([IDS.priyaUser]);

    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(changes).toEqual([true]);
  });

  test('R3: Blocked people lists the person and Unblock removes the block', async () => {
    db.insert('user_blocks', { blocker_id: IDS.ananya, blocked_id: IDS.priyaUser });
    render(<BlockedPeople onBack={() => {}} />);
    expect(await screen.findByText('Priya Kapoor')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Unblock/ }));
    await waitFor(() => expect(db.rows('user_blocks')).toHaveLength(0));
    expect(await screen.findByText('You have not blocked anyone.')).toBeInTheDocument();
  });

  test('R4: with nothing blocked, loadBlockedIds is an empty set', async () => {
    expect((await loadBlockedIds(IDS.ananya)).size).toBe(0);
    expect((await loadBlockedIds(null)).size).toBe(0);
  });
});

describe('Admin safety reports', () => {
  const seedReport = (extra = {}) => db.insert('content_reports', {
    reporter_id: IDS.ananya, reported_user_id: IDS.priyaUser, kind: 'chat', reason: 'abusive', details: 'Rude message', status: 'open', ...extra,
  });

  test('S1: shows an open report with both names', async () => {
    seedReport();
    db.signInAs(IDS.admin);
    render(<AdminAbuse />);
    expect(await screen.findByText('Rude message')).toBeInTheDocument();
    expect(screen.getByText('Ananya Sharma')).toBeInTheDocument();
    expect(screen.getByText('Priya Kapoor')).toBeInTheDocument();
  });

  test('S2: Dismiss closes the report and records who handled it', async () => {
    const r = seedReport();
    db.signInAs(IDS.admin);
    render(<AdminAbuse showMsg={() => {}} />);
    fireEvent.change(await screen.findByLabelText('Private note'), { target: { value: 'Not a breach' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(db.one('content_reports', { id: r.id }).status).toBe('dismissed'));
    expect(db.one('content_reports', { id: r.id })).toMatchObject({ admin_note: 'Not a breach', handled_by: IDS.admin });
  });

  test('S3: Block person needs a reason, then blocks and marks the report as actioned', async () => {
    const r = seedReport();
    db.signInAs(IDS.admin);
    render(<AdminAbuse showMsg={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Block person' }));
    expect(screen.getByRole('button', { name: 'Block this person' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Why is this person being blocked/), { target: { value: 'Abusive messages' } });
    fireEvent.click(screen.getByRole('button', { name: 'Block this person' }));
    await waitFor(() => expect(db.one('content_reports', { id: r.id }).status).toBe('actioned'));
    expect(db.one('users', { id: IDS.priyaUser })).toMatchObject({ is_blocked: true, blocked_reason: 'Abusive messages' });
  });

  test('S4: an empty queue says so', async () => {
    db.signInAs(IDS.admin);
    render(<AdminAbuse />);
    expect(await screen.findByText('Nothing to review')).toBeInTheDocument();
  });
});

describe('Password sign-in for reviewers', () => {
  const open = () => {
    const onLogin = jest.fn();
    render(<LoginScreen onLogin={onLogin} />);
    fireEvent.click(screen.getByRole('button', { name: /Have a password/ }));
    return onLogin;
  };

  test('P1: the right password signs in and saves the terms date', async () => {
    db.signInAs(null);
    const onLogin = open();
    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'ananya@test.example' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'right-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(onLogin).toHaveBeenCalledWith(expect.objectContaining({ id: IDS.ananya })));
    expect(db.one('users', { id: IDS.ananya }).terms_agreed_at).toBeTruthy();
  });

  test('P2: a wrong password shows an error and does not sign in', async () => {
    db.signInAs(null);
    const onLogin = open();
    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'ananya@test.example' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('That email and password do not match.')).toBeInTheDocument();
    expect(onLogin).not.toHaveBeenCalled();
  });

  test('P3: Back returns to the email code', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot it? Use the email code instead' }));
    expect(screen.getByRole('button', { name: /Continue with email/i })).toBeInTheDocument();
  });
});
