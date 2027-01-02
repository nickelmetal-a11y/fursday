import { supabase } from './supabase';

// Alerts outside the app for people using Fursday in a browser or as a
// home-screen app. The native shells use Firebase instead (pushNotifications.js).
// The server's public key is fetched, not built in, so it can change without a release.

const isIos = () => typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isInstalled = () => typeof window !== 'undefined'
  && (window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));

export const webPushSupported = () => typeof window !== 'undefined'
  && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// iPhone and iPad only allow web alerts once the site is on the Home Screen.
export const needsHomeScreen = () => isIos() && !isInstalled();

const keyBytes = (b64url) => {
  const raw = atob((b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Is alerting really on for this browser: allowed, and saved as a subscription?
// (The switch in Settings shows this, not just the stored preference.)
export const webPushActive = async () => {
  if (!webPushSupported() || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return !!(reg && await reg.pushManager.getSubscription());
  } catch { return false; }
};

export const enableWebPush = async () => {
  if (!webPushSupported()) return { granted: false, reason: 'unsupported' };
  if (needsHomeScreen()) return { granted: false, reason: 'home_screen' };
  try {
    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission();
    if (permission !== 'granted') return { granted: false, reason: 'denied' };

    const { key } = await fetch('/api/notify?vapid=1').then((r) => r.json()).catch(() => ({}));
    if (!key) return { granted: false, reason: 'failed', detail: 'key' };

    await navigator.serviceWorker.register('/sw.js');
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription())
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    const { error } = await supabase.rpc('save_push_subscription', {
      p_endpoint: sub.endpoint,
      p_p256dh: b64url(sub.getKey('p256dh')),
      p_auth: b64url(sub.getKey('auth')),
      p_user_agent: navigator.userAgent,
    });
    if (error) { console.error('Could not save push subscription:', error.message); return { granted: false, reason: 'failed', detail: error.message }; }
    return { granted: true };
  } catch (e) {
    console.error('Web push failed:', e?.message || e);
    return { granted: false, reason: 'failed', detail: String(e?.message || e).slice(0, 120) };
  }
};

export const disableWebPush = async () => {
  if (!webPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if (!sub) return;
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  } catch (e) { console.error('Could not turn off web push:', e?.message || e); }
};
