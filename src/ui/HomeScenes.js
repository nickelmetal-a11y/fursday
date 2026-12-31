import React from 'react';
import { BREEDS, ShadeDefs, Eye, Nose } from './WagDog';

// What a dog does at home: stretched out on the sofa, asleep by the fireplace, warming up in front of a heater.
// Each scene is a small drawn room with its own moving parts (tail, breathing, flames, heat, hearts, Zzz). All
// motion is CSS (.fw-sc* in index.css). With reduced motion on, the rooms stay still except for a few tail wags.
const NAVY = '#14254A';
const CORAL = '#EB5E7F';
const pivot = (x, y) => ({ transformBox: 'view-box', transformOrigin: `${x}px ${y}px` });
const centre = { transformBox: 'fill-box', transformOrigin: 'center' };

// A dog lying down, facing right: haunch, folded front legs, head on or above the paws.
// `asleep` closes the eye and lets the belly rise and fall; awake dogs blink and lift their head.
export function LyingDog({ b, asleep = false, tx = 0, ty = 0, flip = false, scale = 1 }) {
  const outline = b.outline ? { stroke: b.outline, strokeWidth: 1.1 } : {};
  const muzzle = b.muzzle || b.cream;
  const tailW = b.tail === 'thin' ? 4.5 : b.tail === 'plume' ? 10 : 7.5;
  const tailColour = b.tail === 'plume' ? b.dark : b.body;
  const headY = asleep ? 33 : 26;
  const transform = `translate(${tx} ${ty}) scale(${flip ? -scale : scale} ${scale})`;
  return (
    <g transform={transform}>
      <g className={asleep ? 'fw-sc-tail fw-sc-tail-slow' : 'fw-sc-tail'} style={pivot(14, 38)}>
        <path d="M14 39 C4 38 -2 32 -2 22" fill="none" stroke={tailColour} strokeWidth={tailW} strokeLinecap="round" />
        {b.tail === 'up' && <circle cx="-2" cy="20.5" r="4.4" fill={b.cream} />}
      </g>
      <g className={asleep ? 'fw-sc-breathe' : ''} style={centre}>
        <ellipse cx="48" cy="36" rx="35" ry="13.5" fill={b.body} {...outline} />
        <ellipse cx="46" cy="42" rx="26" ry="4.6" fill={b.cream} opacity="0.8" />
        <ellipse cx="48" cy="36" rx="35" ry="13.5" fill="url(#fw-shade)" />
        {[0.25, 0.45, 0.65].map((f, i) => <path key={i} d={`M${14 + 68 * f} ${26 + (i % 2) * 2} q3.5 -2.6 7 0`} fill="none" stroke={b.dark} strokeWidth="1.3" strokeLinecap="round" opacity="0.28" />)}
        {b.spots && [[36, 29, 4], [52, 33, 3.4], [66, 28, 4.2], [28, 38, 3]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={b.dark} />)}
      </g>
      <circle cx="25" cy="36" r="14.5" fill={b.body} {...outline} />
      <path d="M13 40 Q25 54 38 42" fill="none" stroke={b.dark} strokeWidth="2" strokeLinecap="round" opacity="0.35" />
      <ellipse cx="30" cy="48" rx="11" ry="4.2" fill={b.cream} />
      <rect x="60" y="41" width="38" height="8.5" rx="4.25" fill={b.dark} />
      <rect x="64" y="40" width="40" height="9" rx="4.5" fill={b.body} {...outline} />
      <ellipse cx="103" cy="45" rx="7" ry="5" fill={b.cream} />
      <g className={asleep ? 'fw-sc-nod' : 'fw-sc-look'} style={pivot(84, 40)}>
        <circle cx="88" cy={headY} r="14.5" fill={b.body} {...outline} />
        <circle cx="88" cy={headY} r="14.5" fill="url(#fw-shade)" />
        {b.cap && <path d={`M73.5 ${headY} A14.5 14.5 0 0 1 102.5 ${headY} Q88 ${headY - 7} 73.5 ${headY} Z`} fill={b.cap} />}
        {b.ear === 'pointy' && <path d={`M80 ${headY - 11} L84 ${headY - 31} L94 ${headY - 13} Z`} fill={b.body} />}
        {b.ear === 'pointy' && <path d={`M82.5 ${headY - 13} L84.5 ${headY - 25} L90 ${headY - 14} Z`} fill={b.dark} />}
        <rect x="96" y={headY + 1} width={(b.snout || 21) - 4} height="12.5" rx="6.2" fill={muzzle} {...(b.muzzle ? {} : outline)} />
        <Nose x={96 + (b.snout || 21) - 6} y={headY + 4.5} r={3.3} />
        {asleep
          ? <path d={`M91 ${headY - 4} q3.2 3 6.4 0`} fill="none" stroke={NAVY} strokeWidth="1.8" strokeLinecap="round" />
          : <g className="fw-sc-blink" style={centre}><Eye x={94} y={headY - 4} r={2.6} /></g>}
        {b.ear === 'floppy' && (
          <g className="fw-sc-ear" style={pivot(80, headY - 10)}>
            <ellipse cx="79" cy={headY + 2} rx="6.6" ry={b.hr ? 10 : 11.5} fill={b.dark} transform={`rotate(12 79 ${headY + 2})`} />
          </g>
        )}
        {b.ear === 'folded' && <path d={`M74 ${headY - 8} Q78 ${headY - 24} 89 ${headY - 12} Z`} fill={b.dark} />}
      </g>
    </g>
  );
}

