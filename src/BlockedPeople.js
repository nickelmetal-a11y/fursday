import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useLanguage } from './i18n';
import { color, font, ui } from './theme';
import Icon from './ui/Icon';
import { unblockUser } from './blocks';

// Account -> Blocked people: everyone this person blocked, with a way to undo it.
export default function BlockedPeople({ onBack }) {
  const { t: tr } = useLanguage();
  const [me, setMe] = useState(null);
  const [people, setPeople] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { if (live) setPeople([]); return; }
        if (live) setMe(user);
        const { data: rows, error } = await supabase.from('user_blocks').select('blocked_id, created_at').eq('blocker_id', user.id);
        if (error) throw error;
        const ids = (rows || []).map((r) => r.blocked_id);
        let names = {};
        if (ids.length) {
          const { data: users } = await supabase.from('users').select('id, name').in('id', ids);
          names = Object.fromEntries((users || []).map((u) => [u.id, u.name]));
        }
        if (live) setPeople(ids.map((id) => ({ id, name: names[id] || '' })));
      } catch {
        if (live) { setFailed(true); setPeople([]); }
      }
    })();
    return () => { live = false; };
  }, []);

  const undo = async (id) => {
    if (!me || busyId) return;
    setBusyId(id);
    const { error } = await unblockUser(me.id, id);
    setBusyId(null);
    if (!error) setPeople((list) => (list || []).filter((p) => p.id !== id));
  };

  return (
    <div style={{ ...ui.page, paddingBottom: 40 }}>
      <div style={ui.header}>
        <button type="button" onClick={onBack} aria-label={tr('common_back')} style={ui.backButton}><Icon name="arrowLeft" size={20} /></button>
        <h1 style={ui.headerTitle}>{tr('blocked_title')}</h1>
      </div>
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: font.sm, color: color.muted, lineHeight: 1.6 }}>{tr('blocked_hint')}</div>
        {failed && <div role="alert" style={{ background: color.dangerSoft, color: color.danger, borderRadius: 12, padding: '10px 12px', fontSize: 13 }}>{tr('blocked_loadFailed')}</div>}
        {people === null && <div role="status" style={{ color: color.muted, fontSize: 13 }}>…</div>}
        {people && !failed && people.length === 0 && (
          <div style={{ ...ui.card, textAlign: 'center', padding: '24px 16px', color: color.muted, fontSize: font.md }}>{tr('blocked_empty')}</div>
        )}
        {people && people.length > 0 && (
          <div style={{ ...ui.card, padding: 0 }}>
            {people.map((p, i) => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
                <span style={{ fontSize: font.md, fontWeight: 600, color: color.ink, minWidth: 0, overflowWrap: 'anywhere' }}>{p.name || tr('blocked_unknown')}</span>
                <button type="button" onClick={() => undo(p.id)} disabled={busyId === p.id} style={{ ...ui.secondaryButton, minHeight: 40, flexShrink: 0 }}>
                  {tr('blocked_unblock')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
