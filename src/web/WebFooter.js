import React from 'react';
import Icon from '../ui/Icon';
import { useLanguage } from '../i18n';
import { socialLinks } from '../socialLinks';
import './strings';
import './web.css';

// Footer for the public website pages. Links go to the static pages in /public (same site).
export default function WebFooter() {
  const { t: tr } = useLanguage();
  const social = socialLinks();
  const col = (title, items) => (
    <div>
      <h4>{title}</h4>
      {items.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
    </div>
  );
  return (
    <footer className="fw-foot">
      <div className="fw-foot-inner">
        <div className="fw-foot-grid">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, color: 'var(--fw-navy, #14254A)' }}>
              <span className="fw-brand-mark"><Icon name="paw" size={20} /></span>
              <span className="fw-brand-word">Fursday</span>
            </div>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#6A7085', maxWidth: 320 }}>{tr('web_footTag')}</p>
            {social.length > 0 && (
              <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                {social.map(l => (
                  <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" aria-label={tr(l.labelKey)}
                    style={{ width: 40, height: 40, padding: 0, borderRadius: 20, border: '1px solid var(--fw-line, #ECE5DA)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fw-navy, #14254A)', textDecoration: 'none' }}>
                    <Icon name={l.id} size={20} />
                  </a>
                ))}
              </div>
            )}
          </div>
          {col(tr('web_footCare'), [['/gurgaon/dog-walking', tr('home_svcWalk')], ['/gurgaon/pet-boarding', tr('home_svcBoarding')], ['/gurgaon/pet-daycare', tr('home_svcDaycare')], ['/new-year-boarding', tr('web_newYear')]])}
          {col(tr('web_footCompany'), [['/about', tr('web_about')], ['/become-a-host', tr('web_becomeHost')], ['/guides', tr('web_guides')], ['/contact', tr('web_contact')], ['/photo-credits', tr('web_photoCredits')]])}
          {col(tr('web_footHelp'), [['/terms', tr('web_terms')], ['/privacy', tr('web_privacy')], ['/refund', tr('web_refund')], ['/delete-account', tr('web_deleteAccount')]])}
        </div>
        <div className="fw-foot-small">
          <div>© {new Date().getFullYear()} Fursday. {tr('web_rights')}</div>
        </div>
      </div>
    </footer>
  );
}
