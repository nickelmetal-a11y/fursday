import React, { useState } from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius } from '../theme';
import Icon from './Icon';

const STAY = ['boarding', 'daycare'];
const KEY = (id) => 'fursday_prestay_' + id;
const read = (id) => { try { const v = JSON.parse(localStorage.getItem(KEY(id))); return Array.isArray(v) ? v : []; } catch (e) { return []; } };

// Three things to get ready before a confirmed booking starts. Ticks are the parent's own and stay on this device.
export default function PreStayChecklist({ booking, hostName }) {
  const { t: tr } = useLanguage();
  const [done, setDone] = useState(() => read(booking.id));
  const group = STAY.includes(booking.service_type) ? 'stay' : 'visit';
  const toggle = (i) => {
    const next = done.includes(i) ? done.filter(x => x !== i) : [...done, i];
    setDone(next);
    try { localStorage.setItem(KEY(booking.id), JSON.stringify(next)); } catch (e) { /* the ticks just are not remembered */ }
  };
  return (
    <section aria-label={tr('prestay_title')} onClick={(e) => e.stopPropagation()} style={{ marginTop: 10, background: color.navySoft, borderRadius: radius.md, padding: '10px 12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
        <span style={{ fontSize: font.sm, fontWeight: 700, color: color.navy }}>{tr('prestay_title')}</span>
        <span style={{ fontSize: font.xs, color: color.muted, fontVariantNumeric: 'tabular-nums' }}>{tr('prestay_count', { n: done.length, total: 3 })}</span>
      </div>
      {[1, 2, 3].map((n, i) => {
        const on = done.includes(i);
        return (
          <button key={n} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(i)}
            style={{ display: 'flex', gap: 10, alignItems: 'flex-start', width: '100%', minHeight: 44, padding: '8px 0', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
            <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, marginTop: 1, border: `1.5px solid ${on ? color.success : color.line}`, background: on ? color.success : color.surface, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {on && <Icon name="check" size={13} color="#fff" />}
            </span>
            <span style={{ fontSize: font.sm, color: on ? color.muted : color.text, lineHeight: 1.45, textDecoration: on ? 'line-through' : 'none' }}>
              {tr(`prestay_${group}_${n}`, { name: hostName })}
            </span>
          </button>
        );
      })}
    </section>
  );
}
