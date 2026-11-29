import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { color, font, ui } from './theme';
import Icon from './ui/Icon';
import {
  A, Badge, ChipGroup, ConfirmDialog, DataTable, Drawer, EmptyState, Facts, Field, KpiTile, LoadMore, Notice, SearchBox,
  SectionHeader, Skeleton, Toolbar, fmtDateTime, humanize, serviceLabel, usePaged,
} from './AdminUI';
import { ledgerFor, ledgerTotals, ledgerCsv, eventsCsv, eventLabel } from './moneyLedger';
import { commissionPctOf } from './adminInsights';
import { adjustMoney } from './paymentsClient';

const inr = (p) => (p < 0 ? '−' : '') + 'Rs.' + (Math.abs(p) % 100 ? (Math.abs(p) / 100).toFixed(2) : Math.abs(p) / 100).toLocaleString('en-IN');

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'flagged', label: 'Needs a look' },
  { id: 'charged', label: 'Charged' },
  { id: 'refunds', label: 'Refunds' },
  { id: 'holds', label: 'Card holds' },
  { id: 'host', label: 'Owed to hosts' },
  { id: 'corrected', label: 'Corrected' },
];
const keep = {
  all: () => true,
  flagged: (r) => r.checks.length > 0,
  charged: (r) => r.charged > 0,
  refunds: (r) => r.refunded > 0 || r.refundOwed > 0,
  holds: (r) => r.booking.payment_status === 'authorized',
  host: (r) => r.hostOwed > 0,
  corrected: (r) => r.adjusted > 0,
};

// What an admin may correct. Money is typed in rupees and stored in paise.
const FIELDS = [
  { key: 'payment_status', label: 'Payment status', options: ['unpaid', 'pending', 'authorized', 'held', 'paid', 'partially_refunded', 'refunded', 'voided'] },
  { key: 'payout_status', label: 'Host payout status', options: ['', 'on_hold', 'ready', 'paid', 'disputed'] },
  { key: 'refund_percentage', label: 'Refund %' },
  { key: 'refund_amount_paise', label: 'Refund due (Rs.)', money: true },
  { key: 'refunded_amount_paise', label: 'Refund sent (Rs.)', money: true },
  { key: 'gross_amount_paise', label: 'Parent pays (Rs.)', money: true },
  { key: 'sitter_payout_paise', label: "Host's price before commission (Rs.)", money: true },
  { key: 'tip_paise', label: 'Tip (Rs.)', money: true },
  { key: 'tip_paid_out_paise', label: 'Tip paid to host (Rs.)', money: true },
  { key: 'commission_pct', label: 'Commission %' },
];
const fieldOf = (key) => FIELDS.find(f => f.key === key);
const PCT = ['refund_percentage', 'commission_pct'];
const shown = (f, v) => (v == null || v === '' ? 'none' : f.money ? inr(v) : PCT.includes(f.key) ? v + '%' : humanize(v));
const toStored = (f, v) => (f.money ? Math.round(Number(v) * 100) : PCT.includes(f.key) ? Number(v) : v);
const validInput = (f, v) => (f.options ? true : v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 && (!PCT.includes(f.key) || (Number.isInteger(Number(v)) && Number(v) <= 100)));

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name + '-' + new Date().toISOString().split('T')[0] + '.csv';
  a.click();
}

function Correction({ row, onSaved }) {
  const b = row.booking;
  const [key, setKey] = useState('payout_status');
  const f = fieldOf(key);
  const current = b[key] ?? null;
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = (k) => { setKey(k); setValue(''); setError(''); };
  const next = value === '' ? null : toStored(f, value);
  const ready = validInput(f, value) && reason.trim().length >= 5 && (next ?? null) !== current && !(f.options && value === '' && key !== 'payout_status');

  const save = async () => {
    setBusy(true); setError('');
    try {
      await adjustMoney(b.id, { [key]: next }, reason.trim());
      setConfirm(false); setValue(''); setReason('');
      onSaved(f.label + ' changed to ' + shown(f, next));
    } catch (e) { setError(e.message); setConfirm(false); }
    setBusy(false);
  };

  return (
    <section aria-label="Correct this record" style={{ ...ui.card, ...A.stack(12) }}>
      <SectionHeader title="Correct this record" subtitle="Changes Fursday's record only; no money moves. Send any refund or payout first, then record it here. The old value, new value and your reason are kept in the history." />
      <Field label="What to change" htmlFor="adj-field">
        <select id="adj-field" value={key} onChange={e => pick(e.target.value)} style={{ ...A.select, width: '100%' }}>
          {FIELDS.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}
        </select>
      </Field>
      <div style={A.muted}>Now: <strong style={{ color: color.ink }}>{shown(f, current)}</strong></div>
      <Field label="New value" htmlFor="adj-value">
        {f.options
          ? <select id="adj-value" value={value} onChange={e => setValue(e.target.value)} style={{ ...A.select, width: '100%' }}>
              <option value="" disabled={key !== 'payout_status'}>{key === 'payout_status' ? 'None (nothing owed)' : 'Choose…'}</option>
              {f.options.filter(Boolean).map(o => <option key={o} value={o}>{humanize(o)}</option>)}
            </select>
          : <input id="adj-value" inputMode="decimal" value={value} onChange={e => setValue(e.target.value.replace(/[^\d.]/g, ''))} placeholder={f.money ? 'Rupees, e.g. 300' : '0 to 100'} style={A.input} />}
      </Field>
      <Field label="Reason (kept in the history)" htmlFor="adj-reason">
        <textarea id="adj-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Refund sent by UPI on 29 Nov, ref 4412" style={A.textarea} />
      </Field>
      {error && <Notice tone="danger" icon="alert">{error}</Notice>}
      <div><button type="button" onClick={() => setConfirm(true)} disabled={!ready || busy} style={{ ...A.primary, ...(!ready ? A.disabled : null) }}><Icon name="edit" size={16} />Save correction</button></div>
      {confirm && (
        <ConfirmDialog title="Save this correction?" confirmLabel="Yes, save it" busy={busy} onCancel={() => setConfirm(false)} onConfirm={save}>
          {b.booking_ref}: {f.label} from {shown(f, current)} to {shown(f, next)}. Reason: {reason.trim()}
        </ConfirmDialog>
      )}
    </section>
  );
}

