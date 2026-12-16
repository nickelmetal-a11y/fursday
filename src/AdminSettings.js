import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { ui } from './theme';
import { A, Field, Notice, SectionHeader, Skeleton } from './AdminUI';
import { sendTestEmail } from './notificationService';
import { gatewayCheck, checkPayment } from './paymentsClient';
import { onlinePaymentsOn } from './onlinePayments';
import { markupOn, resetServiceFeeModel } from './serviceFee';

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
// Read when an admin makes a host a Founding Host (migration 052). The rate and end date are copied onto the host then.
const FOUNDING_FIELDS = [
  { key: 'founding_tier1_slots', label: 'Batch 1: number of hosts', help: 'The first hosts you make Founding Hosts.', fallback: '10', min: 0, max: 100 },
  { key: 'founding_tier1_pct', label: 'Batch 1: commission (%)', help: 'Whole number from 0 to 15.', fallback: '0', min: 0, max: 15 },
  { key: 'founding_tier1_months', label: 'Batch 1: months', help: 'Counted from the day you grant it. 1 to 24.', fallback: '3', min: 1, max: 24 },
  { key: 'founding_tier2_slots', label: 'Batch 2: number of hosts', help: 'The next hosts, once batch 1 is full.', fallback: '10', min: 0, max: 100 },
  { key: 'founding_tier2_pct', label: 'Batch 2: commission (%)', help: 'Whole number from 0 to 15.', fallback: '5', min: 0, max: 15 },
  { key: 'founding_tier2_months', label: 'Batch 2: months', help: 'Counted from the day you grant it. 1 to 24.', fallback: '3', min: 1, max: 24 },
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

const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };

