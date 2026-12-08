import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { useLanguage } from '../i18n';
import { careLevel, CARE_LEVELS } from '../careLevel';
import { color, font, radius, ui } from '../theme';
import Icon from './Icon';

// A hairline of five segments: finished levels are filled, the current one fills as the
// next level gets closer. Tapping it opens the full ladder.
export default function CareLevel({ role, completed, userId, onDark }) {
  const { t: tr } = useLanguage();
  const [count, setCount] = useState(completed ?? null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (completed != null) { setCount(completed); return undefined; }
    if (role !== 'parent' || !userId) return undefined;
    let off = false;
    (async () => {
      try {
        const { data, error } = await supabase.from('bookings').select('id, service_type').eq('pet_parent_id', userId).eq('status', 'completed');
        if (!off && !error) setCount((data || []).filter(b => b.service_type !== 'meet_greet').length);
      } catch (e) { /* the strip simply stays hidden */ }
    })();
    return () => { off = true; };
  }, [role, userId, completed]);

  if (count == null) return null;
  const lv = careLevel(role, count);
  const steps = CARE_LEVELS[role];
  const name = tr(lv.key);
  const track = onDark ? 'rgba(255,255,255,0.22)' : color.line;
  const labelColor = onDark ? color.faint : color.muted;
  const nameColor = onDark ? color.surface : color.ink;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${tr('care_label')}: ${name}`}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: '8px 0', minHeight: 36, cursor: 'pointer', fontFamily: font.family, textAlign: 'left' }}>
        <span style={{ fontSize: 10.5, fontWeight: 600, letterSpacing: 0.8, textTransform: 'uppercase', color: labelColor }}>{tr('care_label')}</span>
        <span aria-hidden="true" style={{ display: 'inline-flex', gap: 3 }}>
          {steps.map((s, i) => (
            <span key={s.key} style={{ width: 16, height: 3, borderRadius: radius.pill, background: track, overflow: 'hidden' }}>
              <span style={{ display: 'block', height: '100%', width: i < lv.index ? '100%' : i === lv.index ? Math.max(18, lv.pct) + '%' : '0%', background: color.saffron, borderRadius: radius.pill }} />
            </span>
          ))}
        </span>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: nameColor }}>{name}</span>
      </button>

      {open && (
        <div role="dialog" aria-modal="true" aria-label={tr('care_sheetTitle')} onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 3200, background: 'rgba(21,25,42,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 480, maxHeight: '88vh', overflowY: 'auto', boxSizing: 'border-box', background: color.surface, borderRadius: '20px 20px 0 0', padding: '20px 16px calc(20px + env(safe-area-inset-bottom))', fontFamily: font.family, color: color.text }}>
            <div style={{ fontSize: font.lg, fontWeight: 700, color: color.ink }}>{tr('care_sheetTitle')}</div>
            <div style={{ fontSize: font.sm, color: color.muted, marginTop: 4, lineHeight: 1.5 }}>{tr(role === 'host' ? 'care_sheetIntroHost' : 'care_sheetIntroParent')}</div>
            <div style={{ margin: '16px 0 8px', border: `1px solid ${color.line}`, borderRadius: radius.md, overflow: 'hidden' }}>
              {steps.map((s, i) => {
                const reached = i <= lv.index;
                return (
                  <div key={s.key} aria-current={i === lv.index ? 'step' : undefined}
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderTop: i ? `1px solid ${color.line}` : 'none', background: i === lv.index ? color.saffronSoft : color.surface }}>
                    <span style={{ ...ui.iconTile, width: 30, height: 30, borderRadius: radius.pill, background: reached ? color.saffron : color.tile, color: reached ? color.surface : color.faint, flexShrink: 0 }}>
                      {reached ? <Icon name="check" size={15} /> : <span style={{ fontSize: 12, fontWeight: 700 }}>{i + 1}</span>}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: font.md, fontWeight: 600, color: color.ink }}>{tr(s.key)}</span>
                      <span style={{ display: 'block', fontSize: font.xs, color: color.muted }}>{s.min === 0 ? tr('care_start') : tr(role === 'host' ? 'care_fromHost' : 'care_fromParent', { n: s.min })}</span>
                    </span>
                    {i === lv.index && <span style={{ fontSize: font.xs, fontWeight: 600, color: color.ink }}>{tr('care_here')}</span>}
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: font.sm, color: color.muted, lineHeight: 1.5 }}>
              {lv.nextKey ? tr('care_toNext', { n: lv.toNext, level: tr(lv.nextKey) }) : tr('care_top')}
            </div>
            <button type="button" onClick={() => setOpen(false)} style={{ ...ui.secondaryButton, marginTop: 16 }}>{tr('care_close')}</button>
          </div>
        </div>
      )}
    </>
  );
}
