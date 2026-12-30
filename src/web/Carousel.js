import React, { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon';
import { useLanguage } from '../i18n';
import './landingStrings';

// A native scroller (scroll-snap) with arrows, dots, arrow keys and an optional slow auto-advance.
// Auto-advance pauses on hover, focus, touch and a hidden tab, and never runs with reduced motion on.
const GAP = 20;
const reduced = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Carousel({ label, children, autoMs = 0, className = '' }) {
  const { t: tr } = useLanguage();
  const track = useRef(null);
  const holdUntil = useRef(0);
  const [active, setActive] = useState(0);
  const [edge, setEdge] = useState({ start: true, end: false });
  const items = React.Children.toArray(children);
  const count = items.length;

  const stepPx = () => { const first = track.current?.children?.[0]; return first ? first.getBoundingClientRect().width + GAP : 320; };
  const measure = useCallback(() => {
    const el = track.current; if (!el) return;
    const step = stepPx();
    setActive(Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / step))));
    const room = el.scrollWidth - el.clientWidth > 4;
    setEdge({ start: !room || el.scrollLeft < 4, end: !room || el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, [count]);
  const goTo = (i) => { const el = track.current; if (!el) return; const left = Math.max(0, i) * stepPx(); if (el.scrollTo) el.scrollTo({ left, behavior: reduced() ? 'auto' : 'smooth' }); else el.scrollLeft = left; };
  const move = (dir) => { const el = track.current; if (!el) return; holdUntil.current = Date.now() + 8000; if (el.scrollBy) el.scrollBy({ left: dir * stepPx(), behavior: reduced() ? 'auto' : 'smooth' }); else el.scrollLeft += dir * stepPx(); };

  useEffect(() => { measure(); }, [measure]);
  useEffect(() => {
    if (!autoMs || reduced()) return undefined;
    const id = setInterval(() => {
      const el = track.current;
      if (!el || document.hidden || Date.now() < holdUntil.current) return;
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 4) goTo(0); else if (el.scrollBy) el.scrollBy({ left: stepPx(), behavior: 'smooth' });
    }, autoMs);
    return () => clearInterval(id);
  }, [autoMs]); // eslint-disable-line react-hooks/exhaustive-deps

  const hold = () => { holdUntil.current = Date.now() + 8000; };
  const onKey = (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); move(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); } };

  return (
    <div className={'lp-car ' + className} role="region" aria-roledescription="carousel" aria-label={label}
      onMouseEnter={hold} onMouseMove={hold} onFocus={hold} onTouchStart={hold}>
      <div className="lp-car-track" ref={track} onScroll={measure} tabIndex={0} onKeyDown={onKey}>
        {items.map((child, i) => (
          <div className="lp-car-item" key={child.key ?? i} role="group" aria-roledescription="slide" aria-label={`${i + 1} / ${count}`}>{child}</div>
        ))}
      </div>
      <div className="lp-car-ctl">
        <div className="lp-car-dots" aria-hidden="true">
          {items.map((_, i) => <button key={i} type="button" tabIndex={-1} className={i === active ? 'on' : ''} onClick={() => goTo(i)} />)}
        </div>
        <div className="lp-car-btns">
          <button type="button" className="lp-car-btn" onClick={() => move(-1)} disabled={edge.start} aria-label={tr('landing_prev')}><Icon name="arrowLeft" size={18} /></button>
          <button type="button" className="lp-car-btn" onClick={() => move(1)} disabled={edge.end} aria-label={tr('landing_next')}><Icon name="chevronRight" size={18} /></button>
        </div>
      </div>
    </div>
  );
}
