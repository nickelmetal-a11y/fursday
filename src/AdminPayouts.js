import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { color, font, ui } from './theme';
import Icon from './ui/Icon';
import { payoutGroups, payoutBucket, sitterNetPaise, tracksTipPayouts, unpaidTipPaise, commissionPctOf } from './adminInsights';
import { logPayoutMarkedPaid } from './auditService';
import { A, Badge, EmptyState, Field, KpiTile, SearchBox, Toolbar, ConfirmDialog, Notice, SectionHeader, rs, rsPaise, serviceLabel, fmtDateTime, updateById } from './AdminUI';
import { runReleaseCheck, releasePayout, adjustMoney, reopenPayout } from './paymentsClient';

const foundingNote = (b, sitter) => {
  if (Number(b?.service_fee_pct) > 0) return '';
  const pct = commissionPctOf(b, sitter);
  return sitter?.is_founding_sitter && pct < 15 ? ' (Founding — ' + pct + '% commission)' : '';
};

// Marks completed jobs as paid out, logs each one, then tells the sitter once
// with the total. `items` is [{ id, amount, tipPaise }] with amount in rupees
// (net). tipPaise is the tip included in that amount, recorded once migration
// 039 is in (undefined before), so a later tip shows as still owed. `before`
// holds the booking's payout fields, put back if the ledger entry can't be saved.
export async function markPayoutsPaid(items) {
  const { data: { user } } = await supabase.auth.getUser();
  for (const it of items) {
    const fields = { payout_status: 'paid', ...(it.tipPaise != null ? { tip_paid_out_paise: it.tipPaise } : null) };
    const { error } = await updateById('bookings', it.id, fields);
    if (error) return { error: error.message };
    // A payout marked paid without its ledger entry is undone.
    const { error: logError } = await supabase.from('payment_events').insert({ booking_id: it.id, kind: 'paid_out', amount_paise: Math.round(it.amount * 100), note: "Paid to the host's UPI" });
    if (logError) {
      await supabase.from('bookings').update({ payout_status: it.before?.payout_status ?? null, ...(it.tipPaise != null ? { tip_paid_out_paise: it.before?.tip_paid_out_paise ?? 0 } : null) }).eq('id', it.id);
      return { error: 'could not save the ledger entry, so nothing was marked paid (' + logError.message + ')' };
    }
    if (user) await logPayoutMarkedPaid(user.id, it.id, it.amount);
  }
  const total = items.reduce((a, it) => a + it.amount, 0);

  // sitterData is read again below (referral bonus check), so it lives at function scope.
  let sitterData;
  try {
    const { data: bookingData } = await supabase.from('bookings').select('sitter_id').eq('id', items[0].id).single();
    if (bookingData) {
      ({ data: sitterData } = await supabase.from('sitter_profiles').select('user_id, users(name)').eq('id', bookingData.sitter_id).single());
      if (sitterData?.users) {
        const { data: contact } = await supabase.rpc('get_user_contact', { target_id: sitterData.user_id });
        const { notifyPayoutMarked } = await import('./notificationService');
        // notifications.user_id is a real users.id FK, not sitter_profiles.id
        await notifyPayoutMarked(sitterData.user_id, contact?.[0]?.email, contact?.[0]?.phone, total * 100, items.length, new Date().toLocaleDateString('en-IN'));
      }
    }
  } catch (notifErr) { console.error('Payout notification failed:', notifErr); }
  // Referral credits are applied from the Referrals tab, after the friend's first completed booking.
  return { total };
}

