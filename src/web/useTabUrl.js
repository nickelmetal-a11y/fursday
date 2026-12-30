import { useEffect, useRef, useState } from 'react';

// Real web addresses for the main tabs, so the browser back button, refresh and shared links work.
// Parents: / /find /bookings /pets /account. Hosts: /host/jobs /host/earnings /host/messages /host/profile /host/account.
export const TAB_PATHS = {
  home: '/', explore: '/find', bookings: '/bookings', pets: '/pets', account: '/account',
  'host-jobs': '/host/jobs', 'host-earnings': '/host/earnings', 'host-messages': '/host/messages', 'host-profile': '/host/profile', 'host-account': '/host/account',
};
const PATH_TABS = Object.fromEntries(Object.entries(TAB_PATHS).map(([tab, path]) => [path, tab]));

export const tabFromPath = (pathname) => PATH_TABS[(pathname || '/').replace(/\/+$/, '') || '/'] || null;

const GUEST_TABS = ['home', 'explore'];

// tab: the tab on screen now (null while a flow, guide or other screen without a tab is open).
// ready: the app has finished loading. go(tab): open that tab (closing anything on top of it).
export default function useTabUrl({ tab, ready, isGuest, isHost, go }) {
  const goRef = useRef(go);
  goRef.current = go;
  const opened = useRef(false);
  const pending = useRef(null);
  // Host mode is switched on a moment after sign-in, so a host address waits briefly for it.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (!ready) return undefined;
    const t = setTimeout(() => setGaveUp(true), 3000);
    return () => clearTimeout(t);
  }, [ready]);

  const allowed = (t) => !!t && (t.startsWith('host-') ? isHost && !isGuest : !isHost && (!isGuest || GUEST_TABS.includes(t)));

  // Open the tab named in the address once, when the app is ready (a refresh or a shared link).
  useEffect(() => {
    if (!ready || opened.current) return;
    const wanted = tabFromPath(window.location.pathname);
    if (wanted && wanted.startsWith('host-') && !isHost && !isGuest && !gaveUp) return;
    opened.current = true;
    if (!wanted) return;
    if (allowed(wanted) && wanted !== tab) {
      pending.current = wanted;
      setTimeout(() => { pending.current = null; }, 1500);
      goRef.current(wanted);
    }
    else if (!allowed(wanted)) window.history.replaceState(null, '', '/' + window.location.search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, isHost, gaveUp]);

  // Keep the address in step with the tab (a new history entry per tab, so Back works).
  useEffect(() => {
    if (!ready || !opened.current || !tab || window.location.pathname.startsWith('/s/')) return;
    if (pending.current) { if (tab === pending.current) pending.current = null; return; }
    const want = TAB_PATHS[tab];
    const now = (window.location.pathname.replace(/\/+$/, '') || '/');
    if (want && now !== want) window.history.pushState(null, '', want + window.location.search);
  }, [tab, ready]);

  // Back and Forward.
  useEffect(() => {
    if (!ready) return undefined;
    const onPop = () => {
      const t = tabFromPath(window.location.pathname);
      if (t && allowed(t)) goRef.current(t);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, isGuest, isHost]);
}
