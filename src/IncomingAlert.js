import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { color, font, radius } from './theme';
import Icon from './ui/Icon';
import { useLanguage } from './i18n';

let audio = null;
const beep = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio = audio || new Ctx();
    if (audio.state === 'suspended') audio.resume();
    const now = audio.currentTime;
    [880, 1175].forEach((hz, i) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.25, now + i * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.15);
      osc.connect(gain).connect(audio.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.16);
    });
  } catch { /* sound is a nicety */ }
};

// A new notification for this person while the app is open: a short sound, a
// buzz and a banner at the top. Closed-app alerts are email and push.
export default function IncomingAlert({ userId, onOpen, muteFor }) {
  const { t: tr } = useLanguage();
  const [item, setItem] = useState(null);
  const timer = useRef(null);
  const latest = useRef({ onOpen, muteFor });
  latest.current = { onOpen, muteFor };

  useEffect(() => {
    // Browsers only allow sound after the person has touched the page once.
    const unlock = () => { try { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) { audio = audio || new Ctx(); if (audio.state === 'suspended') audio.resume(); } } catch { /* ignore */ } };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    if (!userId) return undefined;
    let channel = null;
    // Live alerts are a nicety: if realtime can't start, the app carries on without them.
    try {
      channel = supabase
        .channel('incoming-' + userId)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + userId }, payload => {
          const n = payload.new;
          if (!n || (latest.current.muteFor && latest.current.muteFor(n))) return;
          beep();
          try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch { /* not supported */ }
          setItem(n);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setItem(null), 6000);
        })
        .subscribe();
    } catch (e) { console.error('Live alerts unavailable:', e?.message || e); }
    return () => { clearTimeout(timer.current); try { if (channel) supabase.removeChannel(channel); } catch { /* ignore */ } };
  }, [userId]);

  if (!item) return null;
  const open = () => { const go = latest.current.onOpen && latest.current.onOpen(item); setItem(null); if (typeof go === 'function') go(); };
  return (
    <div role="status" aria-live="polite"
      style={{ position: 'fixed', top: 'calc(10px + env(safe-area-inset-top))', left: 12, right: 12, margin: '0 auto', maxWidth: 456, zIndex: 500, display: 'flex', alignItems: 'center', gap: 10, background: color.navy, color: color.surface, borderRadius: radius.lg, padding: '12px 14px', boxShadow: '0 8px 24px rgba(0,0,0,0.25)', fontFamily: font.family }}>
      <button type="button" onClick={open} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, background: 'none', border: 'none', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer', padding: 0 }}>
        <Icon name="bell" size={20} />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</span>
          {item.body && <span style={{ display: 'block', fontSize: 13, opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.body}</span>}
        </span>
      </button>
      <button type="button" onClick={() => setItem(null)} aria-label={tr('common_close')} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
