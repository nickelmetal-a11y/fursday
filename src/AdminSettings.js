import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { ui } from './theme';
import { A, Field, Notice, SectionHeader, Skeleton } from './AdminUI';
import { sendTestEmail } from './notificationService';

const FIELDS = [
  { key: 'support_phone', label: 'Support phone', help: 'Called from the SOS button and Help in the app.' },
  { key: 'support_whatsapp', label: 'Support WhatsApp', help: 'Opened by WhatsApp help and the host SOS.' },
];

// Read by apply_referral_code (migration 035) when someone redeems a code.
const REFERRAL_FIELDS = [
  { key: 'referral_reward_rs', label: 'Referrer reward (Rs.)', help: 'Credit for the person who shared the code, once the new person completes a booking.', fallback: '100' },
  { key: 'referral_signup_rs', label: 'New person credit (Rs.)', help: 'Credit for the person who used the code, given as soon as they enter it.', fallback: '100' },
];

// Read by the hourly job that awards host milestones (migration 051).
const BONUS_FIELDS = [
  { key: 'bonus_unlock_business_rs', label: 'Bookings a host must do to unlock bonuses (Rs.)', help: 'Bonuses stay locked until the host has done this much in completed bookings through Fursday.', fallback: '500' },
  { key: 'bonus_expiry_days', label: 'Days to unlock before a bonus expires', help: 'Counted from the day the bonus is earned. 1 to 365.', fallback: '120' },
];
export const MAX_REFERRAL_RS = 2000;

// The app dials 'tel:+' + value and opens wa.me/value, so values are stored as
// country code + number with no symbols, e.g. 919876543210.
export function normalizeIndianNumber(input) {
  const digits = (input || '').replace(/\D/g, '');
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return null;
}

// Whole rupees from 0 to MAX_REFERRAL_RS, else null.
export function normalizeRupees(input) {
  const s = String(input ?? '').trim();
  if (!/^\d+$/.test(s)) return null;
  const n = parseInt(s, 10);
  return n <= MAX_REFERRAL_RS ? String(n) : null;
}

// What /api/notify said about the email, in words an admin can act on.
const EMAIL_RESULT = {
  sent: ['success', 'Sent. Check your inbox (and spam) in a minute: if it arrived, Resend works.'],
  off: ['danger', 'Not sent: RESEND_API_KEY is not set on the fursday Vercel project.'],
  no_address: ['danger', 'Not sent: your account has no email address, or it is an @example.com test address.'],
  disabled: ['warning', 'Not sent: email is turned off in your own notification settings.'],
  throttled: ['warning', 'Not sent: more than 12 emails to you in the last hour. Try again later.'],
  failed: ['danger', 'Resend refused it: check the API key belongs to the account where fursday.in is verified (Resend → Domains).'],
  already: ['warning', 'Already sent once.'],
  needs_migration: ['danger', 'Not sent: run migration 038 first.'],
};

function EmailTest() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const run = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await sendTestEmail();
      setResult(EMAIL_RESULT[r.email] || ['warning', 'Result: ' + (r.email || r.error || 'unknown')]);
    } catch (e) { setResult(['danger', 'Could not reach the server: ' + e.message]); }
    setBusy(false);
  };
  return (
    <section style={{ ...ui.card, ...A.stack(16) }}>
      <SectionHeader title="Email check" subtitle="Sends a real email to your own address through Resend, the way booking alerts go out." />
      {result && <Notice tone={result[0]} icon={result[0] === 'success' ? 'check' : 'alert'}>{result[1]}</Notice>}
      <button onClick={run} disabled={busy} style={{ ...A.secondary, alignSelf: 'flex-start', ...(busy ? { opacity: 0.6 } : null) }}>{busy ? 'Sending...' : 'Send me a test email'}</button>
    </section>
  );
}

