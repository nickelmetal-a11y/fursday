import React, { useState } from 'react';
import { supabase } from './supabase';
import { color, font, radius } from './theme';
import { A, ConfirmDialog, fmtDate, rsPaise } from './AdminUI';

export const NEEDS_042 = 'Run migration 042 in Supabase to delete accounts from here.';
export const rpcProblem = (error) => (error.code === 'PGRST202' ? NEEDS_042 : error.message);
const tableName = (t) => (t === 'auth.users' ? 'sign-in accounts' : t.replace(/^public\./, '').replace(/_/g, ' '));
const addRows = (a, b) => { const out = { ...a }; Object.entries(b || {}).forEach(([k, v]) => { out[k] = (out[k] || 0) + Number(v); }); return out; };

// Deleting accounts, shared by People and Hosts. Step 1 counts what would go
// (nothing changes); step 2, after the admin confirms, deletes. The database
// refuses admins, yourself and accounts with real payments.
// targets: [{ id: users.id, name }]. onMessage(text, isError).
export function useAccountDelete({ onMessage, onDone }) {
  const [del, setDel] = useState(null);

  const start = async (targets, title, note) => {
    onMessage('');
    let rows = {};
    for (const t of targets) {
      const { data, error } = await supabase.rpc('admin_delete_account', { target: t.id, really: false });
      if (error) { onMessage('Could not delete ' + (t.name || 'this account') + ': ' + rpcProblem(error), true); return; }
      rows = addRows(rows, data?.rows);
    }
    setDel({ targets, title, note, rows });
  };

  const run = async () => {
    setDel(d => ({ ...d, busy: true }));
    const failed = [];
    for (const t of del.targets) {
      const { error } = await supabase.rpc('admin_delete_account', { target: t.id, really: true, note: del.note || null });
      if (error) failed.push((t.name || t.id) + ': ' + rpcProblem(error));
    }
    const done = del.targets.length - failed.length;
    setDel(null);
    if (failed.length) onMessage('Could not delete ' + failed.join('; ') + (done ? ' (' + done + ' deleted)' : ''), true);
    else onMessage(done === 1 ? 'Account deleted' : done + ' accounts deleted');
    onDone();
  };

  const rowList = del ? Object.entries(del.rows).sort((a, b) => b[1] - a[1]) : [];
  const dialog = del && (
    <ConfirmDialog title={del.title} tone="danger" confirmLabel="Yes, delete for good" busy={del.busy} onCancel={() => setDel(null)} onConfirm={run}>
      <div>This can't be undone. It removes {del.targets.length === 1 ? 'the account' : 'the accounts'} and everything linked:</div>
      {rowList.length === 0 ? <div style={A.muted}>No other records.</div> : (
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          {rowList.map(([t, n]) => <li key={t}>{n} {tableName(t)}</li>)}
        </ul>
      )}
      <div style={{ ...A.muted, marginTop: 8 }}>Uploaded photos stay in storage.</div>
    </ConfirmDialog>
  );
  return { start, dialog };
}

const OPEN_STATUSES = ['pending', 'confirmed', 'active'];
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
export const upcomingFor = (hostId, bookings) => (bookings || [])
  .filter(b => b.sitter_id === hostId && OPEN_STATUSES.includes(b.status) && (b.booking_date || today()) >= today())
  .sort((a, b) => String(a.booking_date).localeCompare(String(b.booking_date)));

// Suspending a host: a reason (shown to the host) and what to do with their
// upcoming bookings. Cancelling refunds the parents in full.
export function SuspendDialog({ host, bookings, busy, onCancel, onConfirm }) {
  const upcoming = upcomingFor(host.id, bookings);
  const [reason, setReason] = useState('');
  const [cancel, setCancel] = useState(true);
  const ok = reason.trim().length >= 5;
  return (
    <ConfirmDialog title={'Suspend ' + (host.users?.name || 'this host') + '?'} tone="danger" confirmLabel="Suspend host" busy={busy} disabled={!ok}
      onCancel={onCancel} onConfirm={() => onConfirm({ reason: reason.trim(), cancel: cancel ? upcoming : [] })}>
      <div style={A.stack(10)}>
        <div>They disappear from search and can't take or start jobs until you reinstate them.</div>
        <label style={{ display: 'block' }}>
          <span style={{ fontWeight: 600, fontSize: font.sm }}>Reason (the host sees this)</span>
          <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3} aria-label="Reason for suspending"
            placeholder="e.g. Two parents reported late arrivals. Please call support."
            style={{ width: '100%', boxSizing: 'border-box', marginTop: 4, padding: 10, borderRadius: radius.md, border: '1px solid ' + color.line, fontFamily: 'inherit', fontSize: font.md }} />
        </label>
        {upcoming.length === 0 ? <div style={A.muted}>No upcoming bookings.</div> : (
          <div style={A.stack(6)}>
            <div style={{ fontWeight: 600, fontSize: font.sm }}>{upcoming.length} upcoming {upcoming.length === 1 ? 'booking' : 'bookings'}</div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: font.sm }}>
              {upcoming.map(b => <li key={b.id}>{b.booking_ref} · {fmtDate(b.booking_date)} · {b.users?.name || 'Parent'} · {rsPaise(b.gross_amount_paise)}</li>)}
            </ul>
            <label style={{ ...A.row(8), fontSize: font.sm }}>
              <input type="checkbox" checked={cancel} onChange={e => setCancel(e.target.checked)} />
              Cancel them with a full refund and tell the parents
            </label>
            {!cancel && <div style={{ ...A.muted, fontSize: font.sm }}>Then move each one to another host from the Bookings tab.</div>}
          </div>
        )}
      </div>
    </ConfirmDialog>
  );
}
