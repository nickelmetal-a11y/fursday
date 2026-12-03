import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { color, font, ui } from './theme';
import Icon from './ui/Icon';
import { A, Badge, ChipGroup, ConfirmDialog, DataTable, EmptyState, LoadMore, Notice, SearchBox, SectionHeader, Skeleton, Toolbar, fmtDate, usePaged } from './AdminUI';

const daysOpen = (iso) => Math.floor((Date.now() - new Date(iso)) / 86400000);

const NEEDS_042 = 'Run migration 042 in Supabase to delete accounts from here.';
const rpcProblem = (error) => (error.code === 'PGRST202' ? NEEDS_042 : error.message);
const tableName = (t) => (t === 'auth.users' ? 'sign-in accounts' : t.replace(/^public\./, '').replace(/_/g, ' '));
const addRows = (a, b) => { const out = { ...a }; Object.entries(b || {}).forEach(([k, v]) => { out[k] = (out[k] || 0) + Number(v); }); return out; };

// People on the platform, plus the account deletion queue (Apple 5.1.1 / DPDP:
// a request must be acted on within 30 days, so the oldest is shown first).
export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [sitterByUser, setSitterByUser] = useState({});
  const [bookingCounts, setBookingCounts] = useState({});
  const [deletions, setDeletions] = useState([]);
  const [contacts, setContacts] = useState({});
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('all');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [tests, setTests] = useState({ list: [], problem: '' });
  const [del, setDel] = useState(null);

  const load = async () => {
    setLoading(true);
    const [{ data: u }, { data: sp }, { data: bk }, { data: dq }, test] = await Promise.all([
      supabase.from('users').select('id, name, created_at, city_id').order('created_at', { ascending: false }),
      supabase.from('sitter_profiles').select('id, user_id, status'),
      supabase.from('bookings').select('pet_parent_id, status'),
      supabase.from('account_deletion_requests').select('*').eq('status', 'requested').order('requested_at', { ascending: true }),
      supabase.rpc('admin_test_accounts'),
    ]);
    setUsers(u || []);
    setSitterByUser(Object.fromEntries((sp || []).map(s => [s.user_id, s])));
    const counts = {};
    (bk || []).forEach(b => { counts[b.pet_parent_id] = (counts[b.pet_parent_id] || 0) + 1; });
    setBookingCounts(counts);
    setDeletions(dq || []);
    setTests(test.error ? { list: [], problem: rpcProblem(test.error) } : { list: test.data || [], problem: '' });
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const showContact = async (id) => {
    const { data } = await supabase.rpc('get_user_contact', { target_id: id });
    setContacts(c => ({ ...c, [id]: data?.[0] || { phone: null, email: null } }));
  };

  const completeDeletion = async (req) => {
    setConfirm(null);
    const { error } = await supabase.from('account_deletion_requests').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', req.id);
    if (error) { setMsg('Could not update: ' + error.message); return; }
    setMsg('Deletion marked as completed');
    load();
  };

  // Step 1 counts what would go (nothing changes); step 2, after the admin
  // confirms, deletes. The database refuses admins, yourself and real payments.
  const previewDelete = async (targets, title, note) => {
    setMsg('');
    let rows = {};
    for (const t of targets) {
      const { data, error } = await supabase.rpc('admin_delete_account', { target: t.id, really: false });
      if (error) { setMsg('Could not delete ' + (t.name || 'this account') + ': ' + rpcProblem(error)); return; }
      rows = addRows(rows, data?.rows);
    }
    setDel({ targets, title, note, rows });
  };

  const runDelete = async () => {
    setDel(d => ({ ...d, busy: true }));
    const failed = [];
    for (const t of del.targets) {
      const { error } = await supabase.rpc('admin_delete_account', { target: t.id, really: true, note: del.note || null });
      if (error) failed.push((t.name || t.id) + ': ' + rpcProblem(error));
    }
    const done = del.targets.length - failed.length;
    setDel(null);
    setMsg(failed.length ? 'Could not delete ' + failed.join('; ') + (done ? ' (' + done + ' deleted)' : '')
      : (done === 1 ? 'Account deleted' : done + ' accounts deleted'));
    load();
  };

  const nameById = useMemo(() => Object.fromEntries(users.map(u => [u.id, u.name])), [users]);
  const q = query.trim().toLowerCase();
  const filtered = users.filter(u => {
    const isSitter = !!sitterByUser[u.id];
    if (role === 'sitter' && !isSitter) return false;
    if (role === 'parent' && isSitter) return false;
    return !q || (u.name || '').toLowerCase().includes(q) || (contacts[u.id]?.email || '').toLowerCase().includes(q);
  });
  const paged = usePaged(filtered, 50, role + '|' + q);

  if (loading) return <Skeleton rows={6} label="Loading people..." />;

  const columns = [
    { key: 'name', label: 'Name', render: u => <span style={{ fontWeight: 600 }}>{u.name || '—'}</span> },
    { key: 'role', label: 'Role', nowrap: true, render: u => (sitterByUser[u.id] ? <span>{'Host · ' + sitterByUser[u.id].status}</span> : <span>Pet parent</span>) },
    { key: 'joined', label: 'Joined', nowrap: true, render: u => fmtDate(u.created_at) },
    { key: 'bookings', label: 'Bookings', align: 'right', render: u => bookingCounts[u.id] || 0 },
    { key: 'contact', label: 'Contact', render: u => {
      const c = contacts[u.id];
      return c ? <span style={{ fontSize: font.sm }}>{c.phone || 'no phone'} · {c.email || 'no email'}</span>
        : <button onClick={() => showContact(u.id)} style={A.small}><Icon name="eye" size={14} />Show</button>;
    } },
    { key: 'delete', label: '', align: 'right', render: u => (
      <button onClick={() => previewDelete([u], 'Delete ' + (u.name || 'this account') + '?')} style={A.smallDanger} aria-label={'Delete ' + (u.name || 'account')}>Delete</button>
    ) },
  ];
  const rowList = del ? Object.entries(del.rows).sort((a, b) => b[1] - a[1]) : [];

  return (
    <div style={A.stack(16)}>
      {msg && <Notice tone={msg.startsWith('Could not') ? 'danger' : 'success'} icon="check">{msg}</Notice>}

      <section style={ui.card}>
        <SectionHeader title={'Test accounts (' + tests.list.length + ')'} subtitle="Fake parents and hosts: @example.com email, or (TEST) in the name. Admins and @fursday.in accounts are never included."
          action={tests.list.length > 0 && <button onClick={() => previewDelete(tests.list, 'Delete all ' + tests.list.length + ' test accounts?')} style={A.smallDanger}>Delete all test accounts</button>} />
        {tests.problem ? <Notice tone="warning" icon="info">{tests.problem}</Notice>
          : tests.list.length === 0 ? <div style={A.muted}>No test accounts left.</div>
          : <div style={{ fontSize: font.sm, color: color.text, lineHeight: 1.6 }}>{tests.list.map(t => t.name || t.email).join(' · ')}</div>}
      </section>

      <section style={ui.card}>
        <SectionHeader title={'Account deletion requests (' + deletions.length + ')'} subtitle="Must be completed within 30 days of the request. Oldest first." />
        {deletions.length === 0 && <div style={A.muted}>No open requests.</div>}
        {deletions.map((d, i) => {
          const age = daysOpen(d.requested_at);
          return (
            <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i ? `1px solid ${color.line}` : 'none', flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ ...A.row(6), fontSize: font.md, fontWeight: 600 }}>{nameById[d.user_id] || d.user_id}{age >= 25 && <Badge tone="danger" icon="clock">Due soon</Badge>}</div>
                <div style={{ fontSize: font.sm, color: age >= 25 ? color.danger : color.muted }}>Requested {fmtDate(d.requested_at)} · {age} days ago{age >= 25 ? ' · due within 30 days' : ''}</div>
                {d.reason && <div style={{ fontSize: font.sm, color: color.text, marginTop: 2 }}>“{d.reason}”</div>}
              </div>
              <div style={A.row(6)}>
                <button onClick={() => previewDelete([{ id: d.user_id, name: nameById[d.user_id] }], 'Delete ' + (nameById[d.user_id] || 'this account') + '?', 'Deletion request from ' + fmtDate(d.requested_at))} style={A.smallDanger}>Delete account</button>
                <button onClick={() => setConfirm(d)} style={A.small}>Mark deleted</button>
              </div>
            </div>
          );
        })}
      </section>

      <section>
        <SectionHeader title="People" />
        <Toolbar>
          <SearchBox label="Search people" value={query} onChange={setQuery} placeholder="Search by name" />
          <ChipGroup label="Filter by role" value={role} onChange={setRole}
            options={[{ id: 'all', label: 'Everyone' }, { id: 'parent', label: 'Pet parents' }, { id: 'sitter', label: 'Hosts' }]} />
        </Toolbar>
        {filtered.length === 0 ? <EmptyState icon="users" title="Nobody matches" /> : <>
          <DataTable label="People" columns={columns} rows={paged.visible} />
          <LoadMore paged={paged} total={filtered.length} />
        </>}
      </section>

      {del && (
        <ConfirmDialog title={del.title} tone="danger" confirmLabel="Yes, delete for good" busy={del.busy} onCancel={() => setDel(null)} onConfirm={runDelete}>
          <div>This can't be undone. It removes {del.targets.length === 1 ? 'the account' : 'the accounts'} and everything linked:</div>
          {rowList.length === 0 ? <div style={A.muted}>No other records.</div> : (
            <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              {rowList.map(([t, n]) => <li key={t}>{n} {tableName(t)}</li>)}
            </ul>
          )}
          <div style={{ ...A.muted, marginTop: 8 }}>Uploaded photos stay in storage.</div>
        </ConfirmDialog>
      )}

      {confirm && (
        <ConfirmDialog title="Mark this deletion as done?" tone="danger" confirmLabel="Yes, mark deleted" onCancel={() => setConfirm(null)} onConfirm={() => completeDeletion(confirm)}>
          Do this only after {nameById[confirm.user_id] || 'this person'}'s personal data has been removed.
        </ConfirmDialog>
      )}
    </div>
  );
}
