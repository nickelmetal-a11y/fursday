import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useLanguage } from '../i18n';
import { color, font, radius } from '../theme';
import Icon from './Icon';

const LATER_KEY = 'fursday_install_later';
const LATER_MS = 30 * 24 * 60 * 60 * 1000;

// The browser fires beforeinstallprompt once, early. Listen from the moment this file loads, not when a component mounts.
let deferred = null;
let installed = false;
const listeners = new Set();
const tell = () => listeners.forEach((f) => f());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; tell(); });
  window.addEventListener('appinstalled', () => { installed = true; deferred = null; tell(); });
}

export function resetInstallPrompt() { deferred = null; installed = false; }

function isStandalone() {
  try {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  } catch (e) { return false; }
}

function isIos() {
  const ua = window.navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && window.navigator.maxTouchPoints > 1);
}

function onComputer() {
  return !!(window.matchMedia && window.matchMedia('(min-width: 960px)').matches);
}

function snoozed() {
  try {
    const at = Number(localStorage.getItem(LATER_KEY));
    return !!at && Date.now() - at < LATER_MS;
  } catch (e) { return false; }
}

function snooze() {
  try { localStorage.setItem(LATER_KEY, String(Date.now())); } catch (e) { /* private window: the card returns next visit */ }
}

// What the browser can do right now. Chrome and Edge (phone and computer) offer a real install prompt;
// iPhone and iPad have none, so they get written steps; other browsers get nothing.
function useInstallOffer() {
  const [, bump] = useState(0);
  const [later, setLater] = useState(snoozed);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
  const blocked = Capacitor.isNativePlatform() || installed || isStandalone();
  const ios = !blocked && !deferred && isIos();
  const can = !blocked && (!!deferred || ios);
  const stay = () => { snooze(); setLater(true); };
  const install = async () => {
    if (!deferred) return;
    const ev = deferred;
    deferred = null;
    try {
      await ev.prompt();
      const choice = await ev.userChoice;
      if (choice && choice.outcome === 'accepted') installed = true; else snooze();
    } catch (e) { snooze(); }
    tell();
    setLater(snoozed());
  };
  return { can, ios, later, install, stay };
}

const button = { minHeight: 44, borderRadius: radius.md, fontSize: font.md, fontWeight: 600, fontFamily: font.family, cursor: 'pointer', padding: '0 16px' };

// Card on phone and tablet Home screens: install the app, or stay on the website.
export default function InstallPrompt({ style }) {
  const { t: tr } = useLanguage();
  const [steps, setSteps] = useState(false);
  const offer = useInstallOffer();
  if (!offer.can || offer.later || onComputer()) return null;
  return (
    <section aria-label={tr('install_title')} style={{ background: color.surface, border: `1px solid ${color.line}`, borderRadius: radius.lg, padding: 14, display: 'flex', flexDirection: 'column', gap: 12, ...style }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div style={{ width: 44, height: 44, borderRadius: radius.md, background: color.navySoft, color: color.navy, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name="smartphone" size={22} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: font.lg, fontWeight: 700, color: color.ink }}>{tr('install_title')}</div>
          <div style={{ fontSize: font.md, color: color.muted, marginTop: 2 }}>{tr('install_body')}</div>
        </div>
      </div>
      {steps && <div role="status" style={{ fontSize: font.md, color: color.text, background: color.tile, borderRadius: radius.md, padding: '10px 12px' }}>{tr('install_iosSteps')}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={offer.ios ? () => setSteps(true) : offer.install}
          style={{ ...button, background: color.navy, color: '#FFFFFF', border: 'none', flex: '1 1 140px' }}>
          {offer.ios ? tr('install_iosCta') : tr('install_cta')}
        </button>
        <button type="button" onClick={offer.stay}
          style={{ ...button, background: color.surface, color: color.navy, border: `1px solid ${color.line}`, flex: '1 1 140px' }}>
          {tr('install_stay')}
        </button>
      </div>
    </section>
  );
}

// Quiet link in the computer top bar. It is always there while the browser can install the app, so nobody is pushed.
export function InstallLink() {
  const { t: tr } = useLanguage();
  const offer = useInstallOffer();
  if (!offer.can || offer.ios) return null;
  return (
    <button type="button" className="fw-link" onClick={offer.install}>
      <Icon name="smartphone" size={16} /> {tr('install_cta')}
    </button>
  );
}