function GatewayCheck() {
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState(null);
  const [problem, setProblem] = useState(null);
  const [recovered, setRecovered] = useState(null);
  const run = async () => {
    setBusy(true); setProblem(null); setRecovered(null);
    try { setInfo(await gatewayCheck()); }
    catch (e) { setInfo(null); setProblem('Could not reach the payments server: ' + e.message); }
    setBusy(false);
  };
  const recover = async () => {
    setBusy(true); setProblem(null);
    let found = 0, failed = 0;
    for (const b of info?.waiting || []) {
      try { const r = await checkPayment(b.id); if (r?.recorded) found += 1; } catch { failed += 1; }
    }
    setRecovered({ found, failed });
    try { setInfo(await gatewayCheck()); } catch { /* keep the old picture */ }
    setBusy(false);
  };
  const webhook = !info ? null
    : !info.webhook_secret_set ? ['danger', 'The webhook secret (RAZORPAY_WEBHOOK_SECRET) is not set in Vercel.']
    : info.last_webhook_ok_at ? ['success', 'Razorpay\'s last signed message reached us on ' + when(info.last_webhook_ok_at) + '.']
    : ['warning', 'The secret is set, but no signed message from Razorpay has been seen yet. It shows here after the first payment event arrives; if payments stay unrecorded, the secret in Razorpay and in Vercel differ.'];
  const keys = !info ? null
    : !info.keys_set ? ['danger', 'No Razorpay keys are set in Vercel, so online payments are off.']
    : info.keys_accepted ? ['success', 'Razorpay accepts our keys (' + info.mode + ' mode).']
    : ['danger', 'Razorpay rejected our keys (' + info.mode + ' mode): ' + info.error + '. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Vercel (Production) from the live key in Razorpay, then redeploy.'];
  return (
    <section style={{ ...ui.card, ...A.stack(16) }}>
      <SectionHeader title="Payment connection" subtitle="Checks that Razorpay accepts our keys, that its messages reach us, and whether any payment is waiting to be recorded. No key or secret is shown." />
      {problem && <Notice tone="danger" icon="alert">{problem}</Notice>}
      {keys && <Notice tone={keys[0]} icon={keys[0] === 'success' ? 'check' : 'alert'}>{keys[1]}</Notice>}
      {webhook && <Notice tone={webhook[0]} icon={webhook[0] === 'success' ? 'check' : 'alert'}>{webhook[1]}</Notice>}
      {info && (info.waiting.length > 0
        ? <Notice tone="warning" icon="alert">{info.waiting.length + ' booking' + (info.waiting.length === 1 ? ' has' : 's have') + ' a payment page opened but no payment recorded: ' + info.waiting.map(b => (b.ref || b.id.slice(0, 6)) + ' (Rs.' + Math.round((b.amount_paise || 0) / 100) + ')').join(', ') + '. If a parent already paid, Razorpay shows it as Authorized: check them with Razorpay below. The hourly job also does this by itself once the keys work.'}</Notice>
        : <Notice tone="success" icon="check">No bookings are waiting for a payment to be recorded.</Notice>)}
      {recovered && <Notice tone={recovered.found ? 'success' : 'warning'} icon={recovered.found ? 'check' : 'alert'}>{recovered.found ? recovered.found + ' payment' + (recovered.found === 1 ? '' : 's') + ' found and recorded; the host has been told.' : 'Razorpay shows no matching payment yet.'}{recovered.failed ? ' ' + recovered.failed + ' check(s) failed.' : ''}</Notice>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button onClick={run} disabled={busy} style={{ ...A.secondary, ...(busy ? { opacity: 0.6 } : null) }}>{busy ? 'Checking...' : 'Check payment connection'}</button>
        {info?.keys_accepted && info.waiting.length > 0 && <button onClick={recover} disabled={busy} style={{ ...A.primary, ...(busy ? { opacity: 0.6 } : null) }}>Check these with Razorpay now</button>}
      </div>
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
  const [savingFounding, setSavingFounding] = useState(false);
  const [foundingMessage, setFoundingMessage] = useState(null);
  const [savingPay, setSavingPay] = useState(false);
  const [savingMarkup, setSavingMarkup] = useState(false);
  const [markupMessage, setMarkupMessage] = useState(null);
  const [payMessage, setPayMessage] = useState(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('app_settings').select('key, value');
      const v = Object.fromEntries((data || []).map(r => [r.key, r.value || '']));
      [...REFERRAL_FIELDS, ...BONUS_FIELDS, ...FOUNDING_FIELDS].forEach(f => { if (v[f.key] == null || v[f.key] === '') v[f.key] = f.fallback; });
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

  const savePayment = async (turnOn) => {
    setSavingPay(true); setPayMessage(null);
    const row = { key: 'online_payments', value: turnOn ? 'on' : 'off', updated_at: new Date().toISOString() };
    const { error } = await supabase.from('app_settings').upsert([row], { onConflict: 'key' });
    setSavingPay(false);
    if (error) { setPayMessage({ error: true, text: 'Could not save: ' + error.message }); return; }
    setValues(v => ({ ...v, online_payments: row.value }));
    setPayMessage({ error: false, text: turnOn ? 'Online payment is on. Parents see Pay buttons from the next time they open Bookings.' : 'Online payment is off. Parents see "pay your host directly" from the next time they open Bookings.' });
  };

  const saveMarkup = async (turnOn) => {
    setSavingMarkup(true); setMarkupMessage(null);
    const row = { key: 'markup_pricing', value: turnOn ? 'on' : 'off', updated_at: new Date().toISOString() };
    const { error } = await supabase.from('app_settings').upsert([row], { onConflict: 'key' });
    setSavingMarkup(false);
    if (error) { setMarkupMessage({ error: true, text: 'Could not save: ' + error.message }); return; }
    resetServiceFeeModel();
    setValues(v => ({ ...v, markup_pricing: row.value }));
    setMarkupMessage({ error: false, text: turnOn ? 'Markup pricing is on. New bookings add the service fee on top of the host price.' : 'Markup pricing is off. New bookings take the commission out of the host price.' });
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

  const saveFounding = async () => {
    const rows = [];
    for (const f of FOUNDING_FIELDS) {
      const raw = String(values[f.key] ?? '').trim();
      const n = /^\d+$/.test(raw) ? parseInt(raw, 10) : -1;
      if (n < f.min || n > f.max) { setFoundingMessage({ error: true, text: f.label + ' must be a whole number from ' + f.min + ' to ' + f.max + '.' }); return; }
      rows.push({ key: f.key, value: String(n), updated_at: new Date().toISOString() });
    }
    setSavingFounding(true); setFoundingMessage(null);
    const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
    setSavingFounding(false);
    if (error) { setFoundingMessage({ error: true, text: 'Could not save: ' + error.message }); return; }
    setValues(v => ({ ...v, ...Object.fromEntries(rows.map(r => [r.key, r.value])) }));
    setFoundingMessage({ error: false, text: 'Saved. Hosts you make Founding from now on get these terms; hosts already granted keep their own rate and end date.' });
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

      <section style={{ ...ui.card, ...A.stack(16) }}>
        <SectionHeader title="Online payment" subtitle={'Currently ' + (onlinePaymentsOn(values.online_payments) ? 'on: accepted bookings show a Pay button.' : 'off: accepted bookings tell the parent to pay the host directly (UPI or cash), and no Pay button shows.') + ' Turn it on only after a payment gateway is live, or to test checkout with a test account.'} />
        {payMessage && <Notice tone={payMessage.error ? 'danger' : 'success'} icon={payMessage.error ? 'alert' : 'check'}>{payMessage.text}</Notice>}
        <button onClick={() => savePayment(!onlinePaymentsOn(values.online_payments))} disabled={savingPay} style={{ ...A.primary, alignSelf: 'flex-start', ...(savingPay ? { opacity: 0.6 } : null) }}>
          {savingPay ? 'Saving...' : onlinePaymentsOn(values.online_payments) ? 'Turn online payment off' : 'Turn online payment on'}
        </button>
      </section>

      <section style={{ ...ui.card, ...A.stack(16) }}>
        <SectionHeader title="Markup pricing" subtitle={'Currently ' + (markupOn(values.markup_pricing) ? 'on: the host keeps the price they set and the parent pays it plus the Fursday service fee (15%, or the Founding rate while it lasts).' : 'off: the host price is what the parent pays and Fursday takes the commission out of it.') + ' It changes new bookings only; bookings already made keep the rule they were made under. It needs online payment, because a fee cannot be added when the parent pays the host directly. Run migration 062 first.'} />
        {markupMessage && <Notice tone={markupMessage.error ? 'danger' : 'success'} icon={markupMessage.error ? 'alert' : 'check'}>{markupMessage.text}</Notice>}
        <button onClick={() => saveMarkup(!markupOn(values.markup_pricing))} disabled={savingMarkup} style={{ ...A.primary, alignSelf: 'flex-start', ...(savingMarkup ? { opacity: 0.6 } : null) }}>
          {savingMarkup ? 'Saving...' : markupOn(values.markup_pricing) ? 'Turn markup pricing off' : 'Turn markup pricing on'}
        </button>
      </section>

      <GatewayCheck />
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

      <section style={{ ...ui.card, ...A.stack(16) }}>
        <SectionHeader title="Founding Hosts" subtitle="Early hosts pay less commission for a few months, then the standard 15%. Make Founding is a button on each host in Hosts; it picks the first batch with a free slot." />
        {FOUNDING_FIELDS.map(f => input(f, 'numeric'))}
        {foundingMessage && <Notice tone={foundingMessage.error ? 'danger' : 'success'} icon={foundingMessage.error ? 'alert' : 'check'}>{foundingMessage.text}</Notice>}
        <button onClick={saveFounding} disabled={savingFounding} style={{ ...A.primary, alignSelf: 'flex-start', ...(savingFounding ? { opacity: 0.6 } : null) }}>
          {savingFounding ? 'Saving...' : 'Save Founding Host terms'}
        </button>
      </section>
    </div>
  );
}
