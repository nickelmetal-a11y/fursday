import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useLanguage } from './i18n';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';
import { LADDER, UNLOCK_RS, businessPaise, bonusBalance, nextBusinessStep } from './hostMilestones';

const rs = (n) => 'Rs.' + Math.round(n).toLocaleString('en-IN');
const money = { fontVariantNumeric: 'tabular-nums' };

function Bar({ value, max, label }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)}
      style={{ height: 8, borderRadius: radius.pill, background: color.tile, overflow: 'hidden', marginTop: 8 }}>
      <div style={{ width: pct + '%', height: '100%', background: color.success, borderRadius: radius.pill }} />
    </div>
  );
}

// "Your journey" on the host's Earnings screen: bonus balance, progress and badges.
export default function HostJourney() {
  const { t: tr, lang } = useLanguage();
  const [data, setData] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data: host } = await supabase.from('sitter_profiles').select('id, status, badges').eq('user_id', user.id).maybeSingle();
        if (!host || host.status !== 'active') return;
        const [{ data: jobs }, { data: rows, error }, { data: settings }] = await Promise.all([
          supabase.from('bookings').select('status, service_type, payout_status, sitter_payout_paise, tip_paise').eq('sitter_id', host.id).eq('status', 'completed'),
          supabase.from('host_milestones').select('*').eq('user_id', user.id),
          supabase.from('app_settings').select('key, value').eq('key', 'bonus_unlock_business_rs'),
        ]);
        if (error) return;
        const unlockRs = Number(settings?.[0]?.value) > 0 ? Number(settings[0].value) : UNLOCK_RS;
        if (live) setData({ badges: host.badges || [], milestones: rows || [], businessRs: businessPaise(jobs) / 100, unlockRs });
      } catch { /* the card is a bonus: the earnings screen works without it */ }
    })();
    return () => { live = false; };
  }, []);

  if (!data) return null;
  const { badges, milestones, businessRs, unlockRs } = data;
  const bonus = bonusBalance(milestones);
  const expires = milestones.filter(m => m.credit_status === 'locked' && m.expires_at).map(m => new Date(m.expires_at)).sort((a, b) => a - b)[0];
  const next = nextBusinessStep(businessRs);
  const prevAt = next ? ([...LADDER].reverse().find(s => s.businessRs && s.businessRs <= businessRs)?.businessRs || 0) : 0;
  const date = (d) => d.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' });
  const badgeName = (s) => tr('badge_' + s.badge);

  return (
    <section aria-label={tr('journey_title')} style={{ ...ui.card, margin: '0 0 12px', padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: font.lg, fontWeight: 700, color: color.ink }}>
        <Icon name="trendUp" size={18} color={color.success} />{tr('journey_title')}
      </div>
      <div style={{ fontSize: font.sm, color: color.muted, marginTop: 4, ...money }}>{tr('journey_business', { amount: rs(businessRs) })}</div>

      {bonus.locked > 0 && (
        <div style={{ marginTop: 12, padding: 12, borderRadius: radius.md, background: color.warningSoft }}>
          <div style={{ fontSize: font.md, fontWeight: 600, color: color.ink }}>{tr('journey_bonusLocked', { amount: rs(bonus.locked) })}</div>
          <div style={{ fontSize: font.sm, color: color.text, marginTop: 2, ...money }}>{tr('journey_bonusLockedHow', { more: rs(Math.max(0, unlockRs - businessRs)), target: rs(unlockRs) })}</div>
          <Bar value={businessRs} max={unlockRs} label={tr('journey_bonusLocked', { amount: rs(bonus.locked) })} />
          {expires && <div style={{ fontSize: font.sm, color: color.muted, marginTop: 6 }}>{tr('journey_expires', { date: date(expires) })}</div>}
        </div>
      )}
      {bonus.unlocked > 0 && (
        <div style={{ marginTop: 12, padding: 12, borderRadius: radius.md, background: color.successSoft, fontSize: font.md, fontWeight: 600, color: color.ink }}>
          {tr('journey_bonusUnlocked', { amount: rs(bonus.unlocked) })}
        </div>
      )}
      {bonus.paid > 0 && <div style={{ fontSize: font.sm, color: color.muted, marginTop: 10 }}>{tr('journey_bonusPaid', { amount: rs(bonus.paid) })}</div>}
      {!milestones.some(m => m.key === 'profile_complete') && (
        <div style={{ marginTop: 12, padding: 12, borderRadius: radius.md, background: color.infoSoft, fontSize: font.sm, color: color.text }}>{tr('journey_hintProfile')}</div>
      )}

      {next ? (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: font.md, fontWeight: 600, color: color.ink }}>{tr('journey_next', { badge: badgeName(next), target: rs(next.businessRs) })}{next.creditRs ? ' · ' + tr('journey_nextReward', { amount: rs(next.creditRs) }) : ''}</div>
          <Bar value={businessRs - prevAt} max={next.businessRs - prevAt} label={tr('journey_next', { badge: badgeName(next), target: rs(next.businessRs) })} />
          <div style={{ fontSize: font.sm, color: color.muted, marginTop: 4, ...money }}>{tr('journey_toGo', { amount: rs(next.businessRs - businessRs) })}</div>
        </div>
      ) : <div style={{ fontSize: font.md, fontWeight: 600, color: color.success, marginTop: 14 }}>{tr('journey_allDone')}</div>}

      <ul style={{ listStyle: 'none', padding: 0, margin: '14px 0 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {LADDER.map(step => {
          const got = badges.includes(step.badge);
          const detail = step.businessRs ? tr('journey_atBusiness', { target: rs(step.businessRs) }) : tr(step.hintKey);
          return (
            <li key={step.key} style={{ display: 'flex', alignItems: 'center', gap: 10, opacity: got ? 1 : 0.65 }}>
              <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: radius.pill, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: got ? color.success : color.tile, color: got ? color.surface : color.faint }}>
                <Icon name={got ? 'check' : 'lock'} size={13} />
              </span>
              <span style={{ minWidth: 0, fontSize: font.md, color: color.ink }}>
                <strong>{badgeName(step)}</strong>
                <span style={{ color: color.muted, fontSize: font.sm }}> · {detail}{step.creditRs ? ' · ' + tr('journey_nextReward', { amount: rs(step.creditRs) }) : ''}</span>
                <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{got ? tr('journey_earned') : tr('journey_notYet')}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div style={{ fontSize: 11, color: color.faint, marginTop: 12, lineHeight: 1.5 }}>{tr('journey_terms', { target: rs(unlockRs) })}</div>
    </section>
  );
}