export default function AdminSettings() {
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [savingRef, setSavingRef] = useState(false);
  const [refMessage, setRefMessage] = useState(null);
  const [savingBonus, setSavingBonus] = useState(false);
  const [bonusMessage, setBonusMessage] = useState(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('app_settings').select('key, value');
      const v = Object.fromEntries((data || []).map(r => [r.key, r.value || '']));
      [...REFERRAL_FIELDS, ...BONUS_FIELDS].forEach(f => { if (v[f.key] == null || v[f.key] === '') v[f.key] = f.fallback; });
      setValues(v);
      setLoading(false);
    })();
  }, []);

  const save = async () => {
    const rows = [];
    for (const f of FIELDS) {
      const normalized = normalizeIndianNumber(values[f.key]);
      if (!normalized) { setMessage({ error: true, text: f.label + ' must be a 10-digit Indian mobile number.' }); return; }
      rows.push({ key: f.key, value: normalized, updated_at: new Date().toISOString() });
    }
    setSaving(true); setMessage(null);
    const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
    setSaving(false);
    if (error) { setMessage({ error: true, text: 'Could not save: ' + error.message }); return; }
    setValues(v => ({ ...v, ...Object.fromEntries(rows.map(r => [r.key, r.value])) }));
    setMessage({ error: false, text: 'Saved. The app uses the new numbers from the next time it opens.' });
  };

  const saveReferral = async () => {
    const rows = [];
    for (const f of REFERRAL_FIELDS) {
      const n = normalizeRupees(values[f.key]);
      if (n == null) { setRefMessage({ error: true, text: f.label + ' must be a whole number from 0 to ' + MAX_REFERRAL_RS + '.' }); return; }
      rows.push({ key: f.key, value: n, updated_at: new Date().toISOString() });
    }
    setSavingRef(true); setRefMessage(null);
    const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
    setSavingRef(false);
    if (error) { setRefMessage({ error: true, text: 'Could not save: ' + error.message }); return; }
    setValues(v => ({ ...v, ...Object.fromEntries(rows.map(r => [r.key, r.value])) }));
    setRefMessage({ error: false, text: 'Referral amounts saved. They apply to codes redeemed from now on; existing credits keep their amount.' });
  };

  const saveBonus = async () => {
    const unlock = normalizeRupees(values.bonus_unlock_business_rs);
    const days = /^\d+$/.test(String(values.bonus_expiry_days ?? '').trim()) ? parseInt(values.bonus_expiry_days, 10) : 0;
    if (!unlock || unlock === '0') { setBonusMessage({ error: true, text: BONUS_FIELDS[0].label + ' must be a whole number from 1 to ' + MAX_REFERRAL_RS + '.' }); return; }
    if (days < 1 || days > 365) { setBonusMessage({ error: true, text: BONUS_FIELDS[1].label + ' must be from 1 to 365.' }); return; }
    const rows = [{ key: 'bonus_unlock_business_rs', value: unlock }, { key: 'bonus_expiry_days', value: String(days) }].map(r => ({ ...r, updated_at: new Date().toISOString() }));
    setSavingBonus(true); setBonusMessage(null);
    const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
    setSavingBonus(false);
    if (error) { setBonusMessage({ error: true, text: 'Could not save: ' + error.message }); return; }
    setValues(v => ({ ...v, ...Object.fromEntries(rows.map(r => [r.key, r.value])) }));
    setBonusMessage({ error: false, text: 'Saved. New bonuses use these values; ones already earned keep their expiry.' });
  };

  if (loading) return <Skeleton rows={4} label="Loading settings..." />;

  const input = (f, mode) => (
    <Field key={f.key} label={f.label} htmlFor={'setting-' + f.key} help={f.help}>
      <input id={'setting-' + f.key} inputMode={mode} value={values[f.key] || ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}
        placeholder={mode === 'tel' ? '98765 43210' : f.fallback} style={A.input} />
    </Field>
  );

  return (
    <div style={{ maxWidth: 560, ...A.stack(16) }}>
      <section style={{ ...ui.card, ...A.stack(16) }}>
        <SectionHeader title="Support contact" subtitle="Shown to parents and hosts wherever the app offers help." />
        {FIELDS.map(f => input(f, 'tel'))}
        {message && <Notice tone={message.error ? 'danger' : 'success'} icon={message.error ? 'alert' : 'check'}>{message.text}</Notice>}
        <button onClick={save} disabled={saving} style={{ ...A.primary, alignSelf: 'flex-start', ...(saving ? { opacity: 0.6 } : null) }}>
          {saving ? 'Saving...' : 'Save'}
        </button>
      </section>

      <EmailTest />

      <section style={{ ...ui.card, ...A.stack(16) }}>
        <SectionHeader title="Referral amounts" subtitle="The new person gets their credit as a personal promo code as soon as they enter a friend code. The friend gets theirs after the new person first completed booking." />
        {REFERRAL_FIELDS.map(f => input(f, 'numeric'))}
        {refMessage && <Notice tone={refMessage.error ? 'danger' : 'success'} icon={refMessage.error ? 'alert' : 'check'}>{refMessage.text}</Notice>}
        <button onClick={saveReferral} disabled={savingRef} style={{ ...A.primary, alignSelf: 'flex-start', ...(savingRef ? { opacity: 0.6 } : null) }}>
          {savingRef ? 'Saving...' : 'Save referral amounts'}
        </button>
      </section>

      <section style={{ ...ui.card, ...A.stack(16) }}>
        <SectionHeader title="Host bonuses" subtitle="Hosts earn small bonuses for finishing their profile and for business done through Fursday. They are paid from Payouts once unlocked." />
        {BONUS_FIELDS.map(f => input(f, 'numeric'))}
        {bonusMessage && <Notice tone={bonusMessage.error ? 'danger' : 'success'} icon={bonusMessage.error ? 'alert' : 'check'}>{bonusMessage.text}</Notice>}
        <button onClick={saveBonus} disabled={savingBonus} style={{ ...A.primary, alignSelf: 'flex-start', ...(savingBonus ? { opacity: 0.6 } : null) }}>
          {savingBonus ? 'Saving...' : 'Save host bonus rules'}
        </button>
      </section>
    </div>
  );
}
