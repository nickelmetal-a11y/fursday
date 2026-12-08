import React from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius, shadow, ui } from '../theme';
import Icon from './Icon';

export default function ReferCard({ onClick }) {
  const { t: tr } = useLanguage();
  return (
    <button type="button" onClick={onClick}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderRadius: radius.lg, border: `1px solid ${color.line}`, background: color.surface, cursor: 'pointer', fontFamily: font.family, textAlign: 'left', boxShadow: shadow.card }}>
      <span style={{ ...ui.iconTile, background: color.saffronSoft, color: color.saffron, flexShrink: 0 }}><Icon name="gift" size={22} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: color.ink }}>{tr('settings_referEarn')}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: color.muted, marginTop: 2, lineHeight: 1.4 }}>{tr('refer_cardSub')}</span>
      </span>
      <span style={{ ...ui.badge('info'), flexShrink: 0 }}>{tr('refer_cardCta')}</span>
    </button>
  );
}
