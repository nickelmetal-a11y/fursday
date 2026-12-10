import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useLanguage } from '../i18n';
import { color, font, radius, ui } from '../theme';
import { calendarEvent, googleCalendarUrl, icsText, addWorkingDays } from '../bookingTime';
import Icon from './Icon';

const SERVICE_KEYS = { walk30: 'service_walk', boarding: 'service_boarding', daycare: 'service_daycare', dropin: 'service_dropin', housesit: 'service_housesit' };
const chip = { ...ui.secondaryButton, minHeight: 44, padding: '0 12px', fontSize: 13, flex: 1, color: color.navy };

// "Add to calendar": a Google Calendar link everywhere, and an .ics file on the web
// (Apple and Outlook). Native WebViews cannot save a file, so they get the link only.
// forHost words the entry for the host's own diary.
export function AddToCalendar({ booking, otherName, forHost }) {
  const { t: tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const service = SERVICE_KEYS[booking.service_type] ? tr(SERVICE_KEYS[booking.service_type]) : booking.service_type;
  const ev = calendarEvent(booking, {
    title: tr(forHost ? 'cal_titleHost' : 'cal_title', { service, name: otherName }),
    details: tr(forHost ? 'cal_detailsHost' : 'cal_details', { ref: booking.booking_ref || '', name: otherName }),
  });
  if (!ev) return null;

  const downloadIcs = () => {
    const blob = new Blob([icsText(ev, { reminder: tr('cal_reminder') })], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fursday-' + (booking.booking_ref || 'booking') + '.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, minWidth: 0 }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} style={{ ...chip, width: '100%' }}>
        <Icon name="calendar" size={16} /> {tr('cal_add')}
      </button>
      {open && (
        <div role="group" aria-label={tr('cal_add')} style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
          <a href={googleCalendarUrl(ev)} target="_blank" rel="noopener noreferrer" style={{ ...chip, flex: 'none', textDecoration: 'none', boxSizing: 'border-box' }}>
            <Icon name="calendar" size={16} /> {tr('cal_google')}
          </a>
          {!Capacitor.isNativePlatform() && (
            <button type="button" onClick={downloadIcs} style={{ ...chip, flex: 'none' }}>
              <Icon name="download" size={16} /> {tr('cal_ics')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Where a cancelled booking's refund is: confirmed, sent, and when a bank usually shows it.
export function RefundTimeline({ booking }) {
  const { t: tr, lang } = useLanguage();
  const refundPaise = booking.refund_amount_paise || 0;
  if (booking.status !== 'cancelled' || refundPaise <= 0 || ['voided', 'unpaid'].includes(booking.payment_status)) return null;
  const locale = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const day = (d) => d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const cancelledOn = booking.cancelled_at ? new Date(booking.cancelled_at) : null;
  const sent = ['refunded', 'partially_refunded'].includes(booking.payment_status);
  const arrives = cancelledOn ? addWorkingDays(cancelledOn, 7) : null;
  const steps = [
    { done: true, text: tr('refund_stepCancelled', { date: cancelledOn ? day(cancelledOn) : '' }).trim() },
    { done: sent, text: tr(sent ? 'refund_stepSent' : 'refund_stepInProgress') },
    { done: false, text: arrives ? tr('refund_stepArrives', { date: day(arrives) }) : tr('refund_stepArrivesSoon') },
  ];
  return (
    <div role="group" aria-label={tr('refund_title', { amount: Math.round(refundPaise / 100), pct: booking.refund_percentage ?? 0 })}
      style={{ marginTop: 10, background: color.tile, borderRadius: radius.md, padding: '10px 12px' }}>
      <div style={{ fontSize: font.sm, fontWeight: 700, color: color.ink, marginBottom: 6 }}>{tr('refund_title', { amount: Math.round(refundPaise / 100), pct: booking.refund_percentage ?? 0 })}</div>
      {steps.map((s, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: font.sm, color: s.done ? color.ink : color.muted, lineHeight: 1.5, marginTop: i ? 4 : 0 }}>
          <span aria-hidden="true" style={{ flexShrink: 0, marginTop: 3, width: 14, height: 14, borderRadius: radius.pill, background: s.done ? color.success : 'transparent', border: `2px solid ${s.done ? color.success : color.line}`, boxSizing: 'border-box' }} />
          <span>{s.text}</span>
        </div>
      ))}
    </div>
  );
}
