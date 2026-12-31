import React, { useEffect, useRef, useState } from 'react';
import WagDog, { BREED_IDS } from './WagDog';
import { SofaScene, FireScene, HeaterScene, SOFA_COLOURS } from './HomeScenes';

// What a dog might be up to: a different one on every page load, never the same twice in a row.
// Drags its person along the street, naps on the sofa, curls up by the fire or beside the heater,
// or a short real clip. Everything inside is picked at random too (breed, person, sofa colour, clip).
export const PET_KINDS = ['walk', 'sofa', 'fire', 'heater', 'clip'];
export const PET_CLIPS = ['sofa-cuddle', 'sofa-nap', 'sunny-nap', 'park-walk'];

const LAST_KEY = 'fursday_pet_last';
const readLast = () => { try { return localStorage.getItem(LAST_KEY) || undefined; } catch (e) { return undefined; } };
const writeLast = (kind) => { try { localStorage.setItem(LAST_KEY, kind); } catch (e) { /* private mode */ } };

const pickOf = (list, rnd) => list[Math.floor(rnd() * list.length)];

export function pickKind(rnd = Math.random, avoid) {
  return pickOf(PET_KINDS.filter(k => k !== avoid), rnd);
}

const SCENES = { sofa: SofaScene, fire: FireScene, heater: HeaterScene };

// With reduced motion or Data Saver on, a clip stays a still picture.
const stillOnly = () => {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    return !!(navigator.connection && navigator.connection.saveData);
  } catch (e) { return false; }
};

function PetClip({ name }) {
  const ref = useRef(null);
  const still = stillOnly();
  useEffect(() => {
    const v = ref.current;
    if (!v || still || typeof v.play !== 'function') return;
    const p = v.play();
    if (p && p.catch) p.catch(() => { /* the browser refused autoplay: the poster stays */ });
  }, [name, still]);
  return (
    <video ref={ref} className="fw-clip" poster={`/web/dogs/${name}.jpg`} muted loop playsInline preload={still ? 'none' : 'metadata'} autoPlay={!still}>
      {!still && <source src={`/web/dogs/${name}.mp4`} type="video/mp4" />}
    </video>
  );
}

export function PetScene({ kind, breed, sofa, clip, style }) {
  if (kind === 'walk') return <WagDog style={style} />;
  const Scene = SCENES[kind];
  return (
    <div aria-hidden="true" data-testid="pet-scene" data-kind={kind} className="fw-homescene" style={style}>
      {kind === 'clip' ? <PetClip name={clip} /> : <Scene breed={breed} sofa={sofa} />}
    </div>
  );
}

// How long each scene stays before the next one slides in (a walk lasts one full crossing).
export const DWELL_MS = { walk: 21000, sofa: 12000, fire: 12000, heater: 12000, clip: 10000 };
export const FADE_MS = 700;

let counter = 0;
export function makePick(avoid, rnd = Math.random) {
  counter += 1;
  return { id: counter, kind: pickKind(rnd, avoid), breed: pickOf(BREED_IDS, rnd), sofa: pickOf(SOFA_COLOURS, rnd), clip: pickOf(PET_CLIPS, rnd) };
}

// A fixed-height stage (nothing below it ever moves). The scene changes on every page load and keeps
// changing while the page stays open: the old one lifts away and fades, the new one rises in.
// Off under tests (like PawTrails): a random scene would make every screen test unpredictable.
export default function PetStrip({ style, active = process.env.NODE_ENV !== 'test' }) {
  const [state, setState] = useState(() => {
    if (!active) return { cur: null, prev: null };
    const first = makePick(readLast());
    writeLast(first.kind);
    return { cur: first, prev: null };
  });
  const timers = useRef(new Set());

  useEffect(() => {
    const set = timers.current;
    return () => { set.forEach(clearTimeout); set.clear(); };
  }, []);

  const cur = state.cur;
  useEffect(() => {
    if (!active || !cur) return undefined;
    const later = (fn, ms) => { const t = setTimeout(() => { timers.current.delete(t); fn(); }, ms); timers.current.add(t); };
    later(() => {
      const next = makePick(cur.kind);
      writeLast(next.kind);
      setState({ cur: next, prev: cur });
      later(() => setState(s => (s.prev && s.prev.id === cur.id ? { ...s, prev: null } : s)), FADE_MS);
    }, DWELL_MS[cur.kind]);
    return undefined;
  }, [cur, active]);

  if (!state.cur) return null;
  return (
    <div className="fw-petstage" data-testid="pet-stage" style={style}>
      {state.prev && <div key={state.prev.id} className="fw-petlayer fw-pet-out"><PetScene {...state.prev} /></div>}
      <div key={state.cur.id} className="fw-petlayer fw-pet-in"><PetScene {...state.cur} /></div>
    </div>
  );
}
