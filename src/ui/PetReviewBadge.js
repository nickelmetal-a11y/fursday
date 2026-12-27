import React from 'react';
import { useLanguage } from '../i18n';
import { color, ui } from '../theme';
import Icon from './Icon';

// Whether the Fursday team has looked over a pet's profile and vaccination record. Informational only: it never blocks a booking.
export default function PetReviewBadge({ pet }) {
  const { t: tr } = useLanguage();
  const reviewed = !!pet?.reviewed_at;
  return (
    <span style={reviewed ? ui.badge('success') : { ...ui.badge(), background: color.navySoft, color: color.navy }}>
      <Icon name={reviewed ? 'check' : 'clock'} size={11} />{tr(reviewed ? 'pet_reviewed' : 'pet_underReview')}
    </span>
  );
}
