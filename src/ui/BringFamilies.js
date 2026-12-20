import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { useLanguage } from '../i18n';
import { getHostFamilies } from '../paymentsClient';
import { ensureShareSlug, shareUrlFor } from '../ShareProfileCard';
import { cleanTag } from '../growth';
import { color, font, radius, ui } from '../theme';
import Icon from './Icon';

// A host's own link, tagged host-<slug>, so families they already know can book them directly and Admin can count it.
export default function BringFamilies({ profile }) {
  const { t: tr } = useLanguage();
  const [slug, setSlug] = useState(profile?.share_slug || null);
  const [stats, setStats] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let off = false;
    (async () => {
      if (!profile?.id) return;
      const s = profile.share_slug || await ensureShareSlug(profile);
      if (off) return;
      setSlug(s);
      try { const r = await getHostFamilies(); if (!off && r?.ok) setStats(r); } catch { /* the card still works without numbers */ }
    })();
    return () => { off = true; };
  }, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!slug) return null;
  const link = shareUrlFor(slug) + '?src=' + cleanTag('host-' + slug);
  const message = tr('bring_message', { link });
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the link is shown below to copy by hand */ }
  };
  const share = async () => {
    if (Capacitor.isNativePlatform()) { try { await Share.share({ text: message }); } catch { /* cancelled */ } return; }
    window.open('https://wa.me/?text=' + encodeURIComponent(message), '_blank', 'noopener');
  };

  return (
    <div style={{ ...ui.card, marginBottom:14 }}>
      <div style={{ display:'flex', gap:10, alignItems:'flex-start' }}>
        <span style={{ ...ui.iconTile, width:40, height:40 }}><Icon name="heart" size={20} /></span>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ fontSize:15, fontWeight:600, color:color.ink }}>{tr('bring_title')}</div>
          <div style={{ fontSize:font.sm, color:color.muted, lineHeight:1.5, marginTop:2 }}>{tr('bring_sub')}</div>
        </div>
      </div>
      <div style={{ fontSize:font.xs, color:color.faint, margin:'10px 0', overflowWrap:'anywhere' }}>{link}</div>
      <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
        <button type="button" onClick={share} style={{ ...ui.primaryButton, flex:1, minWidth:150, minHeight:44 }}>{tr('bring_whatsapp')}</button>
        <button type="button" onClick={copy} style={{ ...ui.secondaryButton, flex:1, minWidth:110, minHeight:44, borderRadius:radius.md }}>{copied ? tr('bring_copied') : tr('bring_copy')}</button>
      </div>
      {stats && stats.joined > 0 && (
        <div style={{ fontSize:font.sm, color:color.muted, marginTop:10 }}>{tr('bring_stats', { joined: stats.joined, booked: stats.booked, completed: stats.completed })}</div>
      )}
    </div>
  );
}
