import React from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius, ui } from '../theme';
import Icon from './Icon';
import { hostChecks, checksDone } from '../trustChecks';

const ICONS = { kyc: 'shield', phone: 'phone', home: 'home', visit: 'check' };

// The "Checked by Fursday" card on a host profile: every check is listed, done or not yet, with the month it was done.
export default function CheckedByFursday({ card, memberSince }) {
  const { t: tr, lang } = useLanguage();
  const rows = hostChecks(card);
  const done = checksDone(rows);
  const month = (at) => (at ? new Date(at).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short', year: 'numeric' }) : '');
  return (
    <section aria-label={tr('checks_title')} style={ui.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
        <h2 style={{ ...ui.sectionTitle, margin: 0 }}>{tr('checks_title')}</h2>
        <span style={{ fontSize: font.sm, color: color.muted, fontVariantNumeric: 'tabular-nums' }}>{tr('checks_count', { done, total: rows.length })}</span>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.map((r, i) => (
          <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
            <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: radius.pill, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, background: r.done ? color.successSoft : color.tile, color: r.done ? color.success : color.muted }}>
              <Icon name={ICONS[r.id]} size={16} />
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: font.md, fontWeight: 600, color: r.done ? color.ink : color.muted }}>{tr('check_' + r.id)}</span>
              <span style={{ display: 'block', fontSize: font.sm, color: color.muted, lineHeight: 1.4 }}>{tr('check_' + r.id + 'Desc')}</span>
            </span>
            <span style={{ fontSize: font.sm, fontWeight: 600, whiteSpace: 'nowrap', color: r.done ? color.success : color.muted }}>
              {r.done ? (r.at ? tr('checks_doneOn', { date: month(r.at) }) : tr('checks_done')) : tr('checks_notYet')}
            </span>
          </li>
        ))}
      </ul>
      {memberSince && <div style={{ fontSize: font.sm, color: color.muted, marginTop: 6, paddingTop: 10, borderTop: `1px solid ${color.line}` }}>{tr('checks_memberSince', { date: month(memberSince) })}</div>}
    </section>
  );
}