const Floating = ({ x, y, delay = 0, klass, children }) => (
  <g transform={`translate(${x} ${y})`}><g className={klass} style={{ animationDelay: `${delay}s` }}>{children}</g></g>
);
const Zzz = ({ x, y }) => (
  <g>
    {[0, 1, 2].map(i => (
      <Floating key={i} x={x + i * 5} y={y} delay={i * 0.9} klass="fw-sc-z">
        <path d="M0 0 h7 l-7 8 h7" fill="none" stroke="#6C7FB5" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" transform={`scale(${0.7 + i * 0.25})`} />
      </Floating>
    ))}
  </g>
);
const Heart = ({ x, y, delay }) => (
  <Floating x={x} y={y} delay={delay} klass="fw-sc-heart">
    <path d="M0 3 C-4 -1 -4 -5 0 -3 C4 -5 4 -1 0 3Z" fill={CORAL} />
  </Floating>
);

const SOFAS = ['#3E5C9A', '#2AA198', '#B2563C', '#7C5CD6'];

export function SofaScene({ breed, sofa }) {
  const b = BREEDS[breed] || BREEDS.golden;
  const col = sofa || SOFAS[0];
  return (
    <svg viewBox="0 0 220 96" width="220" height="96" style={{ display: 'block', overflow: 'visible' }}>
      <ShadeDefs />
      <defs>
        <linearGradient id="wallA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFF1DC" /><stop offset="1" stopColor="#F9DDBC" /></linearGradient>
      </defs>
      <rect x="0" y="0" width="220" height="96" rx="14" fill="url(#wallA)" />
      <rect x="0" y="80" width="220" height="16" fill="#E7CBA3" />
      <rect x="150" y="12" width="46" height="34" rx="3" fill="#CFE7F5" stroke="#fff" strokeWidth="4" />
      <line x1="173" y1="12" x2="173" y2="46" stroke="#fff" strokeWidth="3" />
      <rect x="22" y="14" width="26" height="20" rx="2" fill="#fff" stroke="#E5B06B" strokeWidth="3" />
      <circle cx="35" cy="24" r="5" fill="#F2994A" />
      <rect x="22" y="76" width="176" height="6" rx="3" fill="rgba(21,25,42,0.12)" />
      <rect x="20" y="40" width="180" height="40" rx="16" fill={col} />
      <rect x="10" y="48" width="26" height="32" rx="12" fill={col} />
      <rect x="184" y="48" width="26" height="32" rx="12" fill={col} />
      <rect x="30" y="58" width="160" height="20" rx="9" fill="rgba(255,255,255,0.22)" />
      <rect x="22" y="72" width="8" height="8" rx="2" fill="#5B3B1E" /><rect x="190" y="72" width="8" height="8" rx="2" fill="#5B3B1E" />
      <g transform="rotate(-10 40 54)"><rect x="30" y="42" width="26" height="22" rx="7" fill="#FFF1DC" /><path d="M32 50 h22 M32 56 h22" stroke={CORAL} strokeWidth="2" /></g>
      <LyingDog b={b} tx={62} ty={27} scale={0.98} />
      <Heart x={166} y={34} delay={0} /><Heart x={158} y={38} delay={1.1} />
    </svg>
  );
}

