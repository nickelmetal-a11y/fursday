import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';
import { A, Badge, DataTable, EmptyState, Field, Notice, SectionHeader, fmtDateTime } from './AdminUI';
import { sendAdminMessage, listAdminMessages } from './paymentsClient';

const EMAIL_WORDS = {
  sent: 'emailed', off: 'email is not set up', no_address: 'no email address on file', disabled: 'they turned emails off',
  throttled: 'held back, too many emails this hour', failed: 'the email failed', already: 'already emailed', not_important: 'not emailed',
  needs_migration: 'email tracking needs migration 038',
};
const PUSH_WORDS = {
  sent: 'sent to their phone', off: 'phone alerts are not set up', no_device: 'no phone app installed', disabled: 'they turned phone alerts off',
  device_gone: 'their phone app was removed', failed: 'the phone alert failed', already: 'already sent', needs_migration: 'needs migration 038',
};

export function receiptText(name, delivery = {}) {
  return 'Sent to ' + (name || 'them') + '. In the app: delivered. Email: ' + (EMAIL_WORDS[delivery.email] || delivery.email || 'unknown')
    + '. Phone alert: ' + (PUSH_WORDS[delivery.push] || delivery.push || 'unknown') + '. Open Sent messages to see when they read it.';
}

// A message to one person, from Fursday. It reaches their notification bell and, by their settings, email and phone.
export function DirectMessage({ users = [], sitters = [], cities = [], initialTo = null, onSeeReceipts }) {
  const [search, setSearch] = useState('');
  const [to, setTo] = useState(initialTo);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  const hostIds = useMemo(() => new Set(sitters.map(s => s.user_id)), [sitters]);
  const cityName = (id) => cities.find(c => c.id === id)?.name;
  const q = search.trim().toLowerCase();
  const matches = q.length < 2 ? [] : users.filter(u => (u.name || '').toLowerCase().includes(q)).slice(0, 8);
  const ready = !!to && title.trim().length >= 3 && body.trim().length >= 5 && !sending;

  const send = async () => {
    setSending(true); setResult(null);
    try {
      const r = await sendAdminMessage(to.id, title.trim(), body.trim());
      setResult({ error: false, text: receiptText(r.to || to.name, r.delivery) });
      setTitle(''); setBody(''); setTo(null); setSearch('');
    } catch (e) {
      setResult({ error: true, text: 'Not sent: ' + e.message });
    }
    setSending(false);
  };

  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <section style={{ ...ui.card, flex: '1 1 360px', maxWidth: 620, ...A.stack(14) }}>
        <SectionHeader title="Message one person" subtitle="Reaches their notification bell and, by their settings, their email and phone. You will see when it was delivered and when they read it." />
        {to ? (
          <div style={{ ...A.row(8), background: color.tile, borderRadius: radius.md, padding: '10px 12px', justifyContent: 'space-between' }}>
            <span style={{ fontSize: font.md }}>To: <b>{to.name || 'Unnamed'}</b> · {hostIds.has(to.id) ? 'Host' : 'Parent'}{cityName(to.city_id) ? ' · ' + cityName(to.city_id) : ''}</span>
            <button onClick={() => setTo(null)} style={A.small} aria-label="Choose someone else">Change</button>
          </div>
        ) : (
          <Field label="Find a person" htmlFor="dm-search" help="Type at least 2 letters of their name.">
            <input id="dm-search" aria-label="Find a person" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name" style={A.input} />
            {matches.length > 0 && (
              <div role="listbox" aria-label="People" style={{ ...A.stack(4), marginTop: 6 }}>
                {matches.map(u => (
                  <button key={u.id} role="option" aria-selected="false" onClick={() => { setTo(u); setSearch(''); }} style={{ ...A.small, justifyContent: 'flex-start', textAlign: 'left' }}>
                    {u.name || 'Unnamed'} · {hostIds.has(u.id) ? 'Host' : 'Parent'}{cityName(u.city_id) ? ' · ' + cityName(u.city_id) : ''}
                  </button>
                ))}
              </div>
            )}
            {q.length >= 2 && matches.length === 0 && <div style={{ ...A.muted, marginTop: 6 }}>No one with that name.</div>}
          </Field>
        )}
        <Field label="Title" htmlFor="dm-title" help={title.length + '/80'}>
          <input id="dm-title" aria-label="Message title" value={title} onChange={e => setTitle(e.target.value)} maxLength={80} placeholder="Title, e.g. About your application" style={A.input} />
        </Field>
        <Field label="Message" htmlFor="dm-body" help={body.length + '/600'}>
          <textarea id="dm-body" aria-label="Message text" value={body} onChange={e => setBody(e.target.value)} maxLength={600} rows={4} placeholder="Your message" style={A.textarea} />
        </Field>
        {result && (
          <Notice tone={result.error ? 'danger' : 'success'} icon={result.error ? 'alert' : 'check'}>
            {result.text}
            {!result.error && onSeeReceipts && <> <button onClick={onSeeReceipts} style={{ ...A.small, marginLeft: 6 }}>See receipts</button></>}
          </Notice>
        )}
        <button onClick={send} disabled={!ready} style={{ ...A.primary, alignSelf: 'flex-start', ...(ready ? null : A.disabled) }}>
          <Icon name="send" size={18} />{sending ? 'Sending…' : 'Send message'}
        </button>
      </section>

      <aside style={{ flex: '1 1 260px', maxWidth: 360, ...A.stack(8) }}>
        <div style={{ fontSize: font.xs, fontWeight: 600, color: color.muted, letterSpacing: 0.5, textTransform: 'uppercase' }}>Preview</div>
        <div style={{ ...ui.card, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ ...ui.iconTile, width: 40, height: 40 }}><Icon name="megaphone" size={20} /></div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: font.md, fontWeight: 600, overflowWrap: 'anywhere' }}>{title.trim() || 'Your title'}</div>
            <div style={{ fontSize: font.sm, color: color.muted, lineHeight: 1.5, overflowWrap: 'anywhere' }}>{body.trim() || 'Your message appears here.'}</div>
          </div>
        </div>
      </aside>
    </div>
  );
}

