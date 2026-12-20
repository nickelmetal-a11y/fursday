import { supabase } from './supabase';

// Where people come from. A link carries ?src=<tag> (for example app.fursday.in/?src=wa-dlf-phase3);
// the first tag a browser sees is kept, the person's signup stores it once, and the Admin growth page
// counts it. Nothing here may ever break the app, so every call swallows its own errors.

const SRC_KEY = 'fursday_src';
const SID_KEY = 'fursday_sid';
const LANDED_KEY = 'fursday_landed';

export const cleanTag = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 60);

const read = (store, key) => { try { return store.getItem(key); } catch (e) { return null; } };
const write = (store, key, value) => { try { store.setItem(key, value); } catch (e) { /* private mode */ } };

export const storedSource = () => read(localStorage, SRC_KEY) || null;

export function sessionId() {
  let id = read(localStorage, SID_KEY);
  if (!id) {
    id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 's' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    write(localStorage, SID_KEY, id);
  }
  return id;
}

export async function trackEvent(name, { userId = null, sitterId = null, meta = null } = {}) {
  try {
    await supabase.from('app_events').insert({ name, session_id: sessionId(), user_id: userId, sitter_id: sitterId, src: storedSource(), meta });
  } catch (e) { /* measurement must never get in the way */ }
}

// Called once when the app opens: keeps the first tag and logs one landing per browser session.
export function captureLanding(search = typeof window !== 'undefined' ? window.location.search : '') {
  try {
    const tag = cleanTag(new URLSearchParams(search).get('src'));
    if (tag && !storedSource()) write(localStorage, SRC_KEY, tag);
    if (read(sessionStorage, LANDED_KEY)) return;
    write(sessionStorage, LANDED_KEY, '1');
    trackEvent('landing');
  } catch (e) { /* ignore */ }
}

// After signup: store the link tag and the optional "how did you hear" answer, once.
export async function saveSignupSource(heard) {
  const src = storedSource();
  if (!src && !heard) return;
  try { await supabase.rpc('record_signup_source', { p_src: src, p_heard: heard || null }); } catch (e) { /* ignore */ }
}

export const HEARD_OPTIONS = ['whatsapp', 'instagram', 'friend', 'host', 'flyer', 'google', 'other'];

export const pickAnswered = (userId) => read(localStorage, 'fursday_pick_' + userId) === '1';
export const markPickAnswered = (userId) => write(localStorage, 'fursday_pick_' + userId, '1');
