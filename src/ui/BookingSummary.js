import React from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius, ui } from '../theme';
import HostPhoto from './HostPhoto';
import Icon from './Icon';

// Computer layout only: the booking so far, beside the form, so the price and the choices stay in view.
export default function BookingSummary({ host, name, area, rows = [], lines = [], total }) {
  const { t: tr } = useLanguage();
  return (
    <aside className="fw-book-rail" aria-label={tr('bookingFlow_summaryTitle')}>
      <div style={{ ...ui.card, padding: 18 }}>
        <div style={{ fontSize: font.xs, fontWeight: 600, letterSpacing: 0.5, textTransform: 'uppercase', color: color.muted, marginBottom: 12 }}>{tr('bookingFlow_summaryTitle')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingBottom: 14, borderBottom: `1px solid ${color.line}` }}>
          <HostPhoto host={host} size={52} rounded={radius.md} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: font.md + 1, fontWeight: 700, color: color.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
            <div style={{ fontSize: font.sm, color: color.muted, display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="pin" size={13} />{area}</div>
          </div>
        </div>
        {rows.map((r, i) => (
          <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
            <span style={{ fontSize: font.sm, color: color.muted }}>{r.label}</span>
            <span style={{ fontSize: font.sm, color: color.ink, fontWeight: 600, textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{r.val}</span>
          </div>
        ))}
        {lines.length > 0 && (
          <div style={{ borderTop: `1px solid ${color.line}`, marginTop: 4, paddingTop: 8 }}>
            {lines.map((l, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '5px 0', fontSize: font.sm, color: l.highlight ? color.success : color.muted, fontWeight: l.strong ? 600 : 400 }}>
                <span>{l.label}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{l.val}</span>
              </div>
            ))}
          </div>
        )}
        {total && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: `1px solid ${color.line}`, marginTop: 8, paddingTop: 12 }}>
            <span style={{ fontSize: font.lg, fontWeight: 700, color: color.ink }}>{tr('payment_totalLabel')}</span>
            <span style={{ fontSize: font.xl, fontWeight: 700, color: color.ink, fontVariantNumeric: 'tabular-nums' }}>{total}</span>
          </div>
        )}
      </div>
    </aside>
  );
}
