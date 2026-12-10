import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { color, font } from './theme';
import Icon from './ui/Icon';
import { A, Badge, ChipGroup, EmptyState, KpiTile, LoadMore, Notice, SectionHeader, Skeleton, Toolbar, fmtDateTime, humanize, usePaged, updateById } from './AdminUI';

const STATUS_TONE = { open: 'warning', reviewed: 'info', actioned: 'success', dismissed: 'neutral' };
const STATUS_LABEL = { open: 'Open', reviewed: 'Reviewed', actioned: 'Action taken', dismissed: 'Dismissed' };
const KIND_LABEL = { chat: 'Chat message', review: 'Review', profile: 'Profile', photo: 'Photo', pet: 'Pet profile', other: 'Other' };

function ReportItem({ item, names, adminId, onSaved, onBlock }) {
  const [note, setNote] = useState(item.admin_note || '');
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [blocking, setBlocking] = useState(false);

  const setStatus = async (status) => {
    setBusy(true);
    const patch = { status, admin_note: note.trim() || null, handled_by: adminId || null, handled_at: new Date().toISOString() };
    const { error } = await updateById('content_reports', item.id, patch);
    setBusy(false);
    onSaved(error ? error.message : null, { ...item, ...patch });
  };

  const block = async () => {
    setBusy(true);
    const error = await onBlock(item.reported_user_id, reason.trim());
    setBusy(false);
    if (!error) {
      setBlocking(false);
      await setStatus('actioned');
    }
  };

  const reported = names[item.reported_user_id] || (item.reported_user_id ? 'Unknown user' : 'Not a person');
  const reporter = names[item.reporter_id] || 'Unknown user';

  return (
    <article className="adm-item" style={{ ...A.card, display: 'flex', flexDirection: 'column', gap: 10 }} aria-label={'Report about ' + reported}>
      <div style={{ ...A.row(8), justifyContent: 'space-between' }}>
        <div style={A.row(6)}>
          <Badge tone="danger" icon="alert">{humanize(item.reason)}</Badge>
          <Badge tone="neutral">{KIND_LABEL[item.kind] || humanize(item.kind)}</Badge>
          <Badge tone={STATUS_TONE[item.status] || 'neutral'}>{STATUS_LABEL[item.status] || humanize(item.status)}</Badge>
        </div>
        <span style={A.muted}>{fmtDateTime(item.created_at)}</span>
      </div>
      <div style={{ fontSize: font.md, color: color.ink }}>
        <strong>{reporter}</strong> reported <strong>{reported}</strong>
      </div>
      {item.details && <p style={{ margin: 0, fontSize: font.md, lineHeight: 1.55, color: color.ink, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.details}</p>}
      {blocking ? (
        <div style={A.stack(8)}>
          <label htmlFor={'abuse-reason-' + item.id} style={{ ...A.muted, display: 'block' }}>Why is this person being blocked? (they will see it)</label>
          <input id={'abuse-reason-' + item.id} value={reason} onChange={e => setReason(e.target.value)} style={A.input} placeholder="At least 5 characters" />
          <div style={A.row(8)}>
            <button type="button" onClick={block} disabled={busy || reason.trim().length < 5} style={{ ...A.smallDanger, ...(busy || reason.trim().length < 5 ? A.disabled : null) }}>Block this person</button>
            <button type="button" onClick={() => setBlocking(false)} style={A.small}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <div>
            <label htmlFor={'abuse-note-' + item.id} style={{ ...A.muted, display: 'block', marginBottom: 4 }}>Private note</label>
            <input id={'abuse-note-' + item.id} value={note} onChange={e => setNote(e.target.value)} placeholder="What you decided and why" style={A.input} />
          </div>
          <div style={{ ...A.row(8), flexWrap: 'wrap' }}>
            {item.status !== 'reviewed' && <button type="button" onClick={() => setStatus('reviewed')} disabled={busy} style={A.small}><Icon name="check" size={14} />Mark reviewed</button>}
            {item.status !== 'dismissed' && <button type="button" onClick={() => setStatus('dismissed')} disabled={busy} style={A.small}><Icon name="close" size={14} />Dismiss</button>}
            {item.status !== 'actioned' && <button type="button" onClick={() => setStatus('actioned')} disabled={busy} style={A.small}>Action taken</button>}
            {item.reported_user_id && <button type="button" onClick={() => setBlocking(true)} disabled={busy} style={A.smallDanger}>Block person</button>}
          </div>
        </>
      )}
    </article>
  );
}

export default function AdminAbuse({ showMsg = () => {}, onChanged = () => {} }) {
  const [items, setItems] = useState(null);
  const [names, setNames] = useState({});
  const [adminId, setAdminId] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('open');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('content_reports').select('*').order('created_at', { ascending: false }).limit(500);
    if (err) { setError(/content_reports/.test(err.message || '') ? 'Safety reports need migration 056. Run it in the Supabase SQL Editor.' : err.message); setItems([]); return; }
    setError('');
    const rows = data || [];
    setItems(rows);
    const ids = [...new Set(rows.flatMap(r => [r.reporter_id, r.reported_user_id]).filter(Boolean))];
    if (ids.length) {
      const { data: us } = await supabase.from('users').select('id, name').in('id', ids);
      setNames(Object.fromEntries((us || []).map(u => [u.id, u.name || 'No name'])));
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        setAdminId(data?.user?.id || null);
      } catch { /* handled_by stays empty */ }
    })();
  }, []);

  const filtered = useMemo(() => (items || []).filter(i => status === 'all' || i.status === status), [items, status]);
  const paged = usePaged(filtered, 20, status);

  const blockPerson = async (userId, reason) => {
    const { error: err } = await supabase.rpc('admin_set_blocked', { target: userId, blocked: true, reason });
    if (err) { showMsg('Could not block: ' + err.message, 'error'); return err; }
    showMsg('Person blocked');
    return null;
  };

  if (!items) return <Skeleton rows={5} label="Loading safety reports..." />;
  const count = (fn) => items.filter(fn).length;

  return (
    <div style={A.stack(16)}>
      <SectionHeader title="Safety reports" subtitle="People and content that parents and hosts reported. Review each within 24 hours." action={<button type="button" onClick={load} style={A.small}><Icon name="refresh" size={14} />Refresh</button>} />
      {error && <Notice tone="warning">{error}</Notice>}
      <div style={A.grid(150)}>
        <KpiTile label="Open" value={count(i => i.status === 'open')} tone={count(i => i.status === 'open') ? 'warning' : undefined} />
        <KpiTile label="Reviewed" value={count(i => i.status === 'reviewed')} />
        <KpiTile label="Action taken" value={count(i => i.status === 'actioned')} />
        <KpiTile label="Dismissed" value={count(i => i.status === 'dismissed')} />
      </div>
      <Toolbar>
        <ChipGroup label="Status" value={status} onChange={setStatus} options={[{ id: 'open', label: 'Open' }, { id: 'reviewed', label: 'Reviewed' }, { id: 'actioned', label: 'Action taken' }, { id: 'dismissed', label: 'Dismissed' }, { id: 'all', label: 'All' }]} />
      </Toolbar>
      {filtered.length === 0
        ? <EmptyState icon="shield" title="Nothing to review" text="When someone taps Report on a chat, review or profile, it lands here." />
        : (
          <div style={A.stack(10)}>
            {paged.visible.map(i => (
              <ReportItem key={i.id} item={i} names={names} adminId={adminId} onBlock={blockPerson} onSaved={(err, next) => {
                if (err) { showMsg('Could not save: ' + err, 'error'); return; }
                setItems(list => list.map(x => (x.id === next.id ? next : x)));
                showMsg('Report updated');
                onChanged();
              }} />
            ))}
            <LoadMore paged={paged} total={filtered.length} />
          </div>
        )}
    </div>
  );
}
