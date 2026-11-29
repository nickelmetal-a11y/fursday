import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import AdminAttention from './AdminAttention';
import { weekOverWeek, unpaidPayouts, sitterNetPaise } from './adminInsights';
import { A, KpiTile, Delta, DataTable, SectionHeader, StatusBadge, EmptyState, Notice, rs, rsPaise, serviceLabel, fmtDateTime } from './AdminUI';

// When the money job (/api/payments/sweep: releases, refunds, reminders, host
// alerts) last ran, from migration 041's job_runs. Nothing shows before 041.
export function JobStatus({ run, now = Date.now() }) {
  if (!run) return null;
  const hours = (now - new Date(run.created_at).getTime()) / 36e5;
  const late = hours > 26;
  const tone = !run.ok ? 'danger' : late ? 'warning' : 'success';
  const what = run.summary ? ['released', 'reminded', 'alerted', 'voided', 'expired'].filter(k => run.summary[k]).map(k => run.summary[k] + ' ' + k).join(', ') : '';
  return (
    <Notice tone={tone} icon={run.ok && !late ? 'check' : 'alert'}>
      {'Money job last ran ' + fmtDateTime(run.created_at) + ' (' + (run.trigger === 'admin' ? 'by an admin' : 'scheduled') + ')'}
      {run.ok ? (what ? ': ' + what + '.' : ': nothing to do.') : ': problems: ' + (run.errors || []).join('; ')}
      {late && ' It should run at least daily: check the Vercel cron or the hourly Supabase job.'}
    </Notice>
  );
}

export default function AdminOverview({ bookings, sitters, onOpenBooking, onGoTab }) {
  const [users, setUsers] = useState([]);
  const [lastRun, setLastRun] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data } = await supabase.from('users').select('id, created_at');
        if (live) setUsers(Array.isArray(data) ? data : []);
      } catch (e) { console.error('Could not load users for overview:', e); }
      try {
        const { data, error } = await supabase.from('job_runs').select('*').eq('job', 'sweep').order('created_at', { ascending: false }).limit(1);
        if (live && !error && Array.isArray(data)) setLastRun(data[0] || null);
      } catch (e) { /* before migration 041 */ }
    })();
    return () => { live = false; };
  }, []);

  const { current: cur, previous: prev } = weekOverWeek({ bookings, sitters, users });
  const sitterById = Object.fromEntries(sitters.map(s => [s.id, s]));
  const completed = bookings.filter(b => b.status === 'completed');
  const totalGmv = completed.reduce((sum, b) => sum + (b.gross_amount_paise || 0) / 100, 0);
  const payoutsDue = unpaidPayouts(bookings).reduce((sum, b) => sum + sitterNetPaise(b, sitterById[b.sitter_id]) / 100, 0);
  const pendingCount = sitters.filter(s => s.status === 'pending').length;

  const recentColumns = [
    { key: 'ref', label: 'Ref', nowrap: true, render: b => <span style={{ fontWeight: 600 }}>{b.booking_ref}</span> },
    { key: 'parent', label: 'Parent', render: b => b.users?.name || '—' },
    { key: 'sitter', label: 'Host', render: b => sitterById[b.sitter_id]?.users?.name || '—' },
    { key: 'service', label: 'Service', nowrap: true, render: b => serviceLabel(b.service_type) },
    { key: 'date', label: 'Date', nowrap: true, render: b => b.booking_date || '—' },
    { key: 'amount', label: 'Amount', align: 'right', render: b => rsPaise(b.gross_amount_paise) },
    { key: 'status', label: 'Status', render: b => <StatusBadge status={b.status} /> },
  ];

  return (
    <div style={A.stack(20)}>
      <section>
        <SectionHeader title="Last 7 days" subtitle="Compared with the 7 days before." />
        <div style={A.grid(180)}>
          <KpiTile label="New bookings" value={cur.bookings} sub={<Delta current={cur.bookings} previous={prev.bookings} />} />
          <KpiTile label="GMV completed" value={rs(cur.gmv)} sub={<Delta current={cur.gmv} previous={prev.gmv} format={rs} />} />
          <KpiTile label="New parents" value={cur.newParents} sub={<Delta current={cur.newParents} previous={prev.newParents} />} />
          <KpiTile label="New hosts" value={cur.newSitters} sub={<Delta current={cur.newSitters} previous={prev.newSitters} />} />
          <KpiTile label="Cancellation rate" value={cur.cancelRate + '%'} sub={<Delta current={cur.cancelRate} previous={prev.cancelRate} format={n => n + ' pts'} higherIsBetter={false} />} />
        </div>
      </section>

      <JobStatus run={lastRun} />
      <AdminAttention bookings={bookings} sitters={sitters} onOpenBooking={onOpenBooking} onGoTab={onGoTab} />

      <section>
        <SectionHeader title="All time" />
        <div style={A.grid(150)}>
          <KpiTile label="Pending" value={pendingCount} tone={pendingCount ? 'warning' : undefined} />
          <KpiTile label="Active hosts" value={sitters.filter(s => s.status === 'active').length} />
          <KpiTile label="Bookings" value={bookings.length} />
          <KpiTile label="Completed" value={completed.length} />
          <KpiTile label="GMV" value={rs(totalGmv)} />
          <KpiTile label="Payouts due" value={rs(payoutsDue)} tone={payoutsDue ? 'danger' : undefined} />
        </div>
      </section>

      <section>
        <SectionHeader title="Recent bookings" action={<button onClick={() => onGoTab('bookings')} style={A.small}>All bookings</button>} />
        {bookings.length === 0
          ? <EmptyState icon="calendar" title="No bookings yet" />
          : <DataTable label="Recent bookings" columns={recentColumns} rows={bookings.slice(0, 8)} onRowClick={b => onOpenBooking(b.id)} />}
      </section>
    </div>
  );
}