export function FireScene({ breed }) {
  const b = BREEDS[breed] || BREEDS.beagle;
  return (
    <svg viewBox="0 0 220 96" width="220" height="96" style={{ display: 'block', overflow: 'visible' }}>
      <ShadeDefs />
      <defs>
        <linearGradient id="wallF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4A2C20" /><stop offset="1" stopColor="#2E1B15" /></linearGradient>
        <radialGradient id="glowF" cx="0.3" cy="0.75" r="0.8"><stop offset="0" stopColor="#FFB45A" stopOpacity="0.85" /><stop offset="1" stopColor="#FF7A2B" stopOpacity="0" /></radialGradient>
      </defs>
      <rect x="0" y="0" width="220" height="96" rx="14" fill="url(#wallF)" />
      <rect className="fw-sc-glow" x="0" y="0" width="220" height="96" rx="14" fill="url(#glowF)" />
      <rect x="0" y="82" width="220" height="14" fill="#3B2218" />
      <rect x="14" y="10" width="86" height="76" rx="3" fill="#8B4A36" />
      {[0, 1, 2, 3, 4, 5].map(i => <line key={i} x1="14" y1={18 + i * 12} x2="100" y2={18 + i * 12} stroke="#6C3626" strokeWidth="1.5" />)}
      <rect x="8" y="6" width="98" height="9" rx="3" fill="#C99A6B" />
      <rect x="28" y="30" width="58" height="56" rx="24" fill="#1B100C" />
      <g style={centre}>
        <path className="fw-sc-flame" d="M45 84 C38 70 46 62 49 50 C54 58 58 62 56 72 C60 66 60 60 59 56 C66 64 66 78 60 84Z" fill="#FF8A2B" />
        <path className="fw-sc-flame fw-sc-flame-2" d="M62 84 C58 72 64 64 68 54 C72 62 76 68 72 84Z" fill="#FFB347" />
        <path className="fw-sc-flame fw-sc-flame-3" d="M52 84 C50 76 54 70 56 64 C59 70 61 76 60 84Z" fill="#FFE08A" />
      </g>
      <rect x="32" y="82" width="50" height="5" rx="2.5" fill="#5B3B1E" />
      <ellipse cx="150" cy="86" rx="62" ry="8" fill="#B2413C" />
      <ellipse cx="150" cy="86" rx="48" ry="5.5" fill="none" stroke="#F2C14E" strokeWidth="1.5" strokeDasharray="3 4" />
      <LyingDog b={b} asleep flip tx={196} ty={42} scale={0.92} />
      <Zzz x={130} y={40} />
      <g transform="translate(70 4)"><rect x="0" y="0" width="14" height="4" rx="2" fill="#F2C14E" /><path d="M7 4 q-3 8 0 11" fill="none" stroke="#EB5E7F" strokeWidth="1.6" /></g>
    </svg>
  );
}

export function HeaterScene({ breed }) {
  const b = BREEDS[breed] || BREEDS.husky;
  return (
    <svg viewBox="0 0 220 96" width="220" height="96" style={{ display: 'block', overflow: 'visible' }}>
      <ShadeDefs />
      <defs>
        <linearGradient id="wallH" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#DCE8EE" /><stop offset="1" stopColor="#C9D9E2" /></linearGradient>
        <radialGradient id="glowH" cx="0.18" cy="0.8" r="0.7"><stop offset="0" stopColor="#FFB45A" stopOpacity="0.65" /><stop offset="1" stopColor="#FF9A4A" stopOpacity="0" /></radialGradient>
      </defs>
      <rect x="0" y="0" width="220" height="96" rx="14" fill="url(#wallH)" />
      <rect x="128" y="10" width="68" height="46" rx="3" fill="#B9D3E6" stroke="#fff" strokeWidth="4" />
      <line x1="162" y1="10" x2="162" y2="56" stroke="#fff" strokeWidth="3" /><line x1="128" y1="33" x2="196" y2="33" stroke="#fff" strokeWidth="3" />
      {[[140, 18], [152, 26], [172, 20], [184, 30], [146, 44], [178, 46]].map(([x, y], i) => (
        <circle key={i} className="fw-sc-snow" cx={x} cy={y} r="1.6" fill="#fff" style={{ animationDelay: `${i * 0.5}s` }} />
      ))}
      <rect x="0" y="80" width="220" height="16" fill="#9A8466" />
      <rect className="fw-sc-glow" x="0" y="0" width="220" height="96" rx="14" fill="url(#glowH)" />
      <rect x="16" y="46" width="44" height="34" rx="6" fill="#F4F6F8" stroke="#C3CDD6" strokeWidth="1.5" />
      <rect x="22" y="53" width="32" height="20" rx="3" fill="#2B2F38" />
      {[0, 1, 2, 3].map(i => <rect key={i} className="fw-sc-coil" x="25" y={55 + i * 4.6} width="26" height="2.6" rx="1.3" fill="#FF7A2B" style={{ animationDelay: `${i * 0.25}s` }} />)}
      <rect x="22" y="80" width="6" height="4" rx="1" fill="#6B7480" /><rect x="48" y="80" width="6" height="4" rx="1" fill="#6B7480" />
      {[0, 1, 2].map(i => (
        <path key={i} className="fw-sc-wave" d={`M${30 + i * 10} 44 q-3 -5 0 -10 q3 -5 0 -10`} fill="none" stroke="#FF9A4A" strokeWidth="1.6" strokeLinecap="round" style={{ animationDelay: `${i * 0.5}s` }} />
      ))}
      <ellipse cx="128" cy="84" rx="58" ry="7" fill="#7C5CD6" opacity="0.9" />
      <ellipse cx="128" cy="83" rx="48" ry="5" fill="#9B80E6" />
      <LyingDog b={b} asleep flip tx={176} ty={38} scale={0.92} />
      <path d="M96 56 q22 -14 48 0 l4 22 q-30 8 -56 0 Z" fill="#EB5E7F" opacity="0.92" />
      <path d="M100 62 h42 M102 69 h40" stroke="#FFD1DC" strokeWidth="2" opacity="0.8" />
      <Zzz x={102} y={36} />
    </svg>
  );
}

export const HOME_SCENES = { sofa: SofaScene, fire: FireScene, heater: HeaterScene };
export const HOME_SCENE_IDS = Object.keys(HOME_SCENES);
export const SOFA_COLOURS = SOFAS;
