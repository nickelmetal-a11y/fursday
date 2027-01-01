import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

// Opens the screen a tapped push alert belongs to. A closed app starts with
// ?n=<notification id>; an open one is told by the service worker. The link
// may not be known yet on a cold start (whether the person is a host loads a
// moment later), so it is retried on each render for a few seconds.
export default function PushOpen({ userId, onOpen }) {
  const [pending, setPending] = useState(null);
  const latest = useRef(onOpen);
  latest.current = onOpen;

  useEffect(() => {
    if (!userId) return undefined;
    const fetchAndQueue = async (id) => {
      try {
        const { data } = await supabase.from('notifications').select('*').eq('id', id).maybeSingle();
        if (!data || data.user_id !== userId) return;
        setPending(data);
        if (!data.read) supabase.from('notifications').update({ read: true }).eq('id', id).then(() => {}, () => {});
      } catch { /* the bell still has it */ }
    };
    try {
      const params = new URLSearchParams(window.location.search);
      const id = params.get('n');
      if (id) {
        params.delete('n');
        const rest = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
        fetchAndQueue(id);
      }
    } catch { /* ignore */ }
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : null;
    if (!sw || !sw.addEventListener) return undefined;
    const onMessage = (e) => { if (e.data && e.data.type === 'fursday-notification' && e.data.notification_id) fetchAndQueue(e.data.notification_id); };
    sw.addEventListener('message', onMessage);
    return () => sw.removeEventListener('message', onMessage);
  }, [userId]);

  useEffect(() => {
    if (!pending) return undefined;
    const go = latest.current && latest.current(pending);
    if (typeof go === 'function') { setPending(null); go(); return undefined; }
    const giveUp = setTimeout(() => setPending(null), 8000);
    return () => clearTimeout(giveUp);
  });

  return null;
}
