import React from 'react';
import { color, font, radius } from '../theme';
import { useLanguage } from '../i18n';
import { moneyInHand } from '../paymentsClient';

// Where a booking is, in the order a parent expects: requested, paid and held, accepted, started, done.
export function progressSteps(b) {
  const accepted = ['confirmed', 'active', 'completed'].includes(b.status);
  return [
    { key: 'bookings_stepRequested', done: true },
    { key: 'bookings_stepPaid', done: moneyInHand(b) },
    { key: 'bookings_stepAccepted', done: accepted },
    { key: 'bookings_stepStarted', done: ['active', 'completed'].includes(b.status) },
    { key: 'bookings_stepDone', done: b.status === 'completed' },
  ];
}

export default function BookingProgress({ booking }) {
  const { t: tr } = useLanguage();
  if (!booking || booking.status === 'cancelled') return null;
  const steps = progressSteps(booking);
  const next = steps.findIndex(s => !s.done);
  return (
    <ol aria-label={tr('bookings_progressLabel')} style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'flex', gap: 4 }}>
      {steps.map((s, i) => {
        const tone = s.done ? color.success : i === next ? color.navy : color.faint;
        return (
          <li key={s.key} aria-current={i === next ? 'step' : undefined} style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
            <div style={{ height: 4, borderRadius: radius.pill, background: s.done ? color.success : i === next ? color.navySoft : color.line, marginBottom: 5 }} />
            <span style={{ fontSize: font.xs, lineHeight: 1.25, color: tone, fontWeight: s.done || i === next ? 600 : 400, display: 'block', overflowWrap: 'anywhere' }}>
              <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{tr(s.done ? 'bookings_stepDoneSr' : 'bookings_stepTodoSr')} </span>
              {tr(s.key)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
