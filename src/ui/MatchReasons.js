import React from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius, ui } from '../theme';
import Icon from './Icon';

// compact: the short lines under an Explore card. Full: the card on a host profile.
export default function MatchReasons({ reasons, pet, compact }) {
  const { t: tr } = useLanguage();
  if (!reasons || (!reasons.good.length && !reasons.ask.length)) return null;
  const line = (r, tone) => (
    <li key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: compact ? font.sm : font.md, color: tone === 'good' ? color.text : color.warning, lineHeight: 1.4 }}>
      <Icon name={tone === 'good' ? 'check' : 'info'} size={compact ? 14 : 16} color={tone === 'good' ? color.success : color.warning} style={{ flexShrink: 0, marginTop: 2 }} />
      <span>{tr(r.key, r.vars)}</span>
    </li>
  );
  if (compact) {
    const shown = [...reasons.good.slice(0, 2).map(r => [r, 'good']), ...reasons.ask.slice(0, 1).map(r => [r, 'ask'])];
    return <ul aria-label={tr('match_title', { pet: pet?.name || '' })} style={{ listStyle: 'none', margin: '0 0 12px', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6, background: color.successSoft, borderRadius: radius.md }}>{shown.map(([r, tone]) => line(r, tone))}</ul>;
  }
  return (
    <section aria-label={tr('match_title', { pet: pet?.name || '' })} style={ui.card}>
      <h2 style={ui.sectionTitle}>{tr('match_title', { pet: pet?.name || '' })}</h2>
      {reasons.good.length > 0 && <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>{reasons.good.map(r => line(r, 'good'))}</ul>}
      {reasons.ask.length > 0 && (
        <>
          <div style={{ fontSize: font.sm, fontWeight: 700, color: color.muted, margin: '12px 0 6px', textTransform: 'uppercase', letterSpacing: 0.4 }}>{tr('match_askTitle')}</div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>{reasons.ask.map(r => line(r, 'ask'))}</ul>
        </>
      )}
    </section>
  );
}
