import React, { useState } from 'react';
import { color, font, radius, shadow, ui } from './theme';
import Icon from './ui/Icon';
import { useLanguage } from './i18n';

const SUPPORT = 'support@fursday.in';

// Shown on every screen to someone an admin has blocked (Admin → People).
// The database refuses their bookings, requests and messages either way.
export function BlockedBanner({ reason }) {
  const { t: tr } = useLanguage();
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <div role="alert" style={{ position: 'fixed', left: 0, right: 0, top: 0, zIndex: 120, padding: 'calc(8px + env(safe-area-inset-top)) 12px 8px' }}>
      <div style={{ maxWidth: 456, margin: '0 auto', background: color.dangerSoft, border: `1px solid ${color.danger}`, borderRadius: radius.lg, padding: 12, display: 'flex', gap: 10, alignItems: 'flex-start', boxShadow: shadow.raised }}>
        <Icon name="alert" size={20} color={color.danger} />
        <div style={{ flex: 1, minWidth: 0, fontSize: font.sm, color: color.ink, lineHeight: 1.45 }}>
          <div style={{ fontWeight: 700, color: color.danger }}>{tr('account_blockedTitle')}</div>
          {reason && <div style={{ marginTop: 2 }}>{reason}</div>}
          <div style={{ marginTop: 2, color: color.text }}>{tr('account_blockedBody')} <span style={{ userSelect: 'all', fontWeight: 600 }}>{SUPPORT}</span></div>
        </div>
        <button onClick={() => setHidden(true)} aria-label={tr('common_close')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 4, color: color.muted }}><Icon name="close" size={18} /></button>
      </div>
    </div>
  );
}

// Host mode for a suspended host: no jobs, just why and who to contact.
export function HostSuspendedScreen({ reason, onBack }) {
  const { t: tr } = useLanguage();
  return (
    <div style={ui.page}>
      <div style={{ padding: 'calc(24px + env(safe-area-inset-top)) 20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <span style={{ ...ui.iconTile, background: color.dangerSoft, color: color.danger, width: 48, height: 48 }}><Icon name="pause" size={24} /></span>
        <h1 style={{ margin: 0, fontSize: font.xl, fontWeight: 700 }}>{tr('host_suspendedTitle')}</h1>
        {reason && (
          <div style={ui.card}>
            <div style={{ fontSize: font.sm, fontWeight: 600, color: color.muted }}>{tr('host_suspendedReason')}</div>
            <div style={{ fontSize: font.md, marginTop: 4, lineHeight: 1.5 }}>{reason}</div>
          </div>
        )}
        <p style={{ margin: 0, fontSize: font.md, color: color.text, lineHeight: 1.55 }}>{tr('host_suspendedBody')} <span style={{ userSelect: 'all', fontWeight: 600 }}>{SUPPORT}</span></p>
        <button onClick={onBack} style={ui.primaryButton}>{tr('sitterMode_backToParent')}</button>
      </div>
    </div>
  );
}
