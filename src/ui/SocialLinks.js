import React from 'react';
import { useLanguage } from '../i18n';
import { color, font } from '../theme';
import Icon from './Icon';
import { socialLinks } from '../socialLinks';

export default function SocialLinks({ style }) {
  const { t: tr } = useLanguage();
  const links = socialLinks();
  if (!links.length) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '16px 0 4px', ...style }}>
      <span style={{ fontSize: font.xs, color: color.muted }}>{tr('social_follow')}</span>
      {links.map((l) => (
        <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" aria-label={tr(l.labelKey)}
          style={{ width: 40, height: 40, borderRadius: 20, border: `1px solid ${color.line}`, background: color.surface, color: color.navy, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
          <Icon name={l.id} size={20} />
        </a>
      ))}
    </div>
  );
}