const snippet = (text, n = 90) => (text && text.length > n ? text.slice(0, n) + '…' : text || '');

// Receipts for everything an admin sent: delivered, emailed, and read.
export function SentMessages() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try { setData(await listAdminMessages()); setError(null); } catch (e) { setError(e.message); }
    setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const messageColumns = [
    { key: 'to', label: 'To', nowrap: true, render: m => m.name || 'Unknown' },
    { key: 'msg', label: 'Message', render: m => (
      <div style={{ minWidth: 200 }}>
        <div style={{ fontWeight: 600 }}>{m.title}</div>
        <div style={{ ...A.muted, fontSize: font.sm }}>{snippet(m.body)}</div>
      </div>
    ) },
    { key: 'sent', label: 'Sent', nowrap: true, render: m => fmtDateTime(m.sent_at) },
    { key: 'delivered', label: 'Delivered', render: m => (
      <div style={A.row(4)}>
        <Badge tone="success" icon="check">In app</Badge>
        {m.emailed_at ? <Badge tone="success" icon="check">Email</Badge> : <Badge tone="neutral">No email</Badge>}
        {m.pushed_at && <Badge tone="success" icon="check">Phone alert</Badge>}
      </div>
    ) },
    { key: 'read', label: 'Read', nowrap: true, render: m => (m.read || m.read_at
      ? <Badge tone="success" icon="check">{m.read_at ? 'Read ' + fmtDateTime(m.read_at) : 'Read'}</Badge>
      : <Badge tone="warning" icon="clock">Not read yet</Badge>) },
  ];
  const announcementColumns = [
    { key: 'msg', label: 'Announcement', render: g => (
      <div style={{ minWidth: 200 }}>
        <div style={{ fontWeight: 600 }}>{g.title}</div>
        <div style={{ ...A.muted, fontSize: font.sm }}>{snippet(g.body)}</div>
      </div>
    ) },
    { key: 'sent', label: 'Sent', nowrap: true, render: g => fmtDateTime(g.sent_at) },
    { key: 'reached', label: 'Reached', align: 'right', render: g => g.recipients + (g.recipients === 1 ? ' person' : ' people') },
    { key: 'read', label: 'Read by', align: 'right', nowrap: true, render: g => g.read + ' of ' + g.recipients + ' (' + Math.round(100 * g.read / Math.max(1, g.recipients)) + '%)' },
  ];

  return (
    <div style={A.stack(16)}>
      <div style={{ ...A.row(8), justifyContent: 'space-between' }}>
        <SectionHeader title="Sent messages" subtitle="In app means it is in their bell. Read means they opened it." />
        <button onClick={load} disabled={busy} style={A.secondary}>{busy ? 'Refreshing…' : 'Refresh'}</button>
      </div>
      {error && <Notice tone="danger" icon="alert">Could not load receipts: {error}</Notice>}
      {data && (
        <>
          {data.messages.length === 0
            ? <EmptyState icon="send" title="No messages to one person yet" text="Messages you send from One person appear here with their receipts." />
            : <DataTable label="Messages to one person" columns={messageColumns} rows={data.messages} />}
          {data.announcements.length > 0 && <DataTable label="Group announcements" columns={announcementColumns} rows={data.announcements} />}
        </>
      )}
    </div>
  );
}
