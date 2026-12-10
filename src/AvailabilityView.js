import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { useLanguage } from './i18n';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';
import { dayAvailability, toISODate, CALENDAR_DAYS } from './AvailabilityCalendar';

export default function AvailabilityView({ sitterId, profile }) {
  const { t, lang } = useLanguage();
  const locale = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);
  const lastDay = useMemo(() => { const d = new Date(today); d.setDate(d.getDate() + CALENDAR_DAYS - 1); return d; }, [today]);
  const [rows, setRows] = useState(null);
  const [monthOffset, setMonthOffset] = useState(0);

  useEffect(() => {
    if (!sitterId) return undefined;
    let off = false;
    (async () => {
      try {
        const { data, error } = await supabase.from('sitter_availability').select('*').eq('sitter_id', sitterId)
          .gte('date', toISODate(today)).lte('date', toISODate(lastDay));
        if (!off) setRows(error || !Array.isArray(data) ? false : data);
      } catch (e) { if (!off) setRows(false); }
    })();
    return () => { off = true; };
  }, [sitterId, today, lastDay]);

  const monthCount = (lastDay.getFullYear() - today.getFullYear()) * 12 + lastDay.getMonth() - today.getMonth() + 1;
  const monthStart = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
  const daysInMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const lead = (monthStart.getDay() + 6) % 7;
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => new Date(monthStart.getFullYear(), monthStart.getMonth(), i + 1))];
  const weekdayNames = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }));

  return (
    <section aria-label={t('availView_title')} style={ui.card}>
      <h2 style={ui.sectionTitle}>{t('availView_title')}</h2>
      <div style={{ fontSize: font.sm, color: color.muted, marginBottom: 12 }}>{t('availView_sub', { n: CALENDAR_DAYS })}</div>
      {rows === false && <div role="alert" style={{ fontSize: font.sm, color: color.muted }}>{t('availView_loadFailed')}</div>}
      {rows === null && <div role="status" aria-label={t('common_loading')} style={{ height: 240, borderRadius: radius.lg, background: color.tile }} />}
      {Array.isArray(rows) && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <button type="button" onClick={() => setMonthOffset(m => m - 1)} disabled={monthOffset === 0} aria-label={t('calendar_prevMonth')}
              style={{ ...ui.backButton, opacity: monthOffset === 0 ? 0.35 : 1 }}><Icon name="chevronRight" size={18} style={{ transform: 'rotate(180deg)' }} /></button>
            <div style={{ fontSize: font.md, fontWeight: 700, color: color.ink }}>{monthStart.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</div>
            <button type="button" onClick={() => setMonthOffset(m => m + 1)} disabled={monthOffset >= monthCount - 1} aria-label={t('calendar_nextMonth')}
              style={{ ...ui.backButton, opacity: monthOffset >= monthCount - 1 ? 0.35 : 1 }}><Icon name="chevronRight" size={18} /></button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
            {weekdayNames.map(d => (
              <div key={d} style={{ textAlign: 'center', fontSize: font.xs, fontWeight: 600, color: color.muted, padding: '2px 0 6px' }}>{d}</div>
            ))}
            {cells.map((d, i) => {
              if (!d) return <div key={'x' + i} />;
              const iso = toISODate(d);
              const inRange = d >= today && d <= lastDay;
              if (!inRange) {
                return <div key={iso} style={{ minHeight: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: font.md, color: color.faint }}>{d.getDate()}</div>;
              }
              const free = dayAvailability(profile, rows, iso).available;
              const label = new Date(d).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
              return (
                <div key={iso} role="img" aria-label={t(free ? 'availView_dayFree' : 'availView_dayBusy', { date: label })}
                  style={{ minHeight: 40, borderRadius: radius.md, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: font.md, fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums', background: free ? color.successSoft : color.tile, color: free ? color.success : color.muted,
                    textDecoration: free ? 'none' : 'line-through' }}>
                  {d.getDate()}
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 12, fontSize: font.xs, color: color.muted }}>
            {[{ bg: color.successSoft, label: t('availView_free') }, { bg: color.tile, label: t('availView_busy') }].map(l => (
              <span key={l.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 12, height: 12, borderRadius: 4, background: l.bg, border: `1px solid ${color.line}` }} />{l.label}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