// Payouts that are not payable yet: still inside the 24h-after-service hold,
// or paused because the parent reported a problem.
function WaitingList({ title, subtitle, rows, sitterById, action }) {
  if (!rows.length) return null;
  return (
    <section aria-label={title} style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: 16, borderBottom: `1px solid ${color.line}` }}><SectionHeader title={title + ' (' + rows.length + ')'} subtitle={subtitle} /></div>
      {rows.map((b, i) => {
        const sitter = sitterById[b.sitter_id];
        return (
          <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderTop: i ? `1px solid ${color.line}` : 'none', background: i % 2 ? color.bg : color.surface }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: font.md, fontWeight: 600 }}>{b.booking_ref} · {sitter?.users?.name || 'Unknown host'}</div>
              <div style={A.muted}>{serviceLabel(b.service_type)} · {b.booking_date || '—'} · {b.payout_status === 'on_hold' ? 'releases ' + fmtDateTime(b.payout_release_at) : b.payout_not_received_at ? 'host reported it missing ' + fmtDateTime(b.payout_not_received_at) : b.payout_status === 'disputed' ? 'parent reported a problem' : 'parent owes ' + rsPaise(b.gross_amount_paise)}</div>
            </div>
            <div style={{ ...A.row(12), flexWrap: 'nowrap' }}>
              <span style={{ fontSize: font.md, fontWeight: 600, ...A.num }}>{rsPaise(sitterNetPaise(b, sitter))}</span>
              {action && action(b)}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export default function AdminPayouts({ bookings, sitters, showMsg, onChanged }) {
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState(null);
  const sitterById = Object.fromEntries(sitters.map(s => [s.id, s]));
  const onHold = bookings.filter(b => payoutBucket(b) === 'on_hold').sort((a, b) => String(a.payout_release_at).localeCompare(String(b.payout_release_at)));
  const disputed = bookings.filter(b => payoutBucket(b) === 'disputed');
  const uncollected = bookings.filter(b => payoutBucket(b) === 'uncollected' && (b.gross_amount_paise || 0) > 0);
  // Payouts marked paid that the host says never arrived, and those still waiting for the host's answer.
  const missing = bookings.filter(b => b.payout_status === 'paid' && b.payout_not_received_at);
  const unconfirmed = bookings.filter(b => b.payout_status === 'paid' && 'payout_confirmed_at' in b && !b.payout_confirmed_at && !b.payout_not_received_at);
  const [collect, setCollect] = useState(null);
  const [collectRef, setCollectRef] = useState('');

  // The parent paid Fursday outside the app (UPI, cash): record it with the
  // reference so the host's payout becomes due. Kept in the Ledger history.
  const recordCollected = async () => {
    setBusy(true);
    try {
      await adjustMoney(collect.id, { payment_status: 'paid' }, 'Parent paid Fursday outside the app: ' + collectRef.trim());
      showMsg('Payment recorded; the payout is now due ✓');
      setCollect(null); setCollectRef('');
      onChanged();
    } catch (e) { showMsg('Could not record the payment: ' + e.message, 'error'); }
    setBusy(false);
  };

  const releaseCheck = async () => {
    setBusy(true);
    try {
      const r = await runReleaseCheck();
      setCheck({ tone: r.errors?.length ? 'warning' : 'success', text: 'Release check done: ' + r.released + ' ready to pay, ' + r.disputed + ' paused for a dispute, ' + r.voided + ' unanswered holds released' + (r.captured ? ', ' + r.captured + ' captured' : '') + (r.reminded ? ', ' + r.reminded + ' reminders sent' : '') + (r.alerted ? ', ' + r.alerted + ' hosts told about a missed request' : '') + (r.expired ? ', ' + r.expired + ' unpaid checkouts cancelled' : '') + '.' + (r.errors?.length ? ' Problems: ' + r.errors.join('; ') : '') + (r.note ? ' ' + r.note : '') });
      onChanged();
    } catch (e) { setCheck({ tone: 'danger', text: 'Release check failed: ' + e.message }); }
    setBusy(false);
  };

  // The admin decides a disputed payout after looking into it (Disputes tab),
  // or releases a finished job before its 24h hold ends.
  const release = async (b, reason) => {
    setBusy(true);
    try {
      await releasePayout(b.id, reason);
      showMsg('Payout moved to Ready ✓');
      onChanged();
    } catch (e) { showMsg('Could not release: ' + e.message, 'error'); }
    setBusy(false);
  };

  // After the transfer was sent again, the host is asked to answer once more.
  const payAgain = async (b) => {
    setBusy(true);
    try {
      await reopenPayout(b.id);
      showMsg('The host has been asked to confirm again ✓');
      onChanged();
    } catch (e) { showMsg('Could not reopen: ' + e.message, 'error'); }
    setBusy(false);
  };

  // Tips that arrived after the job's payout was already paid are owed separately.
  const [tipEvents, setTipEvents] = useState([]);
  const loadTips = useCallback(async () => {
    const { data } = await supabase.from('payment_events').select('*').in('kind', ['tip_unpaid', 'tip_paid']);
    setTipEvents(data || []);
  }, []);
  useEffect(() => { loadTips(); }, [loadTips]);
  const tips = bookings.map(b => ({ booking: b, amount: unpaidTipPaise(b, tipEvents) })).filter(t => t.amount > 0);
  const payTip = async ({ booking: b, amount }) => {
    setBusy(true);
    if (tracksTipPayouts(b)) {
      const { error } = await updateById('bookings', b.id, { tip_paid_out_paise: (b.tip_paid_out_paise || 0) + amount });
      if (error) { setBusy(false); showMsg('Could not mark the tip paid: ' + error.message, 'error'); return; }
    }
    const paidRefs = new Set(tipEvents.filter(e => e.booking_id === b.id && e.kind === 'tip_paid').map(e => e.gateway_ref));
    const open = tipEvents.filter(e => e.booking_id === b.id && e.kind === 'tip_unpaid' && !paidRefs.has(e.gateway_ref));
    const note = "Tip paid to the host's UPI";
    const rows = open.length ? open.map(e => ({ booking_id: b.id, kind: 'tip_paid', amount_paise: e.amount_paise, gateway_ref: e.gateway_ref, note })) : [{ booking_id: b.id, kind: 'tip_paid', amount_paise: amount, note }];
    const { error } = await supabase.from('payment_events').insert(rows);
    setBusy(false);
    if (error && !tracksTipPayouts(b)) { showMsg('Could not mark the tip paid: ' + error.message, 'error'); return; }
    if (error) console.error('payment_events tip_paid insert failed:', error.message);
    try {
      const { createNotification } = await import('./notificationService');
      await createNotification(sitterById[b.sitter_id]?.user_id, 'payout_marked', 'Tip paid!', rsPaise(amount) + ' tip sent to your UPI');
    } catch (e) { console.error('Tip notification failed:', e); }
    showMsg('Tip marked as paid ✓');
    loadTips();
    if (tracksTipPayouts(b)) onChanged();
  };

  // Host bonuses (migration 051) that are unlocked are paid by hand, like tips.
  const [bonuses, setBonuses] = useState([]);
  const loadBonuses = useCallback(async () => {
    try {
      const { data } = await supabase.from('host_milestones').select('*').eq('credit_status', 'unlocked');
      setBonuses(data || []);
    } catch { setBonuses([]); }
  }, []);
  useEffect(() => { loadBonuses(); }, [loadBonuses]);
  const payBonus = async (m) => {
    setBusy(true);
    const { error } = await updateById('host_milestones', m.id, { credit_status: 'paid', paid_at: new Date().toISOString() });
    setBusy(false);
    if (error) { showMsg('Could not mark the bonus paid: ' + error.message, 'error'); return; }
    try {
      const { createNotification } = await import('./notificationService');
      await createNotification(m.user_id, 'bonus_paid', 'Bonus paid!', rsPaise(m.credit_paise) + ' bonus sent to your UPI');
    } catch (e) { console.error('Bonus notification failed:', e); }
    showMsg('Bonus marked as paid ✓');
    loadBonuses();
  };

  const groups = payoutGroups(bookings, sitters);
  const jobs = groups.reduce((a, g) => a + g.items.length, 0);
  const totalDue = groups.reduce((a, g) => a + g.total, 0);
  const q = query.trim().toLowerCase();
  const shown = groups.filter(g => !q || (g.sitter?.users?.name || '').toLowerCase().includes(q) || (g.sitter?.upi_id || '').toLowerCase().includes(q));

  const payItem = (b, net) => ({ id: b.id, amount: net, tipPaise: tracksTipPayouts(b) ? (b.tip_paise || 0) : undefined, before: { payout_status: b.payout_status ?? null, tip_paid_out_paise: b.tip_paid_out_paise ?? 0 } });
  const pay = async (items) => {
    setBusy(true);
    const res = await markPayoutsPaid(items);
    setBusy(false);
    setConfirm(null);
    if (res.error) { showMsg('Could not mark paid: ' + res.error, 'error'); return; }
    showMsg(items.length > 1 ? items.length + ' payouts marked paid (' + rs(res.total) + ') ✓' : 'Payout marked as paid ✓');
    onChanged();
  };

  return (
    <div style={A.stack(16)}>
      <div style={A.grid(170)}>
        <KpiTile label="Payouts pending" value={jobs} />
        <KpiTile label="Total due to hosts" value={rs(totalDue)} tone={totalDue ? 'warning' : undefined} />
        <KpiTile label="Hosts to pay" value={groups.length} />
        <KpiTile label="On hold (not due yet)" value={onHold.length} />
        <KpiTile label="Disputed" value={disputed.length} tone={disputed.length ? 'danger' : undefined} />
        <KpiTile label="Not collected" value={uncollected.length} tone={uncollected.length ? 'warning' : undefined} />
        <KpiTile label="Host says not received" value={missing.length} tone={missing.length ? 'danger' : undefined} />
        <KpiTile label="Paid, awaiting host's answer" value={unconfirmed.length} />
      </div>
      {missing.length > 0 && (
        <WaitingList title="Host says the money did not arrive" subtitle="Check the UPI ID and the transfer, send it again if needed, then press Paid again. The host is asked to confirm once more." rows={missing} sitterById={sitterById}
          action={(b) => <button onClick={() => payAgain(b)} disabled={busy} style={A.small}>Paid again</button>} />
      )}
      <div style={A.row(12)}>
        <button onClick={releaseCheck} disabled={busy} style={A.secondary}><Icon name="refresh" size={16} />Run release check</button>
        <span style={A.muted}>Runs daily on its own. Moves payouts to Ready 24h after a completed service, unless the parent reported a problem.</span>
      </div>
      {check && <Notice tone={check.tone} icon={check.tone === 'success' ? 'check' : 'alert'}>{check.text}</Notice>}
      <SectionHeader title="Ready to pay" subtitle="Pay the host's UPI, then mark paid. Only Ready payouts can be marked paid." />
      {groups.length > 0 && (
        <Toolbar>
          <SearchBox label="Search payouts by host" value={query} onChange={setQuery} placeholder="Search host name or UPI" />
        </Toolbar>
      )}
      {groups.length === 0 && <EmptyState icon="check" title="All payouts up to date" text="Completed jobs that still need paying will appear here, grouped by host." />}
      {groups.length > 0 && shown.length === 0 && <EmptyState icon="search" title="No host matches" />}

      {shown.map(g => {
        const name = g.sitter?.users?.name || 'Unknown host';
        const founding = !!g.sitter?.is_founding_sitter;
        return (
          <section key={g.sitterId || 'unknown'} aria-label={'Payouts for ' + name} style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: 16, borderBottom: `1px solid ${color.line}`, background: color.surface }}>
              <div style={{ minWidth: 0 }}>
                <div style={A.row(6)}>
                  <span style={{ fontSize: font.lg, fontWeight: 700 }}>{name}</span>
                  {founding && <Badge tone="navy" icon="award">Founding</Badge>}
                </div>
                <div style={A.muted}>{g.sitter?.upi_id ? 'UPI ' + g.sitter.upi_id : 'No UPI on file'} · {g.items.length} {g.items.length === 1 ? 'job' : 'jobs'}</div>
              </div>
              <div style={{ ...A.row(12), flexWrap: 'nowrap' }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: font.xs, color: color.muted, fontWeight: 600 }}>Due</div>
                  <div style={{ fontSize: font.xl, fontWeight: 700, ...A.num }}>{rs(g.total)}</div>
                </div>
                {g.items.length > 1 && (
                  <button onClick={() => setConfirm(g)} disabled={busy} style={A.smallPrimary}><Icon name="check" size={14} />Mark all paid ({g.items.length})</button>
                )}
              </div>
            </div>
            {g.items.map(({ booking: b, net }, i) => (
              <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderTop: i ? `1px solid ${color.line}` : 'none', background: i % 2 ? color.bg : color.surface }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: font.md, fontWeight: 600 }}>{b.booking_ref}</div>
                  <div style={A.muted}>{serviceLabel(b.service_type)} · {b.booking_date || new Date(b.created_at).toLocaleDateString('en-IN')} · parent paid {rsPaise(b.gross_amount_paise)}</div>
                </div>
                <div style={{ ...A.row(12), flexWrap: 'nowrap' }}>
                  <span style={{ fontSize: font.md, fontWeight: 600, color: color.success, ...A.num }}>{'Host gets: Rs.' + net + foundingNote(b, g.sitter)}</span>
                  <button onClick={() => pay([payItem(b, net)])} disabled={busy} style={A.small}>Mark paid</button>
                </div>
              </div>
            ))}
          </section>
        );
      })}

      {confirm && (
        <ConfirmDialog title={'Mark ' + confirm.items.length + ' payouts paid?'} confirmLabel={'Yes, mark ' + rs(confirm.total) + ' paid'} busy={busy}
          onCancel={() => setConfirm(null)} onConfirm={() => pay(confirm.items.map(it => payItem(it.booking, it.net)))}>
          Only do this after you have sent {rs(confirm.total)} to {confirm.sitter?.users?.name || 'this host'}{confirm.sitter?.upi_id ? ' (UPI ' + confirm.sitter.upi_id + ')' : ''}. They get one notification for the total.
        </ConfirmDialog>
      )}

      {bonuses.length > 0 && (
        <section aria-label="Bonuses to pay" style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: 16, borderBottom: `1px solid ${color.line}` }}><SectionHeader title={'Bonuses to pay (' + bonuses.length + ')'} subtitle="Milestone bonuses the host has unlocked. Send the amount to the host UPI, then mark it paid." /></div>
          {bonuses.map((m, i) => {
            const sitter = sitterById[m.sitter_id];
            return (
              <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: font.md, fontWeight: 600 }}>{(sitter?.users?.name || 'Unknown host') + ' · ' + m.key.replace(/_/g, ' ')}</div>
                  <div style={A.muted}>{sitter?.upi_id ? 'UPI ' + sitter.upi_id : 'No UPI on file'}</div>
                </div>
                <div style={{ ...A.row(12), flexWrap: 'nowrap' }}>
                  <span style={{ fontSize: font.md, fontWeight: 600, color: color.success, ...A.num }}>{'Bonus: ' + rsPaise(m.credit_paise)}</span>
                  <button onClick={() => payBonus(m)} disabled={busy} style={A.small}>Mark bonus paid</button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {tips.length > 0 && (
        <section aria-label="Tips to pay" style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: 16, borderBottom: `1px solid ${color.line}` }}><SectionHeader title={'Tips to pay (' + tips.length + ')'} subtitle="Tipped after the job's payout was paid. Send the tip to the host's UPI, then mark it paid." /></div>
          {tips.map((tip, i) => {
            const b = tip.booking;
            const sitter = sitterById[b.sitter_id];
            return (
              <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: font.md, fontWeight: 600 }}>{(b.booking_ref || 'Booking') + ' · ' + (sitter?.users?.name || 'Unknown host')}</div>
                  <div style={A.muted}>{sitter?.upi_id ? 'UPI ' + sitter.upi_id : 'No UPI on file'}</div>
                </div>
                <div style={{ ...A.row(12), flexWrap: 'nowrap' }}>
                  <span style={{ fontSize: font.md, fontWeight: 600, color: color.success, ...A.num }}>{'Tip: ' + rsPaise(tip.amount)}</span>
                  <button onClick={() => payTip(tip)} disabled={busy} style={A.small}>Mark tip paid</button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      <WaitingList title="Disputed" subtitle="Paused because the parent reported a problem. Release once the Disputes tab is settled." rows={disputed} sitterById={sitterById}
        action={(b) => <button onClick={() => release(b, 'Dispute settled: released by Fursday')} disabled={busy} style={A.small}>Release to Ready</button>} />
      <WaitingList title="On hold" subtitle="Held until 24 hours after the service. Not payable yet." rows={onHold} sitterById={sitterById}
        action={(b) => ['completed', 'cancelled'].includes(b.status) && <button onClick={() => release(b, 'Released early by Fursday')} disabled={busy} style={A.small}>Release now</button>} />
      <WaitingList title="Not collected" subtitle="Completed, but Fursday has no payment for these, so the host is owed nothing yet. If the parent paid Fursday (UPI, cash), record it and the payout becomes due. If the parent paid the host directly, leave it." rows={uncollected} sitterById={sitterById}
        action={(b) => <button onClick={() => { setCollect(b); setCollectRef(''); }} disabled={busy} style={A.small}>Record payment</button>} />
      {collect && (
        <ConfirmDialog title={'Record ' + rsPaise(collect.gross_amount_paise) + ' received for ' + collect.booking_ref + '?'} confirmLabel="Yes, record it" busy={busy} disabled={collectRef.trim().length < 3}
          onCancel={() => setCollect(null)} onConfirm={recordCollected}>
          <Field label="How it was paid (UPI ref, cash, date)" htmlFor="collect-ref">
            <input id="collect-ref" value={collectRef} onChange={e => setCollectRef(e.target.value)} placeholder="e.g. UPI 4412 on 29 Nov" style={A.input} />
          </Field>
        </ConfirmDialog>
      )}    </div>
  );
}
