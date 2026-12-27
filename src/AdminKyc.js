import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';
import { A, Badge, Notice, fmtDateTime } from './AdminUI';
import { ID_NAMES } from './hostId';
import { logAdminAction } from './auditService';

const CHECKS = [
  'The name on the ID matches the name on the application.',
  'The face on the ID matches the selfie.',
  'The ID is not expired and is not a photo of a screen.',
  `The ID type and last four characters match what the host typed.`,
];

// Admin side of host KYC: opens the two private photos for one minute at a time, then approves,
// or sends the host back with a reason. The photos are deleted right after either decision.
export default function KycReview({ sitter, onDecided }) {
  const [row, setRow] = useState(undefined);
  const [open, setOpen] = useState(false);
  const [urls, setUrls] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const hostId = sitter.user_id;

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { data } = await supabase.from('host_kyc').select('*').eq('host_user_id', hostId).order('submitted_at', { ascending: false }).limit(1);
        if (!off) setRow((data && data[0]) || null);
      } catch (e) { if (!off) setRow(null); }
    })();
    return () => { off = true; };
  }, [hostId, sitter.aadhaar_verified]);

  if (row === undefined) return null;
  if (sitter.aadhaar_verified) return <Badge tone="success" icon="shield">KYC verified</Badge>;
  if (!row || row.status !== 'submitted') {
    return (
      <div style={A.stack(4)}>
        <Badge tone="warning" icon="alert">{row && row.status === 'rejected' ? 'KYC sent back, waiting for the host' : 'KYC not submitted'}</Badge>
        {row && row.status === 'rejected' && row.reason && <div style={{ ...A.muted, fontSize: font.sm }}>Reason sent: {row.reason}</div>}
      </div>
    );
  }

  const show = async () => {
    setMsg(null);
    const sign = async (path) => (await supabase.storage.from('kyc').createSignedUrl(path, 60));
    const [d, s] = await Promise.all([sign(row.doc_path), sign(row.selfie_path)]);
    if (d.error || s.error || !d.data || !s.data) { setMsg({ tone: 'danger', text: 'Could not open the photos: ' + ((d.error || s.error || {}).message || 'not found') }); return; }
    setUrls({ doc: d.data.signedUrl, selfie: s.data.signedUrl });
    setOpen(true);
  };

  const decide = async (approve) => {
    if (busy) return;
    if (!approve && reason.trim().length < 10) { setMsg({ tone: 'danger', text: 'Write a reason of at least 10 characters for the host.' }); return; }
    setBusy(true); setMsg(null);
    try {
      const { error } = await supabase.rpc('admin_decide_kyc', { p_id: row.id, p_approve: approve, p_reason: approve ? null : reason.trim() });
      if (error) throw error;
      const { data: { user: admin } } = await supabase.auth.getUser();
      if (admin) await logAdminAction(admin.id, approve ? 'kyc_approved' : 'kyc_rejected', 'sitter_profiles', sitter.id, null, { id_type: row.id_type }, approve ? null : reason.trim());
      const { error: rmError } = await supabase.storage.from('kyc').remove([row.doc_path, row.selfie_path]);
      if (!rmError) await supabase.from('host_kyc').update({ files_removed_at: new Date().toISOString(), doc_path: null, selfie_path: null }).eq('id', row.id);
      try {
        const n = await import('./notificationService');
        await n.createNotification(hostId, approve ? 'kyc_approved' : 'kyc_rejected',
          approve ? 'KYC done' : 'KYC needs another try',
          approve ? 'Your ID and photo have been checked. Your profile now shows KYC verified.' : 'We could not complete your KYC: ' + reason.trim() + ' Please add the photos again in Edit Profile.');
      } catch (e) { console.error('Notification failed:', e); }
      setUrls(null); setOpen(false); setReason('');
      if (rmError) setMsg({ tone: 'warning', text: 'Decision saved, but the photos could not be deleted: ' + rmError.message + '. Delete them from storage by hand.' });
      onDecided && onDecided(approve, !rmError);
    } catch (e) {
      setMsg({ tone: 'danger', text: 'Could not save the decision: ' + (e.message || e) });
    }
    setBusy(false);
  };

  return (
    <div style={A.stack(8)}>
      <div style={A.row(8)}>
        <Badge tone="info" icon="clock">KYC waiting</Badge>
        <span style={{ ...A.muted, fontSize: font.sm }}>{(ID_NAMES[row.id_type] || 'ID') + ' ending ' + (row.id_last4 || '—') + ' · sent ' + fmtDateTime(row.submitted_at)}</span>
        {!open && <button type="button" onClick={show} style={A.smallPrimary}><Icon name="shield" size={14} />Review KYC</button>}
      </div>
      {msg && <Notice tone={msg.tone} icon="alert">{msg.text}</Notice>}
      {open && urls && (
        <div style={{ border: `1px solid ${color.line}`, borderRadius: radius.md, padding: 12, background: color.surface }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <figure style={{ margin: 0, flex: '1 1 220px', minWidth: 0 }}>
              <img src={urls.doc} alt="ID document" style={{ width: '100%', borderRadius: radius.sm, border: `1px solid ${color.line}` }} />
              <figcaption style={{ ...A.muted, fontSize: font.xs, marginTop: 4 }}>ID document</figcaption>
            </figure>
            <figure style={{ margin: 0, flex: '1 1 220px', minWidth: 0 }}>
              <img src={urls.selfie} alt="Selfie" style={{ width: '100%', borderRadius: radius.sm, border: `1px solid ${color.line}` }} />
              <figcaption style={{ ...A.muted, fontSize: font.xs, marginTop: 4 }}>Selfie</figcaption>
            </figure>
          </div>
          <ul style={{ margin: '10px 0', paddingLeft: 18, fontSize: font.sm, color: color.text, lineHeight: 1.6 }}>
            {CHECKS.map(c => <li key={c}>{c}</li>)}
          </ul>
          <textarea aria-label="Reason to send back" value={reason} onChange={e => setReason(e.target.value)} rows={2} placeholder="If something is wrong, say what (the host sees this)" style={{ ...ui.input, width: '100%', minHeight: 60 }} />
          <div style={{ ...A.row(8), marginTop: 8 }}>
            <button type="button" onClick={() => decide(true)} disabled={busy} style={A.smallPrimary}><Icon name="check" size={14} />Approve KYC</button>
            <button type="button" onClick={() => decide(false)} disabled={busy} style={A.small}>Ask for another try</button>
            <button type="button" onClick={() => { setOpen(false); setUrls(null); }} disabled={busy} style={A.small}>Close</button>
          </div>
          <div style={{ ...A.muted, fontSize: font.xs, marginTop: 6 }}>The photos are deleted as soon as you decide.</div>
        </div>
      )}
    </div>
  );
}
