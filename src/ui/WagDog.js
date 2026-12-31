import React, { useState } from 'react';

// A dog drags its person across a strip of its own on Home and host Jobs: tail wagging, the person
// leaning back, running, shouting, sweating, sometimes losing their cap. Every page load picks a
// different dog (seven breeds) and a different person, and a new pair comes along each time the
// strip clears. The strip never overlaps text. Pure CSS (.fw-dog* in index.css), so it keeps moving
// while JavaScript is busy. With reduced motion on the pair stands still and the tail wags a few times.
const NAVY = '#14254A';
const CORAL = '#EB5E7F';
const GOLD = '#F2C14E';

export const BREEDS = {
  desi: { body: '#F2994A', dark: '#D9792A', cream: '#FFF1DC', bodyW: 58, bodyH: 34, legH: 28, ear: 'floppy', tail: 'up' },
  beagle: { body: '#B8743C', dark: '#7A4A22', cream: '#FFF6EA', bodyW: 56, bodyH: 33, legH: 25, ear: 'floppy', tail: 'up' },
  husky: { body: '#8A97AD', dark: '#5C6A82', cream: '#F4F6FA', bodyW: 60, bodyH: 35, legH: 28, ear: 'pointy', tail: 'curl', cap: '#5C6A82' },
  dachshund: { body: '#8B4A2B', dark: '#5E2F18', cream: '#C98F66', bodyW: 92, bodyH: 22, legH: 15, ear: 'floppy', tail: 'thin', snout: 27, hr: 14 },
  pug: { body: '#E6C48E', dark: '#3E322E', cream: '#F7E6C6', bodyW: 46, bodyH: 33, legH: 22, ear: 'folded', tail: 'curl', snout: 11, hr: 17, muzzle: '#5A4A44', mouth: '#F7E6C6' },
  dalmatian: { body: '#FFFFFF', dark: '#23262F', cream: '#FFFFFF', outline: '#D8D0C4', bodyW: 58, bodyH: 33, legH: 30, ear: 'floppy', tail: 'up', spots: true },
  golden: { body: '#E9B450', dark: '#C48A2A', cream: '#F8DDA0', bodyW: 62, bodyH: 36, legH: 28, ear: 'floppy', tail: 'plume' },
};
export const BREED_IDS = Object.keys(BREEDS);

const SHIRTS = ['#3E8EDE', '#7C5CD6', '#2AA198', '#EB5E7F', '#F2C14E', '#E5604D', '#3C9D6B'];
const SKINS = ['#8D5524', '#C68642', '#E0AC69', '#F1C27D', '#A9714B'];
const HAIRS = ['#2B2118', '#4A3224', '#1C1C1C', '#7A4E2A'];
const CAPS = ['#E5604D', '#3E8EDE', '#F2C14E', '#7C5CD6'];

const pickOf = (list, rnd) => list[Math.floor(rnd() * list.length)];

// Pure: a pair is one breed plus one person; the breed never repeats the one before it.
export function pickScene(rnd = Math.random, avoid) {
  const breeds = BREED_IDS.filter(b => b !== avoid);
  return {
    breed: pickOf(breeds, rnd),
    shirt: pickOf(SHIRTS, rnd),
    skin: pickOf(SKINS, rnd),
    hair: pickOf(HAIRS, rnd),
    cap: rnd() < 0.5 ? pickOf(CAPS, rnd) : null,
    pony: rnd() < 0.5,
  };
}

const LAST_KEY = 'fursday_dog_last';
const readLast = () => { try { return localStorage.getItem(LAST_KEY) || undefined; } catch (e) { return undefined; } };
const writeLast = (breed) => { try { localStorage.setItem(LAST_KEY, breed); } catch (e) { /* private mode */ } };

// Shared by every drawn animal: a soft light-to-dark wash over the body and head gives them volume.
export const ShadeDefs = () => (
  <defs>
    <linearGradient id="fw-shade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#fff" stopOpacity="0.32" />
      <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
      <stop offset="1" stopColor="#000" stopOpacity="0.22" />
    </linearGradient>
  </defs>
);
export function Eye({ x, y, r = 2.9, big = false }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r + 0.9} fill="#fff" opacity="0.9" />
      <circle cx={x + 0.2} cy={y} r={r} fill="#5B3A1E" />
      <circle cx={x + 0.4} cy={y} r={r * 0.58} fill={NAVY} />
      <circle cx={x + 1.2} cy={y - 1.1} r={big ? 1.1 : 0.85} fill="#fff" />
    </g>
  );
}
export const Nose = ({ x, y, r = 3.7 }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill="#111827" />
    <ellipse cx={x - 1} cy={y - 1.3} rx={r * 0.45} ry={r * 0.28} fill="#fff" opacity="0.55" />
  </g>
);

