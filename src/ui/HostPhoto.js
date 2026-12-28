import React from 'react';
import { color, radius } from '../theme';
import Icon from './Icon';

// A host's photo, or a quiet paw tile when there is none (never a stray letter).
export default function HostPhoto({ host, size = 64, rounded = radius.md, style }) {
  const box = { width: size, height: size, borderRadius: rounded, overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: color.navySoft, color: color.navy, ...style };
  return (
    <span style={box}>
      {host?.profilePhoto
        ? <img src={host.profilePhoto} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <Icon name="paw" size={Math.round(size * 0.42)} color={color.navy} style={{ opacity: 0.45 }} />}
    </span>
  );
}
