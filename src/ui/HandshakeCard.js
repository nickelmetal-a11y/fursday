import React from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius, ui } from '../theme';
import Icon from './Icon';

// Shows what the start and finish code looks like before anyone has booked.
export default function HandshakeCard() {
  const { t: tr } = useLanguage();
  const digits = ['4', '2', '7', '1'];
  return (
    <section aria-label={tr('handshake_title')} style={{ ...ui.card, margin: '18px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ ...ui.iconTile, width: 40, height: 40 }}><Icon name="key" size={20} /></span>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ ...ui.sectionTitle, margin: 0 }}>{tr('handshake_title')}</h2>
          <div style={{ fontSize: font.sm, color: color.muted }}>{tr('handshake_tag')}</div>
        </div>
      </div>
      <div aria-hidden="true" style={{ display: 'flex', gap: 8 }}>
        {digits.map((d, i) => (
          <span key={i} style={{ flex: 1, maxWidth: 56, height: 56, borderRadius: radius.md, background: color.navySoft, border: `1px solid ${color.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: font.xxl, fontWeight: 700, color: color.navy, fontVariantNumeric: 'tabular-nums' }}>{d}</span>
        ))}
      </div>
      <p style={{ margin: 0, fontSize: font.md, color: color.text, lineHeight: 1.5 }}>{tr('handshake_body')}</p>
    </section>
  );
}
