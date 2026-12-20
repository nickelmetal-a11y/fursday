import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { useLanguage } from '../i18n';
import { trackEvent, pickAnswered, markPickAnswered } from '../growth';
import { color, font, radius, ui } from '../theme';

const REASONS = ['verified', 'reviews', 'price', 'nearby', 'recommended'];

// One tap after a parent's first booking: why this host. Asked once per device, answer goes to the Admin growth page.
export default function PickReason({ sitterId, sitterName, bookingRef }) {
  const { t: tr } = useLanguage();
  const [uid, setUid] = useState(null);
  const [state, setState] = useState('loading');

  useEffect(() => {
    let off = false;
    (async () => {
      let id = null;
      try { id = (await supabase.auth.getUser())?.data?.user?.id || null; } catch { /* signed out */ }
      if (off) return;
      setUid(id);
      setState(id && !pickAnswered(id) ? 'ask' : 'hidden');
    })();
    return () => { off = true; };
  }, []);

  if (state === 'hidden' || state === 'loading') return null;
  const choose = (reason) => {
    markPickAnswered(uid);
    trackEvent('pick_reason', { userId: uid, sitterId: sitterId || null, meta: { reason, booking_ref: bookingRef || null } });
    setState('done');
  };

  return (
    <div style={{ ...ui.card, width:'100%', boxSizing:'border-box', marginBottom:12, textAlign:'left' }}>
      {state === 'done' ? (
        <div role="status" style={{ fontSize:font.sm, color:color.muted }}>{tr('pick_thanks')}</div>
      ) : (
        <>
          <div style={{ fontSize:15, fontWeight:600, color:color.ink }}>{tr('pick_title', { host: sitterName || tr('bookingFlow_defaultSitterName') })}</div>
          <div style={{ fontSize:font.sm, color:color.muted, margin:'2px 0 10px' }}>{tr('pick_sub')}</div>
          <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
            {REASONS.map(r => (
              <button type="button" key={r} onClick={() => choose(r)}
                style={{ minHeight:40, padding:'0 14px', borderRadius:radius.pill, font:'inherit', fontSize:font.sm, cursor:'pointer', border:`1.5px solid ${color.line}`, background:color.surface, color:color.ink }}>
                {tr('pick_' + r)}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
