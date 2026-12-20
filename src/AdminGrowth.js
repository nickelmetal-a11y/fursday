import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { color, radius } from './theme';
import { getGrowthReport, setGrowthSpend, setTeamAccount } from './paymentsClient';
import { A, Badge, ChipGroup, DataTable, EmptyState, KpiTile, Notice, SearchBox, SectionHeader, Skeleton } from './AdminUI';
import { HYPOTHESES, readout } from './growthTargets';

const pct = (n, d) => (d ? Math.round((100 * n) / d) + '%' : '—');
const minutes = (m) => (m == null ? '—' : m < 90 ? m + ' min' : m < 60 * 36 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' days');

const STEPS = [
  { id: 'landed', label: 'Opened the app', help: 'Browser sessions that landed (counted once per visit).' },
  { id: 'profile_viewed', label: 'Looked at a host profile', help: 'Sessions that opened any host profile.' },
  { id: 'requested', label: 'Sent a booking request', help: 'Bookings created by people who are not on the team.' },
  { id: 'checkout', label: 'Opened checkout', help: 'Requests that reached online payment. Stays at 0 while online payments are off.' },
  { id: 'paid', label: 'Paid', help: 'Requests with money authorised, held or paid.' },
  { id: 'accepted', label: 'Host accepted', help: 'Requests a host accepted (or that went on to start or finish).' },
];

const HEARD_LABELS = { whatsapp: 'WhatsApp group', instagram: 'Instagram', friend: 'A friend or neighbour', host: 'A host or walker', flyer: 'Flyer or poster', google: 'Google search', other: 'Somewhere else' };
const PICK_LABELS = { verified: 'Fursday Verified tick', reviews: 'Reviews', price: 'Price', nearby: 'Close to me', recommended: 'Someone recommended' };

