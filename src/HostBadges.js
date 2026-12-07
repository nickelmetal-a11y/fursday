import React from 'react';
import { useLanguage } from './i18n';
import { color, ui } from './theme';
import Icon from './ui/Icon';
import { cardBadges } from './hostMilestones';

const ICON = { star_host: 'award', trusted_host: 'shield', regular_host: 'trendUp', rising_host: 'sparkle', loved_by_pets: 'heartFilled', profile_complete: 'check', first_job: 'paw' };

export function BadgeChip({ badge }) {
  const { t: tr } = useLanguage();
  const strong = badge === 'trusted_host' || badge === 'star_host';
  return (
    <span style={{ ...ui.badge(strong ? 'warning' : 'success'), display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', ...(strong ? { background: color.saffronSoft } : null) }}>
      <Icon name={ICON[badge] || 'check'} size={12} />{tr('badge_' + badge)}
    </span>
  );
}

export default function HostBadges({ badges, style }) {
  const list = cardBadges(badges);
  if (!list.length) return null;
  return <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', ...style }}>{list.map(b => <BadgeChip key={b} badge={b} />)}</div>;
}