const pivot = (x, y) => ({ transformBox: 'view-box', transformOrigin: `${x}px ${y}px` });
const centre = { transformBox: 'fill-box', transformOrigin: 'center' };

const geometry = (b) => {
  const bl = 26;
  const bt = 78 - b.legH - b.bodyH + 6;
  const br = bl + b.bodyW;
  const hr = b.hr || 16;
  const hx = br + 8;
  const hy = bt + 2;
  const sn = b.snout || 21;
  return { bl, bt, br, hr, hx, hy, sn, legTop: bt + b.bodyH - 6, collar: [hx - 8, hy + 14], right: hx + 8 + sn + 4 };
};

const tailPath = (g, type) => {
  const x = g.bl + 4;
  const y = g.bt + 14;
  if (type === 'curl') return `M${x} ${y - 6} C${x - 12} ${y - 10} ${x - 8} ${y - 30} ${x + 4} ${y - 26}`;
  if (type === 'thin') return `M${x} ${y - 4} C${x - 14} ${y - 8} ${x - 22} ${y - 18} ${x - 28} ${y - 28}`;
  return `M${x} ${y} C${x - 14} ${y - 2} ${x - 21} ${y - 15} ${x - 15} ${y - 30}`;
};

// Legs taper from a thick thigh to a slim ankle and end in a paw that points forward.
function Leg({ x, y, w, fill, foot, klass, px }) {
  const ankle = w * 0.6;
  const d = `M${x} ${y} L${x + w} ${y} L${x + w / 2 + ankle / 2 + 0.6} 75 L${x + w / 2 - ankle / 2 + 0.6} 75 Z`;
  return (
    <g className={`fw-leg ${klass}`} style={pivot(px, y)}>
      <path d={d} fill={fill} stroke={fill} strokeWidth="2.4" strokeLinejoin="round" />
      <ellipse cx={x + w / 2 + 2} cy="77.4" rx={w / 2 + 2.4} ry="3.3" fill={foot} />
    </g>
  );
}

// A real dog outline instead of a rounded block: arched back, deep chest, tucked belly, rounded rump.
function Body({ b, g, outline }) {
  const { bl: L, br: R, bt: T } = g;
  const W = b.bodyW;
  const H = b.bodyH;
  const B = T + H;
  const d = `M${L + 8} ${T + 2} C${L + W * 0.3} ${T - 3} ${R - W * 0.3} ${T - 2} ${R - 3} ${T} C${R + 4} ${T + 1} ${R + 5} ${T + H * 0.55} ${R - 2} ${B - 2} C${R - 8} ${B + 1} ${R - W * 0.3} ${B - 1} ${R - W * 0.45} ${B - 4} C${L + W * 0.4} ${B - 6} ${L + W * 0.25} ${B - 4} ${L + 10} ${B + 1} C${L - 4} ${B + 1} ${L - 5} ${T + H * 0.3} ${L + 8} ${T + 2} Z`;
  return (
    <g>
      <ellipse cx={R + 1} cy={T + 7} rx="11" ry="13" fill={b.body} transform={`rotate(-12 ${R + 1} ${T + 7})`} />
      <path d={d} fill={b.body} {...outline} />
      <ellipse cx={R - 3} cy={B - 6} rx="9" ry="6.5" fill={b.cream} opacity="0.9" />
      <ellipse cx={L + W * 0.5} cy={B - 4} rx={W / 2 - 14} ry="3.6" fill={b.cream} opacity="0.7" />
      <path d={d} fill="url(#fw-shade)" />
      <ellipse cx={L + 14} cy={B - 9} rx="12" ry="10" fill={b.dark} opacity="0.13" />
      <ellipse cx={R - 11} cy={B - 9} rx="9" ry="9" fill={b.dark} opacity="0.1" />
    </g>
  );
}

