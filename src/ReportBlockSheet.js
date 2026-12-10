import React, { useEffect, useState } from 'react';
import { useLanguage } from './i18n';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';
import { REPORT_REASONS, blockUser, loadBlockedIds, sendReport, unblockUser } from './blocks';

// One sheet for "report this" and "block this person", opened from a chat, a review or a
// profile. `kind` says what is being reported; `refId` points at the review or message.
export default function ReportBlockSheet({ myId, target, kind = 'profile', refId = null, start = 'menu', canBlock = true, onClose, onBlockChange }) {
  const { t: tr } = useLanguage();
  const name = target?.name || tr('report_thisPerson');
  const [view, setView] = useState(start);
  const [blocked, setBlocked] = useState(false);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    loadBlockedIds(myId).then((ids) => { if (live) setBlocked(ids.has(target?.id)); });
    return () => { live = false; };
  }, [myId, target?.id]);

  const submitReport = async () => {
    if (!reason || busy) return;
    setBusy(true); setError('');
    const { error: err } = await sendReport({ reporterId: myId, reportedUserId: target?.id, kind, refId, reason, details });
    setBusy(false);
    if (err) { setError(tr('report_failed')); return; }
    setView('sent');
  };

  const toggleBlock = async () => {
    if (busy) return;
    setBusy(true); setError('');
    const { error: err } = blocked ? await unblockUser(myId, target.id) : await blockUser(myId, target.id);
    setBusy(false);
    if (err) { setError(tr('report_blockFailed')); return; }
    const now = !blocked;
    setBlocked(now);
    if (onBlockChange) onBlockChange(now);
    setView('blockDone');
  };

  const row = { width: '100%', minHeight: 60, display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', borderRadius: radius.lg, border: `1px solid ${color.line}`, background: color.surface, color: color.ink, fontSize: 15, fontWeight: 600, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' };
  const sub = { display: 'block', fontSize: font.sm, fontWeight: 400, color: color.muted, marginTop: 2, lineHeight: 1.4 };
  const tile = (tone) => ({ ...ui.iconTile, width: 40, height: 40, flexShrink: 0, background: color[tone + 'Soft'], color: color[tone] });
  const title = view === 'report' ? tr('report_reasonTitle')
    : view === 'block' ? tr('report_blockTitle', { name })
    : view === 'sent' ? tr('report_sentTitle')
    : view === 'blockDone' ? (blocked ? tr('report_blocked', { name }) : tr('report_unblocked', { name }))
    : tr('report_menuTitle');

  return (
    <div role="dialog" aria-modal="true" aria-label={tr('report_menuTitle')} onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(16,24,40,0.55)', zIndex: 3000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', background: color.surface, borderRadius: `${radius.xl}px ${radius.xl}px 0 0`, padding: '20px 16px calc(20px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 10, fontFamily: font.family }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 4 }}>
          <div style={{ fontSize: font.lg, fontWeight: 700, color: color.ink, minWidth: 0, overflowWrap: 'anywhere' }}>{title}</div>
          <button type="button" onClick={onClose} aria-label={tr('report_close')} style={{ ...ui.backButton, borderRadius: radius.pill, flexShrink: 0 }}>
            <Icon name="close" size={20} />
          </button>
        </div>

        {error && <div role="alert" style={{ background: color.dangerSoft, color: color.danger, borderRadius: radius.md, padding: '10px 12px', fontSize: 13, lineHeight: 1.5 }}>{error}</div>}

        {view === 'menu' && (
          <>
            <button type="button" style={row} onClick={() => setView('report')}>
              <span style={tile('warning')}><Icon name="alert" size={20} /></span>
              <span>{tr('report_reportBtn', { name })}<span style={sub}>{tr('report_reportSub')}</span></span>
            </button>
            {canBlock && target?.id && (
              <button type="button" style={row} onClick={() => (blocked ? toggleBlock() : setView('block'))}>
                <span style={tile('danger')}><Icon name="shield" size={20} /></span>
                <span>{blocked ? tr('report_unblockBtn', { name }) : tr('report_blockBtn', { name })}<span style={sub}>{tr('report_blockSub')}</span></span>
              </button>
            )}
          </>
        )}

        {view === 'report' && (
          <>
            <div role="radiogroup" aria-label={tr('report_reasonTitle')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {REPORT_REASONS.map(([id, key]) => {
                const on = reason === id;
                return (
                  <button key={id} type="button" role="radio" aria-checked={on} onClick={() => setReason(id)}
                    style={{ ...row, minHeight: 48, fontWeight: 500, borderColor: on ? color.navy : color.line, background: on ? color.navySoft : color.surface }}>
                    <span style={{ width: 20, height: 20, borderRadius: radius.pill, border: `2px solid ${on ? color.navy : color.faint}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxSizing: 'border-box' }}>
                      {on && <span style={{ width: 10, height: 10, borderRadius: radius.pill, background: color.navy }} />}
                    </span>
                    {tr(key)}
                  </button>
                );
              })}
            </div>
            <label htmlFor="report-details" style={ui.label}>{tr('report_detailsLabel')}</label>
            <textarea id="report-details" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={500} rows={3}
              placeholder={tr('report_detailsPlaceholder')} style={{ ...ui.input, minHeight: 80, resize: 'vertical' }} />
            <button type="button" onClick={submitReport} disabled={!reason || busy}
              style={{ ...ui.primaryButton, width: '100%', minHeight: 48, opacity: reason && !busy ? 1 : 0.55 }}>
              {busy ? tr('report_sending') : tr('report_send')}
            </button>
          </>
        )}

        {view === 'block' && (
          <>
            <div style={{ fontSize: font.md, color: color.text, lineHeight: 1.6 }}>{tr('report_blockBody')}</div>
            <button type="button" onClick={toggleBlock} disabled={busy}
              style={{ ...ui.primaryButton, width: '100%', minHeight: 48, background: color.danger, opacity: busy ? 0.6 : 1 }}>
              {tr('report_blockConfirm')}
            </button>
            <button type="button" onClick={onClose} style={{ ...ui.secondaryButton, width: '100%' }}>{tr('report_close')}</button>
          </>
        )}

        {view === 'sent' && (
          <>
            <div style={{ fontSize: font.md, color: color.text, lineHeight: 1.6 }}>{tr('report_sentBody')}</div>
            <button type="button" onClick={onClose} style={{ ...ui.primaryButton, width: '100%', minHeight: 48 }}>{tr('report_close')}</button>
          </>
        )}

        {view === 'blockDone' && (
          <button type="button" onClick={onClose} style={{ ...ui.primaryButton, width: '100%', minHeight: 48 }}>{tr('report_close')}</button>
        )}
      </div>
    </div>
  );
}

// The small "..." style button that opens the sheet from a header.
export function ReportButton({ onClick, label }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
      style={{ width: 40, height: 40, borderRadius: radius.md, border: 'none', background: color.tile, color: color.navy, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}>
      <Icon name="shield" size={19} />
    </button>
  );
}
