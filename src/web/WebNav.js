import React from 'react';
import Icon from '../ui/Icon';
import LanguageToggle from '../LanguageToggle';
import { useLanguage } from '../i18n';
import { InstallLink } from '../ui/InstallPrompt';
import './strings';
import './web.css';

// Top bar for computer-sized screens. It replaces the phone bottom bar (ui/BottomNav) at 960px and up.
// Visitors get Find care / Become a host / Care guides and a Sign in button; signed-in people get their own tabs.
export default function WebNav({ tabs, active, onSelect, badges = {}, guest, onHome, onSignIn, onFindCare, onBecomeHost, onGuides, switchLabel, onSwitch }) {
  const { t: tr } = useLanguage();
  const links = guest
    ? [
        { id: 'find', label: tr('web_findCare'), onClick: onFindCare, on: active === 'explore' },
        { id: 'host', label: tr('web_becomeHost'), onClick: onBecomeHost },
        { id: 'guides', label: tr('web_guides'), onClick: onGuides },
      ]
    : (tabs || []).map(tab => ({ id: tab.id, label: tr(tab.labelKey), onClick: () => onSelect(tab.id), on: tab.id === active, badge: badges[tab.id] }));
  return (
    <header className="fw-bar">
      <div className="fw-bar-inner">
        <button type="button" className="fw-brand" onClick={onHome} aria-label={tr('web_goHome')}>
          <span className="fw-brand-mark"><Icon name="paw" size={20} /></span>
          <span className="fw-brand-word">Fursday</span>
        </button>
        <nav className="fw-links" aria-label={tr('web_main')}>
          {links.map(l => (
            <button key={l.id} type="button" className="fw-link" onClick={l.onClick} aria-current={l.on ? 'page' : undefined}>
              {l.label}
              {l.badge > 0 && <span className="fw-badge" aria-label={String(l.badge)}>{l.badge > 9 ? '9+' : l.badge}</span>}
            </button>
          ))}
        </nav>
        <div className="fw-right">
          {onSwitch && (
            <button type="button" className="fw-switch" onClick={onSwitch}>
              <Icon name="repeat" size={15} />{switchLabel}
            </button>
          )}
          <InstallLink />
          <LanguageToggle inline bar />
          {guest && <button type="button" className="fw-cta" onClick={onSignIn}>{tr('web_signIn')}</button>}
        </div>
      </div>
    </header>
  );
}
