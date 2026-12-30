import React from 'react';
import { color, font, radius, ui } from '../theme';
import { formatKm } from '../geo';
import Icon from '../ui/Icon';
import VerifiedTick from '../ui/VerifiedTick';
import MatchReasons from '../ui/MatchReasons';
import SitterRating from '../SitterRating';
import HostBadges from '../HostBadges';

// One host as a photo card for the computer layout of Find care.
export default function HostGridCard({ s, tr, fav, onFav, onOpen, onBook, days, matchPet, home, serviceNames }) {
  const dim = s.paused || s.busyOnDates;
  const open = () => (onOpen ? onOpen(s) : onBook && onBook(s));
  return (
    <article style={{ ...ui.card, padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', opacity: dim ? 0.7 : 1 }}>
      <div style={{ position: 'relative', aspectRatio: '4 / 3', background: color.navySoft }}>
        <button type="button" onClick={open} aria-hidden="true" tabIndex={-1}
          style={{ position: 'absolute', inset: 0, display: 'block', padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}>
          {s.profilePhoto
            ? <img src={s.profilePhoto} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            : <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="paw" size={64} color={color.navy} style={{ opacity: 0.35 }} /></span>}
        </button>
        <button type="button" onClick={() => onFav(s)} aria-pressed={fav}
          aria-label={tr(fav ? 'explore_removeFavorite' : 'explore_addFavorite')}
          style={{ position: 'absolute', top: 10, right: 10, width: 40, height: 40, borderRadius: radius.pill, border: 'none', background: 'rgba(255,255,255,0.92)', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: fav ? color.danger : color.muted }}>
          <Icon name={fav ? 'heartFilled' : 'heart'} size={20} />
        </button>
        {(s.paused || days.length > 0) && (
          <span style={{ ...ui.badge(s.paused ? 'warning' : s.busyOnDates ? 'danger' : 'success'), position: 'absolute', left: 10, bottom: 10 }}>
            {tr(s.paused ? 'explore_notTaking' : s.busyOnDates ? 'explore_busyDates' : 'explore_freeDates')}
          </span>
        )}
      </div>

      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <button type="button" onClick={open}
            style={{ minWidth: 0, background: 'none', border: 'none', padding: 0, margin: 0, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', fontSize: font.lg, fontWeight: 700, color: color.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {s.name}{s.fursdayVerified && <> <VerifiedTick size={15} /></>}
          </button>
          <span style={{ fontSize: font.md, fontWeight: 700, color: color.ink, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {tr('explore_fromPrice', { price: Math.round(s.minPrice) })}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: font.sm, color: color.muted, flexWrap: 'wrap' }}>
          <SitterRating rating={s.rating} count={s.reviewCount} />
          {s.distance != null && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontVariantNumeric: 'tabular-nums' }}>
              <Icon name="pin" size={13} color={color.muted} />{tr('explore_kmAway', { km: formatKm(s.distance) })}
            </span>
          )}
        </div>

        {s.headline && <div style={{ fontSize: font.md, color: color.text, lineHeight: 1.4 }}>{s.headline}</div>}
        <HostBadges badges={s.badges} />
        {home && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: font.sm, color: color.text, minWidth: 0 }}>
            <Icon name="home" size={13} color={color.navy} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tr('bhome_summary', { facts: home })}</span>
          </div>
        )}
        <MatchReasons reasons={s.reasons} pet={matchPet} compact />

        {s.services.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {s.services.map((sv, i) => (
              <span key={i} style={{ fontSize: font.xs, padding: '4px 10px', borderRadius: radius.pill, background: color.tile, color: color.text, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                {tr('explore_serviceBadge', { name: serviceNames[sv.service_type] ? tr(serviceNames[sv.service_type]) : sv.service_type, price: Math.round(sv.price_paise / 100) })}
              </span>
            ))}
          </div>
        )}

        <button type="button" onClick={() => onBook && onBook(s)} disabled={s.paused}
          style={{ ...ui.primaryButton, width: '100%', marginTop: 'auto', cursor: s.paused ? 'not-allowed' : 'pointer' }}>
          {tr(s.paused ? 'sitterProfile_pausedButton' : 'explore_requestBooking')}
        </button>
      </div>
    </article>
  );
}