function Dog({ b, g }) {
  const { bl, bt, br, hr, hx, hy, sn, legTop } = g;
  const outline = b.outline ? { stroke: b.outline, strokeWidth: 1.2 } : {};
  const muzzle = b.muzzle || b.cream;
  const mouth = b.mouth || NAVY;
  const tailW = b.tail === 'thin' ? 4.5 : b.tail === 'plume' ? 11 : 8;
  const tailColour = b.tail === 'plume' ? b.dark : b.body;
  const earPivot = b.ear === 'pointy' ? pivot(hx - 2, hy - 14) : pivot(hx - 9, hy - 13);
  const tipAt = { x: g.bl + 4 - 15, y: g.bt + 14 - 30 };
  return (
    <g>
      <Leg x={br - 12} y={legTop} w={9} fill={b.dark} foot={b.cream} klass="fw-leg-b" px={br - 7.5} />
      <Leg x={bl + 14} y={legTop} w={9} fill={b.dark} foot={b.cream} klass="fw-leg-a" px={bl + 18.5} />
      <g className="fw-dog-tail" style={pivot(bl + 4, bt + 14)}>
        <path d={tailPath(g, b.tail)} fill="none" stroke={tailColour} strokeWidth={tailW} strokeLinecap="round" />
        {b.tail === 'up' && <circle cx={tipAt.x} cy={tipAt.y - 1} r="5.2" fill={b.cream} {...outline} />}
      </g>
      <Body b={b} g={g} outline={outline} />
      {[0.22, 0.42, 0.62, 0.8].map((f, i) => <path key={i} d={`M${bl + b.bodyW * f} ${bt + 5 + (i % 2) * 3} q3.5 -2.8 7 0`} fill="none" stroke={b.dark} strokeWidth="1.3" strokeLinecap="round" opacity="0.28" />)}
      {b.spots && [[14, 9, 4.2], [31, 17, 3.6], [47, 8, 4.6], [58, 19, 3.2]].map(([dx, dy, r], i) => <circle key={i} cx={bl + dx} cy={bt + dy} r={r} fill={b.dark} />)}
      <Leg x={br - 16} y={legTop} w={9.5} fill={b.body} foot={b.cream} klass="fw-leg-a" px={br - 11.2} />
      <Leg x={bl + 8} y={legTop} w={9.5} fill={b.body} foot={b.cream} klass="fw-leg-b" px={bl + 12.8} />
      {b.ear === 'pointy' && <path d={`M${hx + 2} ${hy - 12} L${hx + 8} ${hy - 32} L${hx + 13} ${hy - 9} Z`} fill={b.dark} />}
      <circle cx={hx} cy={hy} r={hr} fill={b.body} {...outline} />
      <circle cx={hx} cy={hy} r={hr} fill="url(#fw-shade)" />
      {b.cap && <path d={`M${hx - hr} ${hy} A${hr} ${hr} 0 0 1 ${hx + hr} ${hy} Q${hx} ${hy - 7} ${hx - hr} ${hy} Z`} fill={b.cap} />}
      {b.spots && <circle cx={hx - 3} cy={hy - 9} r="3" fill={b.dark} />}
      <rect x={hx + 8} y={hy} width={sn} height="14" rx="7" fill={muzzle} {...(b.muzzle ? {} : outline)} />
      <Nose x={hx + 8 + sn - 2} y={hy + 4} />
      {[0, 1, 2].map(i => <circle key={i} cx={hx + 14 + i * 3.4} cy={hy + 7 + (i % 2)} r="0.8" fill={b.dark} opacity="0.4" />)}
      <path d={`M${hx + 13} ${hy + 11} q6 5 12 0`} fill="none" stroke={mouth} strokeWidth="1.6" strokeLinecap="round" />
      <ellipse className="fw-dog-tongue" cx={hx + 20} cy={hy + 16} rx="3" ry="4.2" fill={CORAL} style={pivot(hx + 20, hy + 12)} />
      <ellipse cx={hx + 5.5} cy={hy - 10} rx="3" ry="1.6" fill={b.dark} opacity="0.35" />
      <Eye x={hx + 5} y={hy - 4.5} />
      <path d={`M${hx - 12} ${hy + 8} Q${hx - 6} ${hy + 16} ${hx - 9} ${hy + 23}`} fill="none" stroke={CORAL} strokeWidth="5" strokeLinecap="round" />
      <circle cx={hx - 9} cy={hy + 26} r="3.1" fill={GOLD} />
      {b.ear === 'floppy' && (
        <g className="fw-dog-ear" style={earPivot}>
          <ellipse cx={hx - 10} cy={hy - 3} rx="7" ry={b.hr ? 11 : 12.5} fill={b.dark} transform={`rotate(14 ${hx - 10} ${hy - 3})`} />
        </g>
      )}
      {b.ear === 'pointy' && (
        <g className="fw-dog-ear" style={earPivot}>
          <path d={`M${hx - 10} ${hy - 10} L${hx - 6} ${hy - 33} L${hx + 5} ${hy - 13} Z`} fill={b.body} />
          <path d={`M${hx - 7} ${hy - 13} L${hx - 5.5} ${hy - 26} L${hx + 1} ${hy - 14} Z`} fill={b.dark} />
        </g>
      )}
      {b.ear === 'folded' && (
        <g className="fw-dog-ear" style={pivot(hx - 8, hy - 12)}>
          <path d={`M${hx - 13} ${hy - 9} Q${hx - 9} ${hy - 27} ${hx + 3} ${hy - 13} Z`} fill={b.dark} />
        </g>
      )}
    </g>
  );
}

