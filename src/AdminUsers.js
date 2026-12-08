import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { color, font, ui } from './theme';
import Icon from './ui/Icon';
import { rpcProblem, useAccountDelete } from './AdminAccountActions';
import { A, Badge, ChipGroup, ConfirmDialog, DataTable, EmptyState, LoadMore, Notice, SearchBox, SectionHeader, Skeleton, Toolbar, fmtDate, usePaged, updateById } from './AdminUI';

const daysOpen = (iso) => Math.floor((Date.now() - new Date(iso)) / 86400000);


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
  const [flags, setFlags] = useState({ byId: {}, problem: '' });
  const [roleDialog, setRoleDialog] = useState(null); // { kind: 'block'|'unblock'|'admin'|'unadmin', user }
  const [blockReason, setBlockReason] = useState('');
  const [roleBusy, setRoleBusy] = useState(false);
  const [me, setMe] = useState(null);

  const load = async () => {
    setLoading(true);
    const [{ data: u }, { data: sp }, { data: bk }, { data: dq }, test, fl, { data: { user: self } }] = await Promise.all([
      supabase.from('users').select('id, name, created_at, city_id').order('created_at', { ascending: false }),
      supabase.from('sitter_profiles').select('id, user_id, status'),
      supabase.from('bookings').select('pet_parent_id, status'),
      supabase.from('account_deletion_requests').select('*').eq('status', 'requested').order('requested_at', { ascending: true }),
      supabase.rpc('admin_test_accounts'),
      supabase.rpc('admin_people_flags'),
      supabase.auth.getUser(),
    ]);
    setUsers(u || []);
    setSitterByUser(Object.fromEntries((sp || []).map(s => [s.user_id, s])));
    const counts = {};
    (bk || []).forEach(b => { counts[b.pet_parent_id] = (counts[b.pet_parent_id] || 0) + 1; });
    setBookingCounts(counts);
    setDeletions(dq || []);
    setTests(test.error ? { list: [], problem: rpcProblem(test.error) } : { list: test.data || [], problem: '' });
    setFlags(fl.error ? { byId: {}, problem: fl.error.code === 'PGRST202' ? 'Run migration 044 in Supabase to block people and manage admins from here.' : fl.error.message }
      : { byId: Object.fromEntries((fl.data || []).map(f => [f.id, f])), problem: '' });
    setMe(self?.id || null);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const showContact = async (id) => {
    const { data } = await supabase.rpc('get_user_contact', { target_id: id });
    setContacts(c => ({ ...c, [id]: data?.[0] || { phone: null, email: null } }));
  };

  const completeDeletion = async (req) => {
    setConfirm(null);
    const { error } = await updateById('account_deletion_requests', req.id, { status: 'completed', completed_at: new Date().toISOString() });
    if (error) { setMsg('Could not update: ' + error.message); return; }
    setMsg('Deletion marked as completed');
    load();
  };

  const deleter = useAccountDelete({ onMessage: (text) => setMsg(text), onDone: () => load() });
  const previewDelete = deleter.start;

  const runRole = async () => {
    const { kind, user } = roleDialog;
    setRoleBusy(true);
    const { error } = kind === 'admin' || kind === 'unadmin'
      ? await supabase.rpc('admin_set_admin', { target: user.id, make: kind === 'admin' })
      : await supabase.rpc('admin_set_blocked', { target: user.id, blocked: kind === 'block', reason: kind === 'block' ? blockReason.trim() : null });
    setRoleBusy(false); setRoleDialog(null); setBlockReason('');
    const who = user.name || 'this person';
    if (error) { setMsg('Could not update ' + who + ': ' + error.message); return; }
    setMsg({ block: who + ' is blocked', unblock: who + ' is unblocked', admin: who + ' is now an admin', unadmin: who + ' is no longer an admin' }[kind]);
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
    { key: 'role', label: 'Role', nowrap: true, render: u => (
      <span style={A.row(4)}>
        <span>{sitterByUser[u.id] ? 'Host · ' + sitterByUser[u.id].status : 'Pet parent'}</span>
        {flags.byId[u.id]?.is_admin && <Badge tone="navy" icon="shield">{flags.byId[u.id].is_super_admin ? 'Super admin' : 'Admin'}</Badge>}
        {flags.byId[u.id]?.is_blocked && <span title={flags.byId[u.id].blocked_reason || ''}><Badge tone="danger" icon="alert">Blocked</Badge></span>}
      </span>
    ) },
    { key: 'joined', label: 'Joined', nowrap: true, render: u => fmtDate(u.created_at) },
    { key: 'bookings', label: 'Bookings', align: 'right', render: u => bookingCounts[u.id] || 0 },
    { key: 'contact', label: 'Contact', render: u => {
      const c = contacts[u.id];
      return c ? <span style={{ fontSize: font.sm }}>{c.phone || 'no phone'} · {c.email || 'no email'}</span>
        : <button onClick={() => showContact(u.id)} style={A.small}><Icon name="eye" size={14} />Show</button>;
    } },
    { key: 'actions', label: '', align: 'right', render: u => {
      const f = flags.byId[u.id];
      const self = u.id === me;
      return (
        <div style={{ ...A.row(6), flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
          {f && !self && !f.is_admin && (f.is_blocked
            ? <button onClick={() => setRoleDialog({ kind: 'unblock', user: u })} style={A.small}>Unblock</button>
            : <button onClick={() => { setBlockReason(''); setRoleDialog({ kind: 'block', user: u }); }} style={A.smallDanger} aria-label={'Block ' + (u.name || 'person')}>Block</button>)}
          {f && !self && !f.is_blocked && !f.is_super_admin && (f.is_admin
            ? <button onClick={() => setRoleDialog({ kind: 'unadmin', user: u })} style={A.small}>Remove admin</button>
            : <button onClick={() => setRoleDialog({ kind: 'admin', user: u })} style={A.small} aria-label={'Make ' + (u.name || 'person') + ' an admin'}>Make admin</button>)}
          {!self && !f?.is_admin && <button onClick={() => previewDelete([u], 'Delete ' + (u.name || 'this account') + '?')} style={A.smallDanger} aria-label={'Delete ' + (u.name || 'account')}>Delete</button>}
        </div>
      );
    } },
  ];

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
        {flags.problem && <div style={{ marginBottom: 12 }}><Notice tone="warning" icon="info">{flags.problem}</Notice></div>}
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

      {deleter.dialog}

      {roleDialog && (() => {
        const who = roleDialog.user.name || 'this person';
        const text = {
          block: { title: 'Block ' + who + '?', label: 'Block', body: 'They can still sign in and see their bookings, but can\'t book, post requests, message or review. They see your reason and support@fursday.in.' },
          unblock: { title: 'Unblock ' + who + '?', label: 'Unblock', body: 'They can book and message again.' },
          admin: { title: 'Make ' + who + ' an admin?', label: 'Make admin', body: 'They will see every booking, payment, phone number and host ID details on this site, and can change them. Only do this for people who run Fursday.' },
          unadmin: { title: 'Remove admin from ' + who + '?', label: 'Remove admin', body: 'They lose access to this site straight away.' },
        }[roleDialog.kind];
        const needsReason = roleDialog.kind === 'block';
        return (
          <ConfirmDialog title={text.title} tone={roleDialog.kind === 'admin' || needsReason ? 'danger' : 'primary'} confirmLabel={text.label} busy={roleBusy}
            disabled={needsReason && blockReason.trim().length < 5} onCancel={() => setRoleDialog(null)} onConfirm={runRole}>
            <div>{text.body}</div>
            {needsReason && (
              <textarea value={blockReason} onChange={e => setBlockReason(e.target.value)} rows={3} aria-label="Reason for blocking"
                placeholder="Reason (they see this)" style={{ width: '100%', boxSizing: 'border-box', marginTop: 8, padding: 10, borderRadius: 12, border: '1px solid ' + color.line, fontFamily: 'inherit', fontSize: font.md }} />
            )}
          </ConfirmDialog>
        );
      })()}

      {confirm && (
        <ConfirmDialog title="Mark this deletion as done?" tone="danger" confirmLabel="Yes, mark deleted" onCancel={() => setConfirm(null)} onConfirm={() => completeDeletion(confirm)}>
          Do this only after {nameById[confirm.user_id] || 'this person'}'s personal data has been removed.
        </ConfirmDialog>
      )}
    </div>
  );
}