export default function AdminGrowth({ users = [], showMsg = () => {} }) {
  const [days, setDays] = useState('30');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const [spendDraft, setSpendDraft] = useState({});

  const load = useCallback(async () => {
    setReport(null); setError('');
    try {
      const r = await getGrowthReport(Number(days));
      if (!r?.ok) throw new Error(r?.error || 'Could not load the growth numbers');
      setReport(r);
    } catch (e) { setError(e.message || 'Could not load the growth numbers'); }
  }, [days]);
  useEffect(() => { load(); }, [load]);

  const teamIds = useMemo(() => new Set((report?.team || []).map(t => t.id)), [report]);
  const matches = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (q.length < 2) return [];
    return users.filter(u => !teamIds.has(u.id) && (u.name || '').toLowerCase().includes(q)).slice(0, 6);
  }, [find, users, teamIds]);

  const toggleTeam = async (id, on) => {
    setBusy(true);
    try { await setTeamAccount(id, on); showMsg(on ? 'Left out of the growth numbers' : 'Counted again'); setFind(''); await load(); }
    catch (e) { showMsg(e.message || 'Could not save', 'error'); }
    setBusy(false);
  };

  const saveSpend = async (src, value) => {
    const rupees = Number(value);
    if (!Number.isFinite(rupees) || rupees < 0) { showMsg('Enter an amount in rupees', 'error'); return; }
    setBusy(true);
    try { await setGrowthSpend(src, rupees); showMsg('Spend saved'); setSpendDraft(d => { const n = { ...d }; delete n[src]; return n; }); await load(); }
    catch (e) { showMsg(e.message || 'Could not save', 'error'); }
    setBusy(false);
  };

  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!report) return <Skeleton rows={6} label="Loading growth numbers..." />;
  if (report.needs_migration) {
    return <Notice tone="warning">Run migration 065 in Supabase (SQL Editor) to switch on source tracking, the team flag and this page. Nothing else changes.</Notice>;
  }

  const f = report.funnel;
  const peopleSmall = report.people.parents_joined < 100;
  const reply = report.reply;

  return (
    <div style={A.stack(20)}>
      <SectionHeader title="Growth" subtitle="Where people come from and where they stop. Admins, family, test accounts and the team list below are left out of every number."
        action={<ChipGroup label="Time window" value={days} onChange={setDays} options={[{ id: '7', label: '7 days' }, { id: '30', label: '30 days' }, { id: '90', label: '90 days' }]} />} />

      {report.online_payments === 'off' && <Notice tone="info">Online payments are off, so checkout and paid stay at 0 and parents pay hosts directly. Requests and accepted still count.</Notice>}
      {peopleSmall && <Notice tone="info">Fewer than 100 people so far: read every percentage as a range, not a verdict.</Notice>}

      <section>
        <SectionHeader title="From opening the app to a host saying yes" />
        <div style={A.grid(150)}>
          {STEPS.map((s, i) => {
            const v = f[s.id];
            const prev = i ? f[STEPS[i - 1].id] : null;
            return <KpiTile key={s.id} label={s.label} value={v} sub={<span style={A.muted} title={s.help}>{i ? pct(v, prev) + ' of the step before' : s.help}</span>} />;
          })}
        </div>
      </section>

      <section>
        <SectionHeader title="How fast hosts answer" subtitle="Time from a request to the host accepting or declining." />
        <div style={A.grid(150)}>
          <KpiTile label="Median answer time" value={minutes(reply.median_min)} sub={<span style={A.muted}>{reply.n} answered requests</span>} />
          <KpiTile label="Slowest 1 in 10" value={minutes(reply.p90_min)} />
          <KpiTile label="Answered within 2 hours" value={reply.within_2h_pct == null ? '—' : reply.within_2h_pct + '%'} />
          <KpiTile label="Waiting over 24 hours" value={reply.waiting_over_24h} tone={reply.waiting_over_24h ? 'danger' : undefined} />
        </div>
      </section>

      {HYPOTHESES.length > 0 && (
        <section>
          <SectionHeader title="Against the pass and kill lines" subtitle="Live number next to the lines you set before looking." />
          <DataTable label="Hypotheses" rows={HYPOTHESES} rowKey={h => h.id} columns={[
            { key: 'id', label: '#', width: 56 },
            { key: 'name', label: 'Hypothesis', render: h => { const r = readout(h, report); return <span><strong>{h.name}</strong>{r.note ? <span style={{ ...A.muted, display: 'block', fontSize: 12 }}>{r.note}</span> : null}</span>; } },
            { key: 'now', label: 'Now', render: h => readout(h, report).text, nowrap: true },
            { key: 'pass', label: 'Pass line' },
            { key: 'kill', label: 'Kill line' },
            { key: 'verdict', label: 'Reading', render: h => { const r = readout(h, report); return <Badge tone={r.tone}>{r.verdict}</Badge>; }, nowrap: true },
          ]} />
        </section>
      )}

      <section>
        <SectionHeader title="Where people came from" subtitle="The tag after ?src= in the link they opened. Give each WhatsApp group, post or flyer its own tag. A host's own link shows as host-<name>." />
        {report.sources.length ? (
          <DataTable label="Sources" rows={report.sources} rowKey={r => r.src} columns={[
            { key: 'src', label: 'Tag', render: r => <strong>{r.src}</strong> },
            { key: 'landings', label: 'Opened', align: 'right' },
            { key: 'signups', label: 'Signed up', align: 'right' },
            { key: 'requested', label: 'Sent a request', align: 'right' },
            { key: 'paid', label: 'Paid', align: 'right' },
            { key: 'spend', label: 'Spend (Rs)', align: 'right', render: r => (
              <input type="number" min="0" inputMode="numeric" aria-label={'Spend on ' + r.src} disabled={busy}
                value={spendDraft[r.src] ?? (r.spend || '')} placeholder="0"
                onChange={e => setSpendDraft(d => ({ ...d, [r.src]: e.target.value }))}
                onBlur={e => { if (spendDraft[r.src] !== undefined && Number(spendDraft[r.src]) !== (r.spend || 0)) saveSpend(r.src, e.target.value); }}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                style={{ width: 92, minHeight: 32, textAlign: 'right', border: '1px solid ' + color.line, borderRadius: radius.sm, background: color.surface, color: color.ink, padding: '0 8px' }} />
            ) },
            { key: 'cost', label: 'Per paying family', align: 'right', render: r => (r.spend && r.paid ? 'Rs.' + Math.round(r.spend / r.paid).toLocaleString('en-IN') : '—') },
          ]} />
        ) : <EmptyState icon="trendUp" title="Nothing yet" text="Links with ?src= will show here once people open them." />}
      </section>

      <div style={A.grid(280)}>
        <section>
          <SectionHeader title="How new people say they heard" />
          <div style={{ ...A.card, ...A.stack(6) }}>
            {Object.keys(report.heard).length ? Object.entries(report.heard).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between' }}><span>{HEARD_LABELS[k] || k}</span><strong style={A.num}>{n}</strong></div>
            )) : <span style={A.muted}>No answers yet.</span>}
          </div>
        </section>
        <section>
          <SectionHeader title="Why they chose their host" />
          <div style={{ ...A.card, ...A.stack(6) }}>
            {Object.keys(report.picks).length ? Object.entries(report.picks).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between' }}><span>{PICK_LABELS[k] || k}</span><strong style={A.num}>{n}</strong></div>
            )) : <span style={A.muted}>No answers yet.</span>}
          </div>
        </section>
        <section>
          <SectionHeader title="Do families come back" />
          <div style={{ ...A.card, ...A.stack(6) }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Parents with a finished booking</span><strong style={A.num}>{report.repeat.completed_parents}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Of them, booked again</span><strong style={A.num}>{report.repeat.repeat_parents} ({pct(report.repeat.repeat_parents, report.repeat.completed_parents)})</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Hosts live / waiting / draft</span><strong style={A.num}>{report.hosts.active || 0} / {report.hosts.pending || 0} / {report.hosts.draft || 0}</strong></div>
          </div>
        </section>
      </div>

      <section>
        <SectionHeader title="Team accounts" subtitle="Left out of every number on this page. Admins, @example.com and @fursday.in accounts are always left out; add family and friends here." />
        <div style={{ ...A.card, ...A.stack(12) }}>
          <div style={A.row(8)}>
            {report.team.map(t => (
              <span key={t.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: color.tile, borderRadius: radius.pill, padding: '6px 12px', fontSize: 13 }}>
                {t.name}
                {t.locked ? <span style={A.muted}>automatic</span> : <button type="button" disabled={busy} onClick={() => toggleTeam(t.id, false)} aria-label={'Count ' + t.name + ' again'} style={{ ...A.small, minHeight: 28, padding: '0 8px' }}>Count again</button>}
              </span>
            ))}
            {!report.team.length && <span style={A.muted}>No team accounts.</span>}
          </div>
          <SearchBox label="Find a person to leave out" value={find} onChange={setFind} placeholder="Type a name to add a team account" />
          {matches.map(u => (
            <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span>{u.name}</span>
              <button type="button" disabled={busy} onClick={() => toggleTeam(u.id, true)} style={A.small}>Leave out of the numbers</button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
