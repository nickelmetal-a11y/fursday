import React, { useEffect, useState } from 'react';
import { Paw } from './WalkingPaws';

// Home and host Jobs background: a trail of coloured paw prints walks across
// the screen from one edge to another, then fades. Each trail is one animal
// (dog, cat, puppy or a big dog) in one colour and one size, on a new random
// route. The layer sits behind the page content (see .fw-trails in index.css),
// so text and cards are never covered. The prints are animated by CSS
// (.fw-trail-paw in index.css, keep PRINT_S equal to its animation time); this
// file only decides where they go.
const SPEED_PX_S = 95;
const PRINT_S = 4.2;
const MAX_TRAILS = 2;
const PEAK = 0.3;

const KINDS = [
  { shape: 'dog', min: 22, max: 28 },
  { shape: 'cat', min: 16, max: 22 },
  { shape: 'puppy', min: 14, max: 19 },
  { shape: 'dog', min: 34, max: 42 },
];
export const PALETTE = ['#F2994A', '#2AA198', '#EB5E7F', '#7C5CD6', '#3C9D6B', '#3E8EDE', '#E5604D'];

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

// Cat and puppy prints; the dog print is the shared Paw in WalkingPaws.js.
export function PawShape({ shape, size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ display: 'block' }}>
      <g fill="currentColor">
        {shape === 'cat' && (
          <>
            <circle cx="5.2" cy="10.2" r="2.2" /><circle cx="9.4" cy="6" r="2.4" />
            <circle cx="14.6" cy="6" r="2.4" /><circle cx="18.8" cy="10.2" r="2.2" />
            <path d="M12 11.4c3.7 0 6.3 3.1 6.3 5.7 0 2-1.7 3-3.3 3-1 0-1.9-.5-3-.5s-2 .5-3 .5c-1.6 0-3.3-1-3.3-3 0-2.6 2.6-5.7 6.3-5.7z" />
          </>
        )}
        {shape === 'puppy' && (
          <>
            <ellipse cx="6.2" cy="9.6" rx="2.5" ry="2.9" transform="rotate(-15 6.2 9.6)" />
            <ellipse cx="10.6" cy="6.2" rx="2.6" ry="3" /><ellipse cx="15.4" cy="6.2" rx="2.6" ry="3" />
            <ellipse cx="19" cy="9.6" rx="2.5" ry="2.9" transform="rotate(15 19 9.6)" />
            <ellipse cx="12.6" cy="16.4" rx="5.6" ry="4.4" />
          </>
        )}
      </g>
    </svg>
  );
}

// Pure: a trail is one animal in one colour: a list of prints (position, heading, delay) plus how long it lives.
export function buildTrail(w, h, rnd = Math.random) {
  const from = EDGES[Math.floor(rnd() * EDGES.length)];
  const others = EDGES.filter(e => e !== from);
  const to = rnd() < 0.7 ? OPPOSITE[from] : others[Math.floor(rnd() * others.length)];
  const [ax, ay] = pointOn(from, w, h, rnd);
  const [bx, by] = pointOn(to, w, h, rnd);
  const kind = KINDS[Math.floor(rnd() * KINDS.length)];
  const size = Math.round(kind.min + rnd() * (kind.max - kind.min));
  const tint = PALETTE[Math.floor(rnd() * PALETTE.length)];
  const step = size * 2.4;
  const side = size * 0.36;
  const stepS = +(step / SPEED_PX_S).toFixed(2);
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / len, uy = (by - ay) / len;
  const heading = Math.atan2(ux, -uy) * 180 / Math.PI;
  const count = Math.max(1, Math.floor(len / step));
  const prints = Array.from({ length: count }, (_, i) => {
    const sd = i % 2 ? 1 : -1;
    return {
      x: ax + ux * i * step - uy * sd * side + (rnd() - 0.5) * 6,
      y: ay + uy * i * step + ux * sd * side + (rnd() - 0.5) * 6,
      rotate: Math.round(heading + (rnd() - 0.5) * 12),
      delay: +(i * stepS).toFixed(2),
    };
  });
  return { prints, shape: kind.shape, size, color: tint, lifeMs: Math.ceil((count * stepS + PRINT_S) * 1000) };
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
      later(launch, 4000 + Math.random() * 5000);
    };
    later(launch, 1200);
    return () => { alive = false; timers.forEach(clearTimeout); };
  }, [active]);

  if (!trails.length) return null;
  return (
    <div aria-hidden="true" data-testid="paw-trails" className="fw-trails"
      style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
      {trails.map(t => t.prints.map((p, i) => (
        <span key={`${t.id}-${i}`} className="fw-trail-paw" data-shape={t.shape}
          style={{ left: p.x - t.size / 2, top: p.y - t.size / 2, width: t.size, height: t.size, color: t.color, '--r': `${p.rotate}deg`, '--peak': PEAK, animationDelay: `${p.delay}s` }}>
          {t.shape === 'dog' ? <Paw fill="currentColor" size={t.size} /> : <PawShape shape={t.shape} size={t.size} />}
        </span>
      )))}
    </div>
  );
}
