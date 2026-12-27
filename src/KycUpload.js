import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { useLanguage } from './i18n';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';
import { compressImage } from './compressImage';
import { choosePhoto } from './photoPicker';
import { idOnFile, ID_NAMES } from './hostId';

// Host KYC: a photo of the ID and a selfie go to a private bucket that only Fursday admins can open;
// an admin compares them, decides, and the photos are deleted. `profile` is the host's saved row.
export default function KycUpload({ profile }) {
  const { t: tr } = useLanguage();
  const [userId, setUserId] = useState(null);
  const [row, setRow] = useState(undefined);
  const [docFile, setDocFile] = useState(null);
  const [selfieFile, setSelfieFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const docRef = useRef(null);
  const selfieRef = useRef(null);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (off || !user) return;
        setUserId(user.id);
        const { data } = await supabase.from('host_kyc').select('*').eq('host_user_id', user.id).order('submitted_at', { ascending: false }).limit(1);
        if (!off) setRow((data && data[0]) || null);
      } catch (e) { if (!off) setRow(null); }
    })();
    return () => { off = true; };
  }, []);

  const card = { background: color.surface, border: `1px solid ${color.line}`, borderRadius: radius.lg, padding: 16, marginBottom: 12 };
  const saved = idOnFile(profile);

  if (profile?.aadhaar_verified) {
    return (
      <div style={{ ...card, display: 'flex', gap: 12, alignItems: 'center' }}>
        <span style={{ ...ui.iconTile, width: 40, height: 40, background: color.successSoft, color: color.success }}><Icon name="shield" size={20} /></span>
        <div>
          <div style={{ fontSize: font.md, fontWeight: 600, color: color.ink }}>{tr('kyc_verified')}</div>
          <div style={{ fontSize: font.sm, color: color.muted }}>{tr('kyc_verifiedDesc')}</div>
        </div>
      </div>
    );
  }
  if (row === undefined) return null;
  if (row && row.status === 'submitted') {
    return (
      <div style={{ ...card, display: 'flex', gap: 12, alignItems: 'center' }}>
        <span style={{ ...ui.iconTile, width: 40, height: 40, background: color.infoSoft, color: color.info }}><Icon name="clock" size={20} /></span>
        <div>
          <div style={{ fontSize: font.md, fontWeight: 600, color: color.ink }}>{tr('kyc_underReview')}</div>
          <div style={{ fontSize: font.sm, color: color.muted }}>{tr('kyc_underReviewDesc')}</div>
        </div>
      </div>
    );
  }

  const pick = (setter) => async (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) { setter(f); setError(''); }
  };
  const preview = (f) => (f ? URL.createObjectURL(f) : null);

  const submit = async () => {
    if (!userId || !saved || !docFile || !selfieFile || busy) return;
    setBusy(true); setError('');
    try {
      const stamp = Date.now();
      const docPath = `${userId}/${stamp}-id.jpg`;
      const selfiePath = `${userId}/${stamp}-selfie.jpg`;
      const up = async (path, f) => {
        const body = await compressImage(f, 1600);
        const { error: upErr } = await supabase.storage.from('kyc').upload(path, body, { contentType: 'image/jpeg' });
        if (upErr) throw upErr;
      };
      await up(docPath, docFile);
      await up(selfiePath, selfieFile);
      const { data, error: insErr } = await supabase.from('host_kyc').insert({
        host_user_id: userId, id_type: saved.type || 'pan', id_last4: saved.last4, doc_path: docPath, selfie_path: selfiePath, status: 'submitted',
      }).select().single();
      if (insErr) throw insErr;
      setRow(data || { status: 'submitted' });
      setDocFile(null); setSelfieFile(null);
    } catch (e) {
      setError(tr('kyc_error', { error: e.message || '' }));
    }
    setBusy(false);
  };

  const slot = (labelKey, file, ref, setter, cameraOnly) => (
    <div style={{ flex: '1 1 140px', minWidth: 0 }}>
      <div style={{ fontSize: font.sm, fontWeight: 600, color: color.ink, marginBottom: 6 }}>{tr(labelKey)}</div>
      <button type="button" onClick={() => choosePhoto(ref, pick(setter), { cameraOnly })} aria-label={tr(labelKey)}
        style={{ width: '100%', aspectRatio: '4 / 3', borderRadius: radius.md, border: `1px dashed ${color.line}`, background: color.bg, color: color.muted, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer', overflow: 'hidden', padding: 0, fontFamily: 'inherit' }}>
        {file ? <img src={preview(file)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (<><Icon name="camera" size={22} /><span style={{ fontSize: font.sm }}>{tr('kyc_addPhoto')}</span></>)}
      </button>
      <input ref={ref} type="file" accept="image/*" capture={cameraOnly ? 'user' : undefined} onChange={pick(setter)} style={{ display: 'none' }} />
    </div>
  );

  return (
    <div style={card}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
        <span style={{ ...ui.iconTile, width: 40, height: 40, background: color.warningSoft, color: color.warning }}><Icon name="shield" size={20} /></span>
        <div>
          <div style={{ fontSize: font.md, fontWeight: 600, color: color.ink }}>{tr('kyc_title')}</div>
          <div style={{ fontSize: font.sm, color: color.muted }}>{tr('kyc_intro')}</div>
        </div>
      </div>
      {row && row.status === 'rejected' && (
        <div role="alert" style={{ background: color.warningSoft, color: color.warning, borderRadius: radius.md, padding: '10px 12px', fontSize: font.sm, marginBottom: 10, lineHeight: 1.5 }}>
          {tr('kyc_tryAgain', { reason: row.reason || '' })}
        </div>
      )}
      {!saved ? (
        <div style={{ fontSize: font.sm, color: color.muted, lineHeight: 1.5 }}>{tr('kyc_needId')}</div>
      ) : (
        <>
          <div style={{ fontSize: font.sm, color: color.muted, marginBottom: 10 }}>{tr('kyc_idLine', { type: ID_NAMES[saved.type] || 'ID', last4: saved.last4 })}</div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {slot('kyc_idPhoto', docFile, docRef, setDocFile, false)}
            {slot('kyc_selfie', selfieFile, selfieRef, setSelfieFile, true)}
          </div>
          <div style={{ fontSize: font.xs, color: color.muted, margin: '10px 0', lineHeight: 1.5 }}>{tr('kyc_privacy')}</div>
          {error && <div role="alert" style={{ fontSize: font.sm, color: color.danger, marginBottom: 8 }}>{error}</div>}
          <button type="button" onClick={submit} disabled={!docFile || !selfieFile || busy}
            style={{ ...ui.primaryButton, width: '100%', opacity: !docFile || !selfieFile || busy ? 0.5 : 1 }}>
            {busy ? tr('kyc_sending') : tr('kyc_submit')}
          </button>
        </>
      )}
    </div>
  );
}
