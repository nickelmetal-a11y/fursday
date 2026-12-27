import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { color, font } from './theme';
import Icon from './ui/Icon';
import { useAccountDelete } from './AdminAccountActions';
import { parentStats } from './adminDirectory';
import {
  A, Badge, ChipGroup, ConfirmDialog, DataTable, Drawer, EmptyState, Facts, KpiTile, LoadMore, Notice, SearchBox, SectionHeader,
  StatusBadge, Toolbar, fmtDate, fmtDateTime, humanize, rsPaise, serviceLabel, usePaged,
} from './AdminUI';

const AUDIT_LABELS = { block_user: 'Blocked', unblock_user: 'Unblocked', send_message: 'Message sent', grant_admin: 'Made admin', remove_admin: 'Admin removed' };
const FILTERS = [
  { id: 'all', label: 'All parents' },
  { id: 'new', label: 'No bookings yet' },
  { id: 'upcoming', label: 'Has open bookings' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'pets', label: 'Pets to review' },
];

// Pet parents: everyone who is not a host. Hosts and parents use the same shape: a table for scanning
// and a drawer with the whole picture. The numbers come from the latest bookings the panel loaded.
export default function AdminParents({ users = [], sitters = [], bookings = [], cities = [], onMessage, onChanged }) {
  const [pets, setPets] = useState([]);
  const [flags, setFlags] = useState({ byId: {}, problem: '' });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [city, setCity] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [msg, setMsg] = useState(null);
  const [blockDialog, setBlockDialog] = useState(null);
  const [blockReason, setBlockReason] = useState('');
  const [busy, setBusy] = useState(false);

  const hostIds = useMemo(() => new Set(sitters.map(s => s.user_id)), [sitters]);
  const parents = useMemo(() => users.filter(u => !hostIds.has(u.id)), [users, hostIds]);
  const cityName = (id) => cities.find(c => c.id === id)?.name || null;

  const load = async () => {
    const [{ data: p }, fl] = await Promise.all([
      supabase.from('pet_profiles').select('*'),
      supabase.rpc('admin_people_flags'),
    ]);
    setPets(p || []);
    setFlags(fl.error ? { byId: {}, problem: fl.error.code === 'PGRST202' ? 'Run migration 044 in Supabase to block people from here.' : fl.error.message } : { byId: Object.fromEntries((fl.data || []).map(f => [f.id, f])), problem: '' });
  };
  useEffect(() => { load(); }, []);

  const reviewPet = async (pet, reviewed) => {
    const { error } = await supabase.rpc('admin_review_pet', { p_id: pet.id, p_reviewed: reviewed });
    if (error) { setMsg({ error: true, text: /admin_review_pet|reviewed_at/.test(error.message || '') ? 'Run migration 067 (Checked by Fursday) first, then try again.' : 'Could not save: ' + error.message }); return; }
    setMsg({ error: false, text: reviewed ? pet.name + ' marked as reviewed ✓' : 'Review mark removed from ' + pet.name });
    load();
  };

  const deleter = useAccountDelete({ onMessage: (text, isError) => setMsg(text ? { error: !!isError, text } : null), onDone: () => { setOpenId(null); onChanged && onChanged(); } });

  const stats = useMemo(() => Object.fromEntries(parents.map(u => [u.id, parentStats(u.id, bookings)])), [parents, bookings]);
  const petsOf = (id) => pets.filter(p => p.user_id === id);
  const q = query.trim().toLowerCase();
  const filtered = parents.filter(u => {
    if (city !== 'all' && u.city_id !== city) return false;
    if (filter === 'new' && stats[u.id].total > 0) return false;
    if (filter === 'upcoming' && stats[u.id].upcoming === 0) return false;
    if (filter === 'blocked' && !flags.byId[u.id]?.is_blocked) return false;
    if (filter === 'pets' && !petsOf(u.id).some(p => !p.reviewed_at)) return false;
    return !q || (u.name || '').toLowerCase().includes(q) || petsOf(u.id).some(p => (p.name || '').toLowerCase().includes(q));
  });
  const paged = usePaged(filtered, 25, [q, filter, city].join('|'));
  const open = parents.find(u => u.id === openId) || null;
  const cityOptions = cities.filter(c => parents.some(u => u.city_id === c.id));

  const runBlock = async () => {
    const { kind, user } = blockDialog;
    setBusy(true);
    const { error } = await supabase.rpc('admin_set_blocked', { target: user.id, blocked: kind === 'block', reason: kind === 'block' ? blockReason.trim() : null });
    setBusy(false); setBlockDialog(null); setBlockReason('');
    const who = user.name || 'this person';
    if (error) { setMsg({ error: true, text: 'Could not update ' + who + ': ' + error.message }); return; }
    setMsg({ error: false, text: who + (kind === 'block' ? ' is blocked' : ' is unblocked') });
    load();
  };

  const columns = [
    { key: 'name', label: 'Parent', render: u => (
      <div style={{ minWidth: 150 }}>
        <div style={A.row(6)}>
          <button onClick={(e) => { e.stopPropagation(); setOpenId(u.id); }} style={{ background: 'none', border: 'none', padding: 0, fontSize: font.md, fontWeight: 600, color: color.navy, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>{u.name || 'Unnamed'}</button>
          {flags.byId[u.id]?.is_blocked && <Badge tone="danger" icon="alert">Blocked</Badge>}
          {flags.byId[u.id]?.is_admin && <Badge tone="navy" icon="shield">Admin</Badge>}
        </div>
        <div style={{ ...A.muted, fontSize: font.xs }}>{cityName(u.city_id) || 'No city'}</div>
      </div>
    ) },
    { key: 'phone', label: 'Phone', nowrap: true, render: u => (u.phone_verified_at
      ? <span style={{ color: color.success, fontWeight: 600 }}>Verified ✓</span>
      : <span style={{ color: color.warning, fontWeight: 600 }}>Not verified</span>) },
    { key: 'pets', label: 'Pets', render: u => {
      const mine = petsOf(u.id);
      return mine.length ? mine.map(p => p.name).filter(Boolean).join(', ') : <span style={A.muted}>None added</span>;
    } },
    { key: 'bookings', label: 'Bookings', align: 'right', render: u => stats[u.id].total },
    { key: 'done', label: 'Completed', align: 'right', render: u => stats[u.id].completed },
    { key: 'cancels', label: 'Cancelled', align: 'right', nowrap: true, render: u => stats[u.id].total ? stats[u.id].cancelled + ' (' + stats[u.id].cancelRate + '%)' : '—' },
    { key: 'booked', label: 'Booked value', align: 'right', nowrap: true, render: u => (stats[u.id].bookedPaise ? rsPaise(stats[u.id].bookedPaise) : '—') },
    { key: 'open', label: 'Open', align: 'right', render: u => stats[u.id].upcoming || '—' },
    { key: 'last', label: 'Last booking', nowrap: true, render: u => (stats[u.id].lastBooking ? fmtDate(stats[u.id].lastBooking) : '—') },
    { key: 'joined', label: 'Joined', nowrap: true, render: u => fmtDate(u.created_at) },
    { key: 'actions', label: 'Actions', render: u => (
      <div style={{ ...A.row(6), flexWrap: 'nowrap' }}>
        <button onClick={(e) => { e.stopPropagation(); setOpenId(u.id); }} style={A.small} aria-label={'Open ' + (u.name || 'parent')}>View</button>
        {onMessage && <button onClick={(e) => { e.stopPropagation(); onMessage(u); }} style={A.small} aria-label={'Message ' + (u.name || 'parent')}><Icon name="send" size={14} />Message</button>}
      </div>
    ) },
  ];

  return (
    <div style={A.stack(16)}>
      {msg && <Notice tone={msg.error ? 'danger' : 'success'} icon={msg.error ? 'alert' : 'check'}>{msg.text}</Notice>}
      <div>
        <SectionHeader title="Pet parents" subtitle={'Everyone who is not a host. Booking numbers use the latest ' + bookings.length + ' bookings.'} />
        {flags.problem && <div style={{ marginTop: 8 }}><Notice tone="warning" icon="info">{flags.problem}</Notice></div>}
      </div>
      <Toolbar>
        <SearchBox label="Search parents" value={query} onChange={setQuery} placeholder="Search by name or pet name" />
        <ChipGroup label="Filter parents" value={filter} onChange={setFilter} options={FILTERS} />
        <select aria-label="Filter parents by city" value={city} onChange={e => setCity(e.target.value)} style={A.select}>
          <option value="all">All cities</option>
          {cityOptions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Toolbar>
      {filtered.length === 0
        ? <EmptyState icon="users" title="No parents match" text="Try a different search, filter or city." />
        : <>
          <DataTable label="Parents" columns={columns} rows={paged.visible} onRowClick={u => setOpenId(u.id)} />
          <LoadMore paged={paged} total={filtered.length} />
        </>}

      {open && <ParentDrawer user={open} cityName={cityName(open.city_id)} pets={petsOf(open.id)} onReviewPet={reviewPet} stats={stats[open.id]} flag={flags.byId[open.id]}
        bookings={bookings.filter(b => b.pet_parent_id === open.id)} onMessage={onMessage}
        onBlock={() => { setBlockReason(''); setBlockDialog({ kind: 'block', user: open }); }} onUnblock={() => setBlockDialog({ kind: 'unblock', user: open })}
        onDelete={() => deleter.start([open], 'Delete ' + (open.name || 'this account') + '?')} onClose={() => setOpenId(null)} />}
      {deleter.dialog}
      {blockDialog && (
        <ConfirmDialog title={(blockDialog.kind === 'block' ? 'Block ' : 'Unblock ') + (blockDialog.user.name || 'this person') + '?'} tone={blockDialog.kind === 'block' ? 'danger' : 'primary'}
          confirmLabel={blockDialog.kind === 'block' ? 'Block' : 'Unblock'} busy={busy} disabled={blockDialog.kind === 'block' && blockReason.trim().length < 5}
          onCancel={() => setBlockDialog(null)} onConfirm={runBlock}>
          <div>{blockDialog.kind === 'block' ? 'They can still sign in and see their bookings, but cannot book, post requests, message or review. They see your reason and support@fursday.in.' : 'They can book and message again.'}</div>
          {blockDialog.kind === 'block' && (
            <textarea value={blockReason} onChange={e => setBlockReason(e.target.value)} rows={3} aria-label="Reason for blocking" placeholder="Reason (they see this)"
              style={{ width: '100%', boxSizing: 'border-box', marginTop: 8, padding: 10, borderRadius: 12, border: '1px solid ' + color.line, fontFamily: 'inherit', fontSize: font.md }} />
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}

function ParentDrawer({ user: u, cityName, pets, onReviewPet, stats, flag, bookings, onMessage, onBlock, onUnblock, onDelete, onClose }) {
  const [contact, setContact] = useState(null);
  const [history, setHistory] = useState(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const [{ data: c }, { data: h }] = await Promise.all([
        supabase.rpc('get_user_contact', { target_id: u.id }),
        supabase.from('admin_audit_logs').select('*').eq('resource_id', u.id).order('created_at', { ascending: false }).limit(20),
      ]);
      if (live) { setContact(c?.[0] || { phone: null, email: null }); setHistory(h || []); }
    })();
    return () => { live = false; };
  }, [u.id, flag?.is_blocked]);

  const recent = bookings.slice(0, 6);
  return (
    <Drawer title={u.name || 'Pet parent'} subtitle={[cityName, 'Joined ' + fmtDate(u.created_at)].filter(Boolean).join(' · ')} onClose={onClose}>
      <div style={A.row(6)}>
        {flag?.is_blocked && <Badge tone="danger" icon="alert">Blocked</Badge>}
        {flag?.is_admin && <Badge tone="navy" icon="shield">Admin</Badge>}
        {u.phone_verified_at ? <Badge tone="success" icon="check">Phone verified</Badge> : <Badge tone="warning" icon="alert">Phone not verified</Badge>}
      </div>
      {flag?.is_blocked && flag.blocked_reason && <Notice tone="danger" icon="alert">Blocked: {flag.blocked_reason}</Notice>}

      <div style={A.row(8)}>
        {onMessage && <button onClick={() => onMessage(u)} style={A.smallPrimary}><Icon name="send" size={14} />Message</button>}
        {flag && !flag.is_admin && (flag.is_blocked
          ? <button onClick={onUnblock} style={A.small}>Unblock</button>
          : <button onClick={onBlock} style={A.smallDanger}>Block</button>)}
        {!flag?.is_admin && <button onClick={onDelete} style={A.smallDanger}>Delete account</button>}
      </div>

      <section style={{ ...A.card }}>
        <SectionHeader title="Activity" />
        <div style={A.grid(110)}>
          <KpiTile label="Bookings" value={stats.total} />
          <KpiTile label="Completed" value={stats.completed} />
          <KpiTile label="Cancelled" value={stats.cancelled} sub={<span style={A.muted}>{stats.total ? stats.cancelRate + '%' : '—'}</span>} tone={stats.total >= 3 && stats.cancelRate >= 40 ? 'danger' : undefined} />
          <KpiTile label="Booked value" value={stats.bookedPaise ? rsPaise(stats.bookedPaise) : '—'} />
        </div>
      </section>

      <section style={{ ...A.card }}>
        <SectionHeader title="Contact" />
        <Facts items={[['Phone', contact ? contact.phone || '—' : 'Loading…'], ['Email', contact ? contact.email || '—' : 'Loading…'], ['City', cityName || '—']]} />
      </section>

      <section style={{ ...A.card }}>
        <SectionHeader title={'Pets (' + pets.length + ')'} />
        {pets.length === 0 ? <div style={A.muted}>No pets added yet.</div> : pets.map((p, i) => (
          <div key={p.id} style={{ padding: '8px 0', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
            <div style={{ ...A.row(8), justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <div style={{ fontSize: font.md, fontWeight: 600, minWidth: 0 }}>{p.name}{p.breed ? ' · ' + p.breed : ''}</div>
              <div style={{ ...A.row(8), flexWrap: 'nowrap' }}>
                {p.reviewed_at ? <Badge tone="success" icon="check">Reviewed {fmtDate(p.reviewed_at)}</Badge> : <Badge tone="warning" icon="clock">To review</Badge>}
                <button onClick={() => onReviewPet(p, !p.reviewed_at)} style={A.small} aria-label={(p.reviewed_at ? 'Remove review from ' : 'Mark reviewed ') + p.name}>{p.reviewed_at ? 'Remove' : 'Mark reviewed'}</button>
              </div>
            </div>
            {p.vaccination_cert_url
              ? <div style={{ fontSize: font.sm, marginTop: 2 }}><a href={p.vaccination_cert_url} target="_blank" rel="noreferrer" style={{ color: color.navy, fontWeight: 600 }}>Open vaccination record</a>{p.vaccinated_until ? <span style={A.muted}> · valid until {fmtDate(p.vaccinated_until)}</span> : null}</div>
              : <div style={{ ...A.muted, marginTop: 2 }}>No vaccination record uploaded</div>}
            <div style={A.muted}>
              {[p.age_years != null ? p.age_years + ' yrs' : null, p.weight_kg ? p.weight_kg + ' kg' : null, p.gender,
                p.vaccinated ? 'Vaccinated: ' + humanize(String(p.vaccinated)) : null,
                p.energy_level ? 'Energy: ' + p.energy_level : null,
                p.behavior_strangers ? 'With strangers: ' + p.behavior_strangers : null,
                p.behavior_leash ? 'On leash: ' + p.behavior_leash : null].filter(Boolean).join(' · ') || 'No details'}
            </div>
          </div>
        ))}
      </section>

      <section style={{ ...A.card }}>
        <SectionHeader title="Recent bookings" />
        {recent.length === 0 ? <div style={A.muted}>No bookings yet.</div> : recent.map((b, i) => (
          <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '8px 0', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: font.md, fontWeight: 600 }}>{b.booking_ref}</div>
              <div style={A.muted}>{serviceLabel(b.service_type)} · {b.booking_date || fmtDate(b.created_at)}</div>
            </div>
            <div style={{ ...A.row(8), flexWrap: 'nowrap' }}>
              <span style={{ ...A.num, fontWeight: 600 }}>{rsPaise(b.gross_amount_paise)}</span>
              <StatusBadge status={b.status} />
            </div>
          </div>
        ))}
      </section>

      <section style={{ ...A.card }}>
        <SectionHeader title="Admin history" />
        {history === null ? <div style={A.muted}>Loading history…</div> : history.length === 0 ? <div style={A.muted}>No admin actions yet.</div> : history.map((h, i) => (
          <div key={h.id} style={{ padding: '8px 0', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
            <div style={{ fontSize: font.md, fontWeight: 600 }}>{AUDIT_LABELS[h.action] || humanize(h.action)}</div>
            <div style={A.muted}>{fmtDateTime(h.created_at)}{h.reason ? ' · ' + h.reason : ''}</div>
          </div>
        ))}
      </section>
    </Drawer>
  );
}
