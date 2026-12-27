import React, { useState } from 'react';
import { useLanguage } from './i18n';
import { color, font, radius, ui, navPadding } from './theme';
import Icon from './ui/Icon';
import { GUIDES } from './data/guides';

export const minutesToRead = (g) => {
  const words = g.sections.reduce((n, s) => n + [s.h, ...(s.p || []), ...(s.ul || []), ...(s.ol || [])].filter(Boolean).join(' ').split(/\s+/).length, 0);
  return Math.max(1, Math.round(words / 200));
};

// The same text as the public /guides pages, read inside the app.
export default function GuidesScreen({ onBack, initialSlug }) {
  const { t: tr, lang } = useLanguage();
  const [slug, setSlug] = useState(initialSlug || null);
  const guide = GUIDES.find(g => g.slug === slug);
  const back = () => { if (guide && !initialSlug) setSlug(null); else onBack(); };

  return (
    <div style={{ ...ui.page, paddingBottom: navPadding }}>
      <div style={ui.header}>
        <button type="button" onClick={back} aria-label={tr('common_back')} style={ui.backButton}><Icon name="arrowLeft" size={20} /></button>
        <h1 style={ui.headerTitle}>{tr('guides_title')}</h1>
      </div>

      {!guide && (
        <div style={{ padding: 16 }}>
          <p style={{ margin: '0 0 14px', fontSize: font.md, color: color.muted, lineHeight: 1.5 }}>{tr('guides_sub')}</p>
          {lang === 'hi' && <p style={{ margin: '0 0 14px', fontSize: font.sm, color: color.muted }}>{tr('guides_englishOnly')}</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {GUIDES.map(g => (
              <button key={g.slug} type="button" onClick={() => setSlug(g.slug)}
                style={{ ...ui.card, display: 'flex', gap: 12, alignItems: 'center', textAlign: 'left', cursor: 'pointer', fontFamily: font.family, width: '100%' }}>
                <span style={{ ...ui.iconTile, flexShrink: 0 }}><Icon name="bulb" size={20} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: font.md, fontWeight: 700, color: color.ink, lineHeight: 1.35 }}>{g.title}</span>
                  <span style={{ display: 'block', fontSize: font.sm, color: color.muted, marginTop: 3, lineHeight: 1.4 }}>{g.description}</span>
                  <span style={{ display: 'block', fontSize: font.xs, color: color.faint, marginTop: 6 }}>{tr('guides_minRead', { n: minutesToRead(g) })}</span>
                </span>
                <Icon name="chevronRight" size={18} color={color.muted} />
              </button>
            ))}
          </div>
        </div>
      )}

      {guide && (
        <article style={{ padding: 16 }}>
          <h2 style={{ margin: '0 0 6px', fontSize: font.xl, fontWeight: 700, color: color.ink, lineHeight: 1.25, letterSpacing: -0.2 }}>{guide.title}</h2>
          <div style={{ fontSize: font.xs, color: color.faint, marginBottom: 16 }}>{tr('guides_minRead', { n: minutesToRead(guide) })}</div>
          {guide.sections.map((s, i) => (
            <section key={i} style={{ marginBottom: 18 }}>
              {s.h && <h3 style={{ margin: '0 0 8px', fontSize: font.lg, fontWeight: 700, color: color.ink }}>{s.h}</h3>}
              {(s.p || []).map((p, j) => <p key={j} style={{ margin: '0 0 10px', fontSize: font.md, lineHeight: 1.6, color: color.text }}>{p}</p>)}
              {s.ul && <ul style={{ margin: '0 0 10px', paddingLeft: 20, fontSize: font.md, lineHeight: 1.6, color: color.text }}>{s.ul.map((x, j) => <li key={j} style={{ marginBottom: 6 }}>{x}</li>)}</ul>}
              {s.ol && <ol style={{ margin: '0 0 10px', paddingLeft: 20, fontSize: font.md, lineHeight: 1.6, color: color.text }}>{s.ol.map((x, j) => <li key={j} style={{ marginBottom: 6 }}>{x}</li>)}</ol>}
            </section>
          ))}
          {guide.related.length > 0 && (
            <section aria-label={tr('guides_related')} style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '12px 16px 6px', fontSize: font.sm, fontWeight: 700, color: color.muted }}>{tr('guides_related')}</div>
              {guide.related.map(r => {
                const g = GUIDES.find(x => x.slug === r);
                return g && (
                  <button key={r} type="button" onClick={() => { setSlug(r); const root = document.getElementById('root'); if (root && root.scrollTo) root.scrollTo(0, 0); }}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 48, padding: '10px 16px', background: 'none', border: 'none', borderTop: `1px solid ${color.line}`, textAlign: 'left', cursor: 'pointer', fontFamily: font.family, fontSize: font.md, color: color.navy, fontWeight: 600 }}>
                    <span style={{ flex: 1 }}>{g.title}</span>
                    <Icon name="chevronRight" size={16} color={color.muted} />
                  </button>
                );
              })}
            </section>
          )}
        </article>
      )}
    </div>
  );
}

export function GuidesTeaser({ onOpen, onSeeAll }) {
  const { t: tr } = useLanguage();
  return (
    <section style={{ padding: '22px 16px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 style={ui.sectionTitle}>{tr('guides_title')}</h2>
        <button type="button" onClick={onSeeAll} style={{ background: 'none', border: 'none', color: color.navy, fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: font.family, minHeight: 44, padding: 0 }}>{tr('home_seeAll')}</button>
      </div>
      <div style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        {GUIDES.slice(0, 3).map((g, i) => (
          <button key={g.slug} type="button" onClick={() => onOpen(g.slug)}
            style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 56, padding: '12px 14px', background: 'none', border: 'none', borderTop: i ? `1px solid ${color.line}` : 'none', textAlign: 'left', cursor: 'pointer', fontFamily: font.family }}>
            <span style={{ ...ui.iconTile, width: 36, height: 36, borderRadius: radius.md, flexShrink: 0 }}><Icon name="bulb" size={18} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: font.md, fontWeight: 600, color: color.ink, lineHeight: 1.35 }}>{g.title}</span>
              <span style={{ display: 'block', fontSize: font.xs, color: color.faint, marginTop: 2 }}>{tr('guides_minRead', { n: minutesToRead(g) })}</span>
            </span>
            <Icon name="chevronRight" size={16} color={color.muted} />
          </button>
        ))}
      </div>
    </section>
  );
}