// Every row of a table, a page at a time: the Ledger must add up all bookings,
// not only the latest few hundred the rest of the admin panel loads.
async function loadAll(table, select) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select(select).order('created_at', { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...(data || []));
    if (!data || data.length < PAGE) return all;
  }
}
const PAGE = 1000;

export default function AdminLedger({ sitters, showMsg, onChanged }) {
  const [bookings, setBookings] = useState(null);
  const [events, setEvents] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [b, e] = await Promise.all([loadAll('bookings', '*, users(name)'), loadAll('payment_events', '*')]);
      setBookings(b.reverse());
      setEvents(e);
      setLoadError('');
    } catch (err) { setLoadError(err.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const sitterById = useMemo(() => Object.fromEntries(sitters.map(s => [s.id, s])), [sitters]);
  const parentName = (b) => b.users?.name || '—';
  const hostName = (b) => sitterById[b.sitter_id]?.users?.name || '—';
  const rows = useMemo(() => (events && bookings ? bookings.map(b => ledgerFor(b, sitterById[b.sitter_id], events)) : []), [bookings, events, sitterById]);
  const totals = ledgerTotals(rows);
  const q = query.trim().toLowerCase();
  const visible = rows.filter(keep[filter]).filter(r => !q || [r.booking.booking_ref, parentName(r.booking), hostName(r.booking)].some(v => String(v || '').toLowerCase().includes(q)));
  const paged = usePaged(visible, 50, filter + '|' + q);
  const open = rows.find(r => r.booking.id === openId);

  if (loadError) return <Notice tone="danger" icon="alert">{'Could not load the ledger: ' + loadError}</Notice>;
  if (!events || !bookings) return <Skeleton label="Loading the ledger..." />;

  const columns = [
    { key: 'ref', label: 'Booking', nowrap: true, render: r => (
      <span style={A.row(6)}>
        <button type="button" onClick={e => { e.stopPropagation(); setOpenId(r.booking.id); }} style={{ background: 'none', border: 'none', padding: 0, fontFamily: 'inherit', fontSize: font.md, fontWeight: 600, color: color.navy, cursor: 'pointer' }}>{r.booking.booking_ref || 'Booking'}</button>
        {r.checks.length > 0 && <span title={r.checks.join('\n')} aria-label={r.checks.length + ' to check'} style={{ color: color.warning, display: 'inline-flex' }}><Icon name="alert" size={14} /></span>}
      </span>) },
    { key: 'date', label: 'Date', nowrap: true, render: r => r.booking.booking_date || '—' },
    { key: 'who', label: 'Parent → Host', render: r => parentName(r.booking) + ' → ' + hostName(r.booking) },
    { key: 'stage', label: 'Money', render: r => <span>{r.stage}{r.booking.status === 'cancelled' && <span style={A.muted}> · cancelled{r.booking.refund_percentage != null ? ', ' + r.booking.refund_percentage + '% back' : ''}</span>}</span> },
    { key: 'charged', label: 'Charged', align: 'right', nowrap: true, render: r => <span style={A.num}>{inr(r.charged)}</span> },
    { key: 'refunded', label: 'Refunded', align: 'right', nowrap: true, render: r => <span style={A.num}>{inr(r.refunded)}{r.refundOwed > 0 && <span style={{ color: color.danger }}> +{inr(r.refundOwed)} owed</span>}</span> },
    { key: 'host', label: 'Host gets', align: 'right', nowrap: true, render: r => <span style={A.num}>{inr(r.hostShare)}</span> },
    { key: 'fursday', label: 'Fursday', align: 'right', nowrap: true, render: r => <span style={{ ...A.num, color: r.fursday < 0 ? color.danger : undefined }}>{inr(r.fursday)}</span> },
    { key: 'payout', label: 'Payout', nowrap: true, render: r => r.payout },
  ];

  const b = open?.booking;
  return (
    <div style={A.stack(16)}>
      <div style={A.grid(160)}>
        <KpiTile label="Charged to parents" value={inr(totals.charged)} sub="Bookings + tips" />
        <KpiTile label="Refunded" value={inr(totals.refunded)} />
        <KpiTile label="Refunds still owed" value={inr(totals.refundOwed)} tone={totals.refundOwed ? 'danger' : undefined} />
        <KpiTile label="Owed to hosts now" value={inr(totals.hostDue)} tone={totals.hostDue ? 'warning' : undefined} sub="Ready to pay, and late tips" />
        <KpiTile label="Owed later (on hold)" value={inr(totals.hostHeld)} sub="24h hold or a dispute" />
        <KpiTile label="Paid to hosts" value={inr(totals.hostPaid)} />
        <KpiTile label="Fursday keeps" value={inr(totals.fursday)} />
        <KpiTile label="Card holds (not charged)" value={inr(totals.onHold)} />
        <KpiTile label="Need a look" value={totals.flagged} tone={totals.flagged ? 'warning' : undefined} />
      </div>
      <Notice tone="info" icon="info">Charged − refunded − refunds owed − host's share = what Fursday keeps. Every row's history is kept as entries that can't be edited or deleted; corrections are added as new entries with a reason.</Notice>
      <Toolbar>
        <SearchBox label="Search the ledger" value={query} onChange={setQuery} placeholder="Booking ref, parent or host" />
        <ChipGroup label="Show" options={FILTERS} value={filter} onChange={setFilter} />
        <button type="button" onClick={() => download('fursday-ledger', ledgerCsv(visible, { parent: parentName, host: hostName }))} style={A.small}><Icon name="download" size={14} />Ledger CSV</button>
        <button type="button" onClick={() => download('fursday-ledger-entries', eventsCsv(visible))} style={A.small}><Icon name="download" size={14} />Entries CSV</button>
      </Toolbar>
      {visible.length === 0
        ? <EmptyState icon="receipt" title="Nothing here" text="No bookings match this filter." />
        : <>
            <DataTable label="Money ledger" columns={columns} rows={paged.visible} rowKey={r => r.booking.id} onRowClick={r => setOpenId(r.booking.id)} />
            <LoadMore paged={paged} total={visible.length} />
          </>}

      {open && (
        <Drawer title={'Ledger · ' + (b.booking_ref || 'Booking')} subtitle={serviceLabel(b.service_type) + ' · ' + (b.booking_date || '—') + ' · ' + parentName(b) + ' → ' + hostName(b)} onClose={() => setOpenId(null)}>
          {open.checks.map(c => <Notice key={c} tone="warning" icon="alert">{c}</Notice>)}
          <Facts items={[
            ['Booking', humanize(b.status)],
            ['Money', open.stage],
            ['Parent pays', inr(open.gross)],
            open.tip ? ['Tip', inr(open.tip)] : null,
            ['Charged', inr(open.charged)],
            b.refund_percentage != null ? ['Refund %', b.refund_percentage + '%'] : null,
            ['Refund due', inr(b.refund_amount_paise || 0)],
            ['Refund sent', inr(open.refunded)],
            ["Host's price", inr(b.sitter_payout_paise || 0)],
            ['Host gets', inr(open.hostShare)],
            ['Commission', commissionPctOf(b, sitterById[b.sitter_id]) + '%' + (b.commission_pct == null ? ' (from the host today)' : ' (fixed at booking)')],
            ['Paid to host', inr(open.hostPaid)],
            ['Fursday keeps', inr(open.fursday)],
            ['Payout', open.payout],
            ['Paid by', b.payment_mode ? humanize(b.payment_mode) : '—'],
          ]} />
          <section aria-label="History">
            <SectionHeader title={'History (' + open.events.length + ')'} subtitle="Every money step, oldest first. Entries can't be edited or deleted." />
            {open.events.length === 0
              ? <div style={A.muted}>No entries. This booking was never paid online.</div>
              : <ol style={{ listStyle: 'none', margin: 0, padding: 0, ...A.stack(8) }}>
                  {open.events.map(e => (
                    <li key={e.id} style={{ ...ui.card, padding: 12, borderLeft: `3px solid ${e.kind === 'adjusted' ? color.warning : color.line}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <span style={A.row(6)}><strong>{eventLabel(e.kind)}</strong>{e.kind === 'adjusted' && <Badge tone="warning">Admin</Badge>}</span>
                        <span style={{ ...A.num, fontWeight: 600 }}>{e.amount_paise == null ? '' : inr(e.amount_paise)}</span>
                      </div>
                      <div style={A.muted}>{fmtDateTime(e.created_at)}{e.gateway_ref ? ' · ' + e.gateway_ref : ''}</div>
                      {e.note && <div style={{ fontSize: font.sm, marginTop: 4, overflowWrap: 'anywhere' }}>{e.note}</div>}
                    </li>
                  ))}
                </ol>}
          </section>
          <Correction key={b.id} row={open} onSaved={(text) => { showMsg(text + ' ✓'); load(); onChanged(); }} />
        </Drawer>
      )}
    </div>
  );
}
