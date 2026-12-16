import React, { useEffect, useState } from 'react';
import { Paw } from './WalkingPaws';
import { color } from '../theme';

// Home and host Jobs background: a faint trail of paw prints walks across the
// screen from one edge to another, then fades. Each trail takes a new random
// route. The prints are animated by CSS (.fw-trail-paw in index.css, keep
// PRINT_S equal to its animation time); this file only decides where they go.
const STEP_PX = 56;
const SIDE_PX = 8;
const STEP_S = 0.6;
const PRINT_S = 4.2;
const MAX_TRAILS = 2;
const PAW_PX = 22;

const EDGES = ['left', 'right', 'top', 'bottom'];
const OPPOSITE = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };

const pointOn = (edge, w, h, rnd) => {
  const along = 0.12 + rnd() * 0.76;
  const out = 24;
  if (edge === 'left') return [-out, h * along];
  if (edge === 'right') return [w + out, h * along];
  if (edge === 'top') return [w * along, -out];
  return [w * along, h + out];
};

// Pure: a trail is a list of prints (position, heading, delay) plus how long it lives.
export function buildTrail(w, h, rnd = Math.random) {
  const from = EDGES[Math.floor(rnd() * EDGES.length)];
  const others = EDGES.filter(e => e !== from);
  const to = rnd() < 0.7 ? OPPOSITE[from] : others[Math.floor(rnd() * others.length)];
  const [ax, ay] = pointOn(from, w, h, rnd);
  const [bx, by] = pointOn(to, w, h, rnd);
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / len, uy = (by - ay) / len;
  const heading = Math.atan2(ux, -uy) * 180 / Math.PI;
  const count = Math.max(1, Math.floor(len / STEP_PX));
  const prints = Array.from({ length: count }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    return {
      x: ax + ux * i * STEP_PX - uy * side * SIDE_PX + (rnd() - 0.5) * 6,
      y: ay + uy * i * STEP_PX + ux * side * SIDE_PX + (rnd() - 0.5) * 6,
      rotate: Math.round(heading + (rnd() - 0.5) * 12),
      delay: +(i * STEP_S).toFixed(2),
    };
  });
  return { prints, lifeMs: Math.ceil((count * STEP_S + PRINT_S) * 1000) };
}

// `active` is off under tests (a timer loop would leave pending state updates
// in every screen test); the unit test turns it on.
export default function PawTrails({ active = process.env.NODE_ENV !== 'test' }) {
  const [trails, setTrails] = useState([]);

  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    let nextId = 0;
    const timers = new Set();
    const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
    const launch = () => {
      if (!alive) return;
      if (!document.hidden) {
        const trail = { id: nextId++, ...buildTrail(window.innerWidth, window.innerHeight) };
        setTrails(list => (list.length >= MAX_TRAILS ? list : [...list, trail]));
        later(() => alive && setTrails(list => list.filter(x => x.id !== trail.id)), trail.lifeMs);
      }
      later(launch, 5000 + Math.random() * 6000);
    };
    later(launch, 1200);
    return () => { alive = false; timers.forEach(clearTimeout); };
  }, [active]);

  if (!trails.length) return null;
  return (
    <div aria-hidden="true" data-testid="paw-trails"
      style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 1, color: color.navy }}>
      {trails.map(t => t.prints.map((p, i) => (
        <span key={`${t.id}-${i}`} className="fw-trail-paw"
          style={{ left: p.x - PAW_PX / 2, top: p.y - PAW_PX / 2, '--r': `${p.rotate}deg`, animationDelay: `${p.delay}s` }}>
          <Paw fill="currentColor" size={PAW_PX} />
        </span>
      )))}
    </div>
  );
}
