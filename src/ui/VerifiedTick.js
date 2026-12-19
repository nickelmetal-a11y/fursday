import React from 'react';
import { useLanguage } from '../i18n';

// The blue "Fursday Verified" tick (a scalloped seal with a white check). Only an admin can give it.
export default function VerifiedTick({ size = 16, style }) {
  const { t: tr } = useLanguage();
  const label = tr('verified_label');
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox="0 0 24 24" style={{ flexShrink: 0, verticalAlign: 'middle', ...style }}>
      <title>{label}</title>
      <path fill="#1D9BF0" d="M22.5 12.5c0-1.58-.88-2.95-2.18-3.66.3-1.43-.1-2.96-1.2-4.06-1.1-1.1-2.63-1.5-4.06-1.2C14.35 2.28 12.98 1.4 11.4 1.4s-2.95.88-3.66 2.18c-1.43-.3-2.96.1-4.06 1.2-1.1 1.1-1.5 2.63-1.2 4.06C1.18 9.55.3 10.92.3 12.5s.88 2.95 2.18 3.66c-.3 1.43.1 2.96 1.2 4.06 1.1 1.1 2.63 1.5 4.06 1.2.71 1.3 2.08 2.18 3.66 2.18s2.95-.88 3.66-2.18c1.43.3 2.96-.1 4.06-1.2 1.1-1.1 1.5-2.63 1.2-4.06 1.3-.71 2.18-2.08 2.18-3.66z" transform="translate(.6 -.4)" />
      <path fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" d="M7.6 12.4l3 3 5.8-6.2" />
    </svg>
  );
}
