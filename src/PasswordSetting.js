import React, { useState } from 'react';
import { supabase } from './supabase';
import { useLanguage } from './i18n';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';

export const MIN_PASSWORD = 8;

export default function PasswordSetting() {
  const { t: tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (pw.length < MIN_PASSWORD) { setMsg({ bad: true, text: tr('password_short') }); return; }
    if (pw !== again) { setMsg({ bad: true, text: tr('password_mismatch') }); return; }
    setBusy(true); setMsg(null);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) {
        const recent = /reauth|nonce|recent/i.test(error.message || '');
        setMsg({ bad: true, text: recent ? tr('password_needRecent') : tr('password_failed') + ' (' + error.message + ')' });
      } else {
        setMsg({ bad: false, text: tr('password_saved') });
        setPw(''); setAgain(''); setOpen(false);
      }
    } catch (e) {
      setMsg({ bad: true, text: tr('password_failed') + ' (' + (e.message || '') + ')' });
    }
    setBusy(false);
  };

  return (
    <div style={{ borderBottom: `1px solid ${color.line}` }}>
      <button type="button" onClick={() => { setOpen(!open); setMsg(null); }} aria-expanded={open}
        style={{ width: '100%', minHeight: 56, padding: '10px 16px', background: 'none', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontFamily: 'inherit', fontSize: font.md, fontWeight: 600, color: color.ink, textAlign: 'left' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <span style={{ ...ui.iconTile, width: 36, height: 36, borderRadius: radius.sm }}><Icon name="lock" size={19} /></span>
          <span>{tr('password_row')}</span>
        </span>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={18} color={color.faint} />
      </button>
      {open && (
        <div style={{ padding: '0 16px 16px' }}>
          <div style={{ fontSize: font.sm, color: color.muted, lineHeight: 1.6, marginBottom: 10 }}>{tr('password_intro')}</div>
          <label htmlFor="pw-new" style={ui.label}>{tr('password_new')}</label>
          <input id="pw-new" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} style={{ ...ui.input, minHeight: 48, marginBottom: 10 }} />
          <label htmlFor="pw-again" style={ui.label}>{tr('password_confirm')}</label>
          <input id="pw-again" type="password" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} onKeyDown={e => e.key === 'Enter' && save()} style={{ ...ui.input, minHeight: 48, marginBottom: 10 }} />
          <button type="button" onClick={save} disabled={busy} style={{ ...ui.primaryButton, width: '100%', minHeight: 48 }}>{tr('password_save')}</button>
        </div>
      )}
      {msg && <div role={msg.bad ? 'alert' : 'status'} style={{ padding: '0 16px 12px', fontSize: font.sm, color: msg.bad ? color.danger : color.success }}>{msg.text}</div>}
    </div>
  );
}
