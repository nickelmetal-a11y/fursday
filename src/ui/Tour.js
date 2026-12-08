import React, { useState } from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius, ui } from '../theme';
import Icon from './Icon';

const STEPS = {
  parent: [
    { id: 'p1', icon: 'home' },
    { id: 'p2', icon: 'search' },
    { id: 'p3', icon: 'calendar' },
    { id: 'p4', icon: 'key' },
    { id: 'p5', icon: 'message' },
    { id: 'p6', icon: 'gift' },
  ],
  host: [
    { id: 'h1', icon: 'briefcase' },
    { id: 'h2', icon: 'key' },
    { id: 'h3', icon: 'camera' },
    { id: 'h4', icon: 'wallet' },
    { id: 'h5', icon: 'user' },
    { id: 'h6', icon: 'gift' },
  ],
};

const seenKey = (role, userId) => `fursday_tour_${role}_${userId}`;
const readSeen = (key) => { try { return !!localStorage.getItem(key); } catch (e) { return true; } };
const writeSeen = (key) => { try { localStorage.setItem(key, '1'); } catch (e) { /* the prompt may show again, which is harmless */ } };

// A short walk-through for parents and hosts, one card per step.
export default function AppTour({ role, onClose }) {
  const { t: tr } = useLanguage();
  const steps = STEPS[role] || STEPS.parent;
  const [i, setI] = useState(0);
  const step = steps[i];
  const last = i === steps.length - 1;

  return (
    <div role="dialog" aria-modal="true" aria-label={tr('tour_title')}
      style={{ position: 'fixed', inset: 0, zIndex: 3600, background: color.bg, display: 'flex', flexDirection: 'column', fontFamily: font.family, padding: 'calc(16px + env(safe-area-inset-top)) 20px calc(20px + env(safe-area-inset-bottom))' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        <span style={{ fontSize: font.sm, color: color.muted, fontWeight: 600 }}>{tr('tour_step', { n: i + 1, total: steps.length })}</span>
        <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: color.navy, fontWeight: 600, fontSize: font.md, cursor: 'pointer', minHeight: 44, padding: '0 4px', fontFamily: font.family }}>{tr('tour_skip')}</button>
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', maxWidth: 380, width: '100%', margin: '0 auto' }}>
        <span style={{ ...ui.iconTile, width: 84, height: 84, borderRadius: radius.xl, background: color.navySoft, color: color.navy }}>
          <Icon name={step.icon} size={38} />
        </span>
        <h2 style={{ fontSize: 24, fontWeight: 700, color: color.ink, margin: '28px 0 10px', letterSpacing: -0.3, lineHeight: 1.25 }}>{tr(`tour_${step.id}_title`)}</h2>
        <p style={{ fontSize: font.lg, color: color.muted, lineHeight: 1.65, margin: 0 }}>{tr(`tour_${step.id}_body`)}</p>
      </div>

      <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 18 }}>
        {steps.map((s, n) => <span key={s.id} style={{ width: n === i ? 22 : 7, height: 7, borderRadius: radius.pill, background: n === i ? color.saffron : color.line, transition: 'width 0.2s' }} />)}
      </div>

      <div style={{ display: 'flex', gap: 10, maxWidth: 380, width: '100%', margin: '0 auto' }}>
        {i > 0 && <button type="button" onClick={() => setI(i - 1)} style={{ ...ui.secondaryButton, flex: 1 }}>{tr('tour_back')}</button>}
        <button type="button" onClick={() => (last ? onClose() : setI(i + 1))} style={{ ...ui.primaryButton, flex: 2 }}>{tr(last ? 'tour_done' : 'tour_next')}</button>
      </div>
    </div>
  );
}

// The one-time invitation on Home and Jobs. "Take a tour" in Settings reopens the tour any time.
export function TourEntry({ role, userId, style }) {
  const { t: tr } = useLanguage();
  const key = seenKey(role, userId);
  const [seen, setSeen] = useState(() => readSeen(key));
  const [open, setOpen] = useState(false);

  const finish = () => { writeSeen(key); setSeen(true); setOpen(false); };
  if (!userId) return null;

  return (
    <>
      {!seen && !open && (
        <div style={{ ...style }}>
        <div style={{ ...ui.card, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: color.navySoft, border: `1px solid ${color.line}` }}>
          <span style={{ ...ui.iconTile, width: 40, height: 40, background: color.surface, color: color.navy, flexShrink: 0 }}><Icon name="sparkle" size={20} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: font.md, fontWeight: 700, color: color.ink }}>{tr('tour_promptTitle')}</span>
            <span style={{ display: 'block', fontSize: font.sm, color: color.muted, marginTop: 2 }}>{tr('tour_promptSub')}</span>
          </span>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2, flexShrink: 0 }}>
            <button type="button" onClick={() => setOpen(true)} style={{ border: 'none', background: color.navy, color: color.surface, borderRadius: radius.pill, padding: '0 14px', minHeight: 36, fontWeight: 600, fontSize: font.sm, cursor: 'pointer', fontFamily: font.family }}>{tr('tour_start')}</button>
            <button type="button" onClick={finish} style={{ border: 'none', background: 'none', color: color.muted, fontSize: font.xs, minHeight: 28, cursor: 'pointer', fontFamily: font.family }}>{tr('tour_notNow')}</button>
          </span>
        </div>
        </div>
      )}
      {open && <AppTour role={role} onClose={finish} />}
    </>
  );
}