const HIP = [26, 54];
const LEAN = -16;
const rot = (px, py) => {
  const a = LEAN * Math.PI / 180;
  const dx = px - HIP[0];
  const dy = py - HIP[1];
  return [HIP[0] + dx * Math.cos(a) - dy * Math.sin(a), HIP[1] + dx * Math.sin(a) + dy * Math.cos(a)];
};

function Person({ s }) {
  const [hx, hy] = HIP;
  const shoulder = [hx + 2, hy - 26];
  const hand = [shoulder[0] + 24, shoulder[1] + 11];
  const cx = hx;
  const cy = hy - 38;
  return (
    <g>
      <g className="fw-hleg fw-hleg-b" style={pivot(hx, hy)}>
        <rect x={hx - 3.5} y={hy - 2} width="7" height="26" rx="3.5" fill="#233463" />
        <ellipse cx={hx + 1} cy={hy + 24.5} rx="6.5" ry="3.2" fill="#FFF1DC" />
      </g>
      <g className="fw-hleg fw-hleg-a" style={pivot(hx, hy)}>
        <rect x={hx - 3.5} y={hy - 2} width="7" height="26" rx="3.5" fill="#2C3E73" />
        <ellipse cx={hx + 1} cy={hy + 24.5} rx="6.5" ry="3.2" fill="#FFF1DC" />
      </g>
      <g transform={`rotate(${LEAN} ${hx} ${hy})`}>
        <g className="fw-arm" style={pivot(shoulder[0] - 3, shoulder[1])}>
          <line x1={shoulder[0] - 3} y1={shoulder[1]} x2={shoulder[0] - 7} y2={shoulder[1] + 15} stroke={s.skin} strokeWidth="5" strokeLinecap="round" />
          <line x1={shoulder[0] - 3} y1={shoulder[1]} x2={shoulder[0] - 4.5} y2={shoulder[1] + 6} stroke={s.shirt} strokeWidth="7" strokeLinecap="round" />
        </g>
        {s.pony && (
          <g className="fw-pony" style={pivot(cx - 6, cy - 2)}>
            <ellipse cx={cx - 11} cy={cy + 1} rx="3.4" ry="6.5" fill={s.hair} transform={`rotate(25 ${cx - 11} ${cy + 1})`} />
          </g>
        )}
        <rect x={hx - 9} y={hy - 30} width="18" height="32" rx="8" fill={s.shirt} />
        <line x1={shoulder[0]} y1={shoulder[1]} x2={hand[0]} y2={hand[1]} stroke={s.skin} strokeWidth="5.5" strokeLinecap="round" />
        <line x1={shoulder[0]} y1={shoulder[1]} x2={shoulder[0] + 8} y2={shoulder[1] + 3.5} stroke={s.shirt} strokeWidth="7.5" strokeLinecap="round" />
        <circle cx={hand[0]} cy={hand[1]} r="3.4" fill={s.skin} />
        <circle cx={cx} cy={cy} r="8" fill={s.skin} />
        <path d={`M${cx - 8} ${cy} A8 8 0 0 1 ${cx + 8} ${cy} Q${cx + 2} ${cy - 4} ${cx - 8} ${cy} Z`} fill={s.hair} />
        <circle cx={cx + 3.5} cy={cy - 0.5} r="1.3" fill={NAVY} />
        <ellipse cx={cx + 5.5} cy={cy + 3.8} rx="1.8" ry="2.5" fill={NAVY} />
        {s.cap && (
          <g className="fw-hat" style={centre}>
            <path d={`M${cx - 8.5} ${cy - 2} Q${cx} ${cy - 15} ${cx + 8.5} ${cy - 2} Z`} fill={s.cap} />
            <rect x={cx + 3} y={cy - 4} width="11" height="3" rx="1.5" fill={s.cap} />
          </g>
        )}
      </g>
    </g>
  );
}

