import React, { useEffect, useState } from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius } from '../theme';
import Icon from './Icon';

// First screen for visitors: says what Fursday is without getting in the way.
// A. One line fades through four short phrases (opacity only, fixed height, nothing moves).
// B. Find, Meet, Book light up one after another once, then rest.
// Both stop at their first state under tests (`active` is off, like PawTrails); the timers would otherwise leave pending updates.
const LINES = ['whatis_line1', 'whatis_line2', 'whatis_line3', 'whatis_line4'];
const STEPS = [
  { icon: 'search', key: 'whatis_stepFind' },
  { icon: 'users', key: 'whatis_stepMeet' },
  { icon: 'calendar', key: 'whatis_stepBook' },
];
const HOLD_MS = 3200;
const FADE_MS = 350;
const STEP_MS = 700;
const START_MS = 500;

const srOnly = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 };

export default function WhatIsFursday({ style, active = process.env.NODE_ENV !== 'test' }) {
  const { t: tr } = useLanguage();
  const [line, setLine] = useState(0);
  const [shown, setShown] = useState(true);
  const [lit, setLit] = useState(active ? 0 : STEPS.length + 1);

  useEffect(() => {
    if (!active) return undefined;
    let swap;
    const every = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setShown(false);
      swap = setTimeout(() => { setLine((n) => (n + 1) % LINES.length); setShown(true); }, FADE_MS);
    }, HOLD_MS);
    return () => { clearInterval(every); clearTimeout(swap); };
  }, [active]);

  useEffect(() => {
    if (!active) return undefined;
    let n = 0;
    let timer;
    const next = () => { n += 1; setLit(n); if (n <= STEPS.length) timer = setTimeout(next, STEP_MS); };
    timer = setTimeout(next, START_MS);
    return () => clearTimeout(timer);
  }, [active]);

  const stateOf = (i) => (lit === i + 1 ? 'on' : lit > i + 1 ? 'done' : 'idle');

  return (
    <section aria-label={tr('whatis_aria')} style={{ ...style }}>
      <span style={srOnly}>{LINES.map((k) => tr(k)).join('. ')}</span>
      <div aria-hidden="true" style={{ minHeight: 54, display: 'flex', alignItems: 'center' }}>
        <div style={{ fontSize: font.xxl, fontWeight: 700, color: color.ink, letterSpacing: -0.3, lineHeight: 1.2, opacity: shown ? 1 : 0, transition: `opacity ${FADE_MS}ms ease` }}>
          {tr(LINES[line])}
        </div>
      </div>
      <ol aria-hidden="true" style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        {STEPS.map((s, i) => {
          const st = stateOf(i);
          return (
            <React.Fragment key={s.key}>
              {i > 0 && <li style={{ color: color.faint, display: 'flex' }}><Icon name="chevronRight" size={16} /></li>}
              <li data-state={st} className={st === 'on' ? 'fw-step-on' : undefined}
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px 6px 6px', borderRadius: radius.pill, fontSize: font.md, fontWeight: 600,
                  background: st === 'on' ? color.navy : color.navySoft, color: st === 'on' ? '#FFFFFF' : color.navy, opacity: st === 'idle' ? 0.55 : 1,
                  transition: 'background 300ms ease, color 300ms ease, opacity 300ms ease' }}>
                <span style={{ width: 28, height: 28, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', background: st === 'on' ? 'rgba(255,255,255,0.18)' : color.surface }}>
                  <Icon name={s.icon} size={16} />
                </span>
                {tr(s.key)}
              </li>
            </React.Fragment>
          );
        })}
      </ol>
    </section>
  );
}
