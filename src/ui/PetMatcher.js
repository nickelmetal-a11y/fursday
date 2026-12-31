import React, { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../i18n';
import { color, font, radius, ui } from '../theme';
import { matchReasons } from '../matching';
import { tellTeamNoHost } from '../noHost';
import Icon from './Icon';
import HostPhoto from './HostPhoto';
import MatchReasons from './MatchReasons';
import VerifiedTick from './VerifiedTick';
import SitterRating from '../SitterRating';
import RotatingWords from './RotatingWords';

const STORE = 'fursday_guest_pet';
const TITLE_WORDS = ['matcher_word1', 'matcher_word2', 'matcher_word3', 'matcher_word4'];

const GROUPS = [
  { id: 'size', label: 'matcher_size', options: [['small', 'matcher_sizeSmall'], ['medium', 'matcher_sizeMedium'], ['large', 'matcher_sizeLarge'], ['giant', 'matcher_sizeGiant']] },
  { id: 'energy', label: 'matcher_energy', options: [['lazy', 'matcher_energyLazy'], ['moderate', 'matcher_energyMid'], ['hyper', 'matcher_energyHyper']] },
  { id: 'strangers', label: 'matcher_strangers', options: [['friendly', 'matcher_strangersFriendly'], ['shy', 'matcher_strangersShy']] },
  { id: 'age', label: 'matcher_age', options: [['puppy', 'matcher_agePuppy'], ['adult', 'matcher_ageAdult'], ['senior', 'matcher_ageSenior']] },
];

const AGE_YEARS = { puppy: 0.5, adult: 3, senior: 9 };

function readSaved() {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { return {}; }
}

// Visitors describe their pet in four taps and see which real hosts fit, with reasons, before signing up.
// Nothing is sent anywhere: the answers stay in this browser.
export default function PetMatcher({ hosts, loading, city, onOpenHost, onBrowse, onSignIn }) {
  const { t: tr } = useLanguage();
  const [pet, setPet] = useState(readSaved);
  const [name, setName] = useState(() => readSaved().name || '');

  const save = (next) => {
    setPet(next);
    try { localStorage.setItem(STORE, JSON.stringify(next)); } catch (e) { /* private window */ }
  };
  const pick = (group, value) => save({ ...pet, name, [group]: pet[group] === value ? undefined : value });
  const rename = (value) => { setName(value); save({ ...pet, name: value }); };

  const chosen = GROUPS.filter(g => pet[g.id]);
  const display = name.trim() || tr('matcher_yourBaby');

  const results = useMemo(() => {
    if (!chosen.length) return [];
    const sketch = {
      name: display,
      size: pet.size, energy_level: pet.energy, behavior_strangers: pet.strangers,
      is_puppy: pet.age === 'puppy', age_years: pet.age ? AGE_YEARS[pet.age] : null,
    };
    return (hosts || [])
      .map(h => ({ host: h, reasons: matchReasons(sketch, h) }))
      .sort((a, b) => (b.reasons.score - a.reasons.score) || ((b.host.rating ?? 0) - (a.host.rating ?? 0)));
  }, [hosts, pet, display, chosen.length]);

  const fits = results.filter(r => r.reasons.good.length > 0).slice(0, 4);
  const checked = (hosts || []).filter(h => h.verified).length;
  const noneAvailable = !loading && chosen.length > 0 && fits.length === 0;
  const traits = chosen.map(g => pet[g.id]).join('/');
  useEffect(() => { if (noneAvailable) tellTeamNoHost({ context: 'matcher', city, pet: traits }); }, [noneAvailable, city, traits]);
  const summary = chosen.map(g => tr(g.options.find(o => o[0] === pet[g.id])[1])).join(' · ');

  return (
    <section aria-label={tr('matcher_title')} style={{ margin: '18px 16px 0', padding: 16, borderRadius: radius.xl, background: color.navySoft, border: `1px solid ${color.line}` }}>
      <div style={{ fontSize: font.xs, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: color.muted }}>{tr('matcher_eyebrow')}</div>
      <h2 aria-label={tr('matcher_title')} style={{ fontSize: font.xxl, lineHeight: 1.2, fontWeight: 700, letterSpacing: -0.4, color: color.ink, margin: '6px 0 4px', textWrap: 'balance' }}>
        <span aria-hidden="true">{tr('matcher_titleLead')}</span>
        <span aria-hidden="true" style={{ display: 'block', marginTop: 2, minHeight: '1.3em' }}>
          <RotatingWords words={TITLE_WORDS.map(k => tr(k))} style={{ color: color.navy, boxShadow: `inset 0 -0.28em 0 ${color.saffronSoft}` }} />
        </span>
      </h2>
      <p style={{ margin: '0 0 14px', fontSize: font.md, color: color.muted, lineHeight: 1.45 }}>{tr('matcher_sub')}</p>

      <input type="text" value={name} onChange={e => rename(e.target.value)} maxLength={24} aria-label={tr('matcher_namePh')} placeholder={tr('matcher_namePh')}
        style={{ ...ui.input, marginBottom: 12, background: color.surface }} />

      {GROUPS.map(g => (
        <div key={g.id} role="group" aria-label={tr(g.label)} style={{ marginBottom: 10 }}>
          <div style={{ fontSize: font.sm, fontWeight: 600, color: color.text, marginBottom: 6 }}>{tr(g.label)}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {g.options.map(([value, key]) => (
              <button key={value} type="button" aria-pressed={pet[g.id] === value} onClick={() => pick(g.id, value)} style={ui.chip(pet[g.id] === value)}>{tr(key)}</button>
            ))}
          </div>
        </div>
      ))}

      <div aria-live="polite" style={{ marginTop: 14 }}>
        {!chosen.length && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: font.md, color: color.muted }}>
            <Icon name="paw" size={18} color={color.navy} />{tr('matcher_pick')}
          </div>
        )}

        {chosen.length > 0 && (
          <>
            <div style={{ fontSize: font.md, fontWeight: 700, color: color.ink }}>{tr('matcher_resultsTitle', { pet: display })}</div>
            <div style={{ fontSize: font.sm, color: color.muted, margin: '2px 0 10px' }}>{summary}</div>

            {loading && <div style={{ height: 120, borderRadius: radius.md, background: color.tile }} />}
            {!loading && (hosts || []).length === 0 && <div role="status" style={{ ...ui.card, fontSize: font.md, color: color.muted }}>{tr('matcher_noHosts')}</div>}
            {!loading && (hosts || []).length > 0 && fits.length === 0 && <div role="status" style={{ ...ui.card, fontSize: font.md, color: color.muted }}>{tr('matcher_none', { pet: display })}</div>}

            {fits.length > 0 && (
              <div style={{ display: 'flex', gap: 12, overflowX: 'auto', scrollSnapType: 'x mandatory', margin: '0 -16px', padding: '2px 16px 6px' }}>
                {fits.map(({ host, reasons }) => (
                  <article key={host.id} aria-label={host.name} style={{ flex: '0 0 78%', maxWidth: 300, scrollSnapAlign: 'start', background: color.surface, border: `1px solid ${color.line}`, borderRadius: radius.lg, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    <HostPhoto host={host} size={132} rounded={0} style={{ width: '100%' }} />
                    <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: font.lg, fontWeight: 700, color: color.ink }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{host.name}</span>
                        {host.fursdayVerified && <VerifiedTick size={16} />}
                        {host.verified && <Icon name="shield" size={15} color={color.success} title={tr('kyc_verified')} />}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: font.sm, color: color.muted }}>
                        <SitterRating rating={host.rating} count={host.reviewCount} /> · {host.price}
                      </div>
                      <MatchReasons reasons={reasons} pet={{ name: display }} compact />
                      <button type="button" onClick={() => onOpenHost(host)} aria-label={`${tr('matcher_seeProfile')}: ${host.name}`}
                        style={{ ...ui.secondaryButton, minHeight: 44, marginTop: 'auto', width: '100%', color: color.navy }}>{tr('matcher_seeProfile')}</button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <button type="button" onClick={onBrowse} style={{ ...ui.primaryButton, minHeight: 44, flex: '1 1 140px' }}>{tr('matcher_browse')}</button>
              <button type="button" onClick={onSignIn} style={{ ...ui.secondaryButton, minHeight: 44, flex: '1 1 140px' }}>{tr('matcher_save', { pet: display })}</button>
            </div>
          </>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 12, fontSize: font.sm, color: color.muted }}>
        <Icon name="shield" size={14} color={color.success} />
        {checked > 0 ? tr(checked === 1 ? 'matcher_checkedOne' : 'matcher_checkedMany', { n: checked }) : tr('matcher_privacy')}
      </div>
      {checked > 0 && <div style={{ fontSize: font.xs, color: color.faint, marginTop: 4 }}>{tr('matcher_privacy')}</div>}
    </section>
  );
}