const DOG_AT = 62;
const K = 1.2;
const VB = { x: -12, y: -22, h: 104, px: 80 };
const onPerson = ([x, y]) => [HIP[0] + (x - HIP[0]) * K, 78 + (y - 78) * K];

export default function WagDog({ style, scene }) {
  const [now, setNow] = useState(() => {
    if (scene) return scene;
    const next = pickScene(Math.random, readLast());
    writeLast(next.breed);
    return next;
  });
  const b = BREEDS[now.breed] || BREEDS.desi;
  const g = geometry(b);
  const [handX, handY] = onPerson(rot(HIP[0] + 26, HIP[1] - 15));
  const collarX = DOG_AT + g.collar[0];
  const collarY = g.collar[1];
  const width = DOG_AT + g.right + 6;
  const vbW = width - VB.x;
  const sag = 5;
  const next = (e) => {
    if (e.target !== e.currentTarget || e.animationName !== 'fw-dog-walk') return;
    const fresh = pickScene(Math.random, now.breed);
    writeLast(fresh.breed);
    setNow(fresh);
  };
  return (
    <div aria-hidden="true" data-testid="wag-dog" className="fw-dogstrip" style={style}>
      <div className="fw-dog" data-breed={now.breed} onAnimationIteration={next}>
        <svg viewBox={`${VB.x} ${VB.y} ${vbW} ${VB.h}`} width={Math.round(vbW * VB.px / VB.h)} height={VB.px} style={{ display: 'block', overflow: 'visible' }}>
          <ShadeDefs />
          <ellipse cx={width / 2 - 2} cy="81" rx={width / 2 - 8} ry="3.4" fill="rgba(21,25,42,0.12)" />
          <g className="fw-dog-bob">
            <g className="fw-speed">
              <line x1="-6" y1="40" x2="6" y2="40" stroke="rgba(21,25,42,0.28)" strokeWidth="2" strokeLinecap="round" />
              <line x1="-10" y1="50" x2="4" y2="50" stroke="rgba(21,25,42,0.22)" strokeWidth="2" strokeLinecap="round" />
              <line x1="-4" y1="60" x2="8" y2="60" stroke="rgba(21,25,42,0.28)" strokeWidth="2" strokeLinecap="round" />
            </g>
            <g transform={`translate(${HIP[0]} 78) scale(${K}) translate(${-HIP[0]} -78)`}><Person s={now} /></g>
            <g transform={`translate(${DOG_AT} 0)`}><Dog b={b} g={g} /></g>
            <path d={`M${handX.toFixed(1)} ${handY.toFixed(1)} Q${((handX + collarX) / 2).toFixed(1)} ${((handY + collarY) / 2 + sag).toFixed(1)} ${collarX} ${collarY}`}
              fill="none" stroke={CORAL} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx={handX} cy={handY} r="3.4" fill="none" stroke={CORAL} strokeWidth="1.8" />
            <g className="fw-bang" style={centre}>
              <rect x="-1.8" y="-10" width="3.6" height="11" rx="1.8" fill={CORAL} transform="translate(-5 -2)" />
              <circle cx="-5" cy="4" r="2.2" fill={CORAL} />
            </g>
            <path className="fw-drop" d="M28 -4 C31 0 31 3 28 3 C25 3 25 0 28 -4Z" fill="#7FC4F5" />
            <path className="fw-drop fw-drop-2" d="M0 12 C3 16 3 19 0 19 C-3 19 -3 16 0 12Z" fill="#7FC4F5" />
          </g>
        </svg>
      </div>
    </div>
  );
}
