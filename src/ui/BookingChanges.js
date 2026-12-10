import React, { useState } from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius, ui } from '../theme';
import { requestReschedule, decideReschedule, reportNoShow, serverUnavailable } from '../paymentsClient';
import { TIME_SLOTS } from '../broadcastMatching';
import { rescheduleRequest, canRequestReschedule, noShowEligible, noShowReported } from '../bookingChanges';
import { serviceStartTime } from '../bookingTime';
import Icon from './Icon';

const small = { ...ui.secondaryButton, minHeight: 44, padding: '0 12px', fontSize: 13, flex: 1 };
const box = (tone) => ({ marginTop: 10, background: color[tone + 'Soft'], borderRadius: radius.md, padding: '10px 12px' });
const CHANGE_ERRORS = {
  host_paused: 'change_errPaused', host_busy: 'change_errBusy', host_full: 'change_errFull', too_late: 'change_errTooLate',
  too_many: 'change_errTooMany', expired: 'change_errExpired', bad_date: 'change_errDate', same_time: 'change_errSame',
};
const SHOW_ERRORS = { mark_arrived_first: 'noShow_errArrived', too_early: 'noShow_errEarly', too_old: 'noShow_errOld' };
const todayISO = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// Moving a booking: ask for a new date or time, answer a request, or take yours back. The server
// checks everything; this only decides what to show. `role` is 'parent' or 'host'.
export function RescheduleBlock({ booking, role, otherName, onChanged }) {
  const { t: tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState(TIME_SLOTS[1]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const request = rescheduleRequest(booking);
  const stop = (e) => e.stopPropagation();

  const run = async (work, doneKey) => {
    setBusy(true); setMessage(null);
    try {
      await work();
      setOpen(false); setReason('');
      setMessage({ tone: 'success', text: tr(doneKey, { name: otherName }) });
      if (onChanged) await onChanged();
    } catch (e) {
      const key = serverUnavailable(e) ? 'change_errUnavailable' : (CHANGE_ERRORS[e.code] || 'change_errGeneric');
      setMessage({ tone: 'warning', text: tr(key) });
      if (e.code === 'expired' && onChanged) await onChanged();
    }
    setBusy(false);
  };

  const feedback = message && <div role="status" style={{ fontSize: font.sm, marginTop: 8, lineHeight: 1.5, fontWeight: 600, color: color[message.tone] }}>{message.text}</div>;
  const vars = request && { name: otherName, date: request.date, time: request.time };

  if (request && ['pending', 'confirmed'].includes(booking.status)) {
    const mine = request.by === role;
    return (
      <div onClick={stop} style={box('info')}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <span style={{ flexShrink: 0, marginTop: 1 }}><Icon name="calendar" size={16} color={color.navy} /></span>
          <div style={{ fontSize: font.sm, color: color.navy, lineHeight: 1.5, fontWeight: 600 }}>
            {tr(mine ? 'change_waiting' : 'change_incoming', vars)}
            {request.reason && <div style={{ fontWeight: 400, marginTop: 2 }}>{tr('change_reasonShown', { reason: request.reason })}</div>}
            <div style={{ fontWeight: 400, marginTop: 2, color: color.muted }}>{tr('change_lapse')}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          {mine ? (
            <button type="button" disabled={busy} onClick={() => run(() => decideReschedule(booking.id, 'withdraw'), 'change_declined')} style={small}>{tr('change_withdraw')}</button>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => run(() => decideReschedule(booking.id, true), 'change_accepted')} style={{ ...ui.primaryButton, minHeight: 44, padding: '0 12px', fontSize: 13, flex: 2 }}>{tr('change_accept')}</button>
              <button type="button" disabled={busy} onClick={() => run(() => decideReschedule(booking.id, false), 'change_declined')} style={small}>{tr('change_decline')}</button>
            </>
          )}
        </div>
        {feedback}
      </div>
    );
  }

  if (!canRequestReschedule(booking, role)) return message ? <div onClick={stop}>{feedback}</div> : null;

  return (
    <div onClick={stop} style={{ marginTop: 10 }}>
      {!open ? (
        <button type="button" onClick={() => { setOpen(true); setMessage(null); }} style={{ ...small, width: '100%', flex: 'none', color: color.navy }}>
          <Icon name="calendar" size={16} /> {tr('change_btn')}
        </button>
      ) : (
        <div style={{ background: color.tile, borderRadius: radius.md, padding: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: color.ink, marginBottom: 4 }}>{tr('change_title')}</div>
          <div style={{ fontSize: font.sm, color: color.muted, lineHeight: 1.5, marginBottom: 10 }}>{tr('change_note', { name: otherName })}</div>
          <label style={ui.label} htmlFor={'cd-' + booking.id}>{tr('change_dateLabel')}</label>
          <input id={'cd-' + booking.id} type="date" value={date} min={todayISO()} onChange={e => setDate(e.target.value)} style={{ ...ui.input, marginBottom: 10 }} />
          <label style={ui.label} htmlFor={'ct-' + booking.id}>{tr('change_timeLabel')}</label>
          <select id={'ct-' + booking.id} value={time} onChange={e => setTime(e.target.value)} style={{ ...ui.input, marginBottom: 10 }}>
            {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <label style={ui.label} htmlFor={'cr-' + booking.id}>{tr('change_reasonLabel')}</label>
          <input id={'cr-' + booking.id} type="text" maxLength={200} value={reason} placeholder={tr('change_reasonPh')} onChange={e => setReason(e.target.value)} style={{ ...ui.input, marginBottom: 12 }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={busy || !date} onClick={() => run(() => requestReschedule(booking.id, date, time, reason.trim()), 'change_sent')} style={{ ...ui.primaryButton, minHeight: 44, flex: 2, fontSize: 14 }}>
              {tr(busy ? 'change_sending' : 'change_send')}
            </button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} style={small}>{tr('change_never')}</button>
          </div>
        </div>
      )}
      {feedback}
    </div>
  );
}

// Nobody started a confirmed booking. After the grace period either side can report the other:
// the server refunds at once when the host never showed any sign of arriving, and asks an admin when the two disagree.
export function NoShowBlock({ booking, role, otherName, onChanged }) {
  const { t: tr } = useLanguage();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const stop = (e) => e.stopPropagation();

  if (noShowReported(booking) && !message) {
    return <div onClick={stop} role="status" style={box('warning')}><span style={{ fontSize: font.sm, color: color.warning, fontWeight: 600, lineHeight: 1.5 }}>{tr('noShow_reviewing')}</span></div>;
  }
  const eligible = noShowEligible(booking);
  if (!eligible && !message) return null;

  const send = async () => {
    setBusy(true);
    try {
      const r = await reportNoShow(booking.id);
      setAsking(false);
      setMessage({ tone: 'success', text: tr(r.outcome === 'review' ? 'noShow_doneReview' : role === 'host' ? 'noShow_doneHost' : 'noShow_doneRefund', { name: otherName }) });
      if (onChanged) await onChanged();
    } catch (e) {
      setMessage({ tone: 'warning', text: tr(serverUnavailable(e) ? 'change_errUnavailable' : (SHOW_ERRORS[e.code] || 'noShow_errGeneric')) });
      setAsking(false);
    }
    setBusy(false);
  };

  if (message) return <div onClick={stop} role="status" style={{ ...box(message.tone), fontSize: font.sm, fontWeight: 600, lineHeight: 1.5, color: color[message.tone] }}>{message.text}</div>;

  const start = serviceStartTime(booking);
  const mins = start ? Math.max(0, Math.round((Date.now() - start.getTime()) / 60000)) : 0;
  return (
    <div onClick={stop} style={box('warning')}>
      <div style={{ fontSize: font.sm, color: color.warning, fontWeight: 600, lineHeight: 1.5 }}>
        {tr(role === 'parent' ? 'noShow_lateParent' : 'noShow_lateHost', { name: otherName, mins })}
      </div>
      {!asking ? (
        <button type="button" onClick={() => setAsking(true)} style={{ ...ui.dangerButton, width: '100%', marginTop: 8, border: `1px solid ${color.line}` }}>
          {tr(role === 'parent' ? 'noShow_parentBtn' : 'noShow_hostBtn')}
        </button>
      ) : (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: font.sm, color: color.text, lineHeight: 1.5, marginBottom: 8 }}>{tr(role === 'parent' ? 'noShow_confirmParent' : 'noShow_confirmHost', { name: otherName })}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={busy} onClick={send} style={{ ...ui.primaryButton, minHeight: 44, flex: 2, fontSize: 14 }}>{tr('noShow_yes')}</button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} style={small}>{tr('noShow_notYet')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
