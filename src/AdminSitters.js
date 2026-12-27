import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';
import { sitterScorecard } from './adminInsights';
import { foundingConfig, foundingEnded, foundingPlan, foundingSummary, nextFoundingTier } from './foundingTiers';
import { logSitterApproved, logSitterRejected, logSitterSuspended, logSitterNeedsChanges, logTopSitterToggled, logHostVerified, logHomePhotosReviewed } from './auditService';
import VerifiedTick from './ui/VerifiedTick';
import KycReview from './AdminKyc';
import { SuspendDialog, useAccountDelete } from './AdminAccountActions';
import { cancelForFursday } from './AdminBookings';
import { commissionText, hostStats, hostType } from './adminDirectory';
import { hostChecklist, missingRequired, missingAll, requestText } from './hostChecklist';
import { idOnFile, idText } from './hostId';
import {
  A, Badge, StatusBadge, EmptyState, DataTable, SearchBox, Toolbar, usePaged, LoadMore, Drawer, Facts, Notice,
  SectionHeader, KpiTile, rsPaise, fmtDate, fmtDateTime, serviceLabel, humanize, updateById
} from './AdminUI';

// users.phone_verified_at for each sitter's account (migration 038). Before
// 038 the column is missing, so every phone reads as not verified, which is true.
export function usePhoneVerified(sitters) {
  const [map, setMap] = useState({});
  const ids = sitters.map(s => s.user_id).filter(Boolean).sort().join(',');
  useEffect(() => {
    if (!ids) return undefined;
    let live = true;
    (async () => {
      try {
        const { data, error } = await supabase.from('users').select('id, phone_verified_at').in('id', ids.split(','));
        if (live && !error) setMap(Object.fromEntries((data || []).map(u => [u.id, u.phone_verified_at || null])));
      } catch { /* keep "not verified" */ }
    })();
    return () => { live = false; };
  }, [ids]);
  return (s) => s.users?.phone_verified_at || map[s.user_id] || null;
}

const loadFoundingConfig = async () => {
  try {
    const { data } = await supabase.from('app_settings').select('key, value');
    return foundingConfig((data || []).filter(r => String(r.key).startsWith('founding_')));
  } catch { return foundingConfig([]); }
};

function useFoundingConfig() {
  const [config, setConfig] = useState(() => foundingConfig([]));
  useEffect(() => {
    let live = true;
    loadFoundingConfig().then(c => { if (live) setConfig(c); });
    return () => { live = false; };
  }, []);
  return config;
}

const foundingBadgeText = (s) => {
  if (!s.founding_until) return 'Founding (0% commission)';
  return foundingEnded(s) ? 'Founding ended ' + fmtDate(s.founding_until) : 'Founding (' + Number(s.founding_pct ?? 0) + '% until ' + fmtDate(s.founding_until) + ')';
};

const PhoneBadge = ({ verifiedAt }) => (verifiedAt
  ? <Badge tone="success" icon="check">Phone verified</Badge>
  : <Badge tone="warning" icon="alert">Phone not verified</Badge>);

const daysSince = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));

const notifyUser = async (fn) => {
  try { await fn(await import('./notificationService')); } catch (e) { console.error('Notification failed:', e); }
};

// Everything an admin can do to a sitter. Each action writes the change,
// logs it to admin_audit_logs, tells the sitter, then refreshes the panel.
const saveHost = (id, patch) => updateById('sitter_profiles', id, patch);

export function makeSitterActions({ sitters, showMsg, reload }) {
  const currentAdmin = async () => (await supabase.auth.getUser()).data.user;
  const sitterUser = async (id, cols = 'users(id)') => (await supabase.from('sitter_profiles').select(cols).eq('id', id).single()).data;

  const approve = async (id) => {
    const user = await currentAdmin();
    const host = sitters.find(s => s.id === id);
    const missing = host ? missingRequired(hostChecklist(host, null)) : [];
    if (missing.length) { showMsg('Cannot approve yet. Missing: ' + missing.map(i => i.label).join(', ') + '. Use "Request missing items" to ask the host.', 'error'); return; }
    const now = new Date().toISOString();
    let { error } = await saveHost(id, { status: 'active', approved_at: now });
    // Before migration 032 approved_at doesn't exist yet; approve without it.
    if (error && /approved_at|column/i.test(error.message || '')) {
      ({ error } = await saveHost(id, { status: 'active' }));
    }
    if (error) { showMsg('Could not approve: ' + error.message, 'error'); return; }
    if (user) await logSitterApproved(user.id, id);
    const data = await sitterUser(id, 'users(id, name)');
    if (data?.users) await notifyUser(n => n.createNotification(data.users.id, 'sitter_approved', 'You are live on Fursday', 'Pet parents can now find and book you. We emailed you the essentials: earnings, payouts and how each job works.'));
    showMsg('Host approved ✓');
    reload();
  };

  const requestChanges = async (id, suggested = '') => {
    const notes = window.prompt('What does this host need to fix before re-review?', suggested);
    if (!notes) return;
    const user = await currentAdmin();
    const { error } = await saveHost(id, { status: 'needs_changes', review_notes: notes });
    if (error) { showMsg('Could not update: ' + error.message, 'error'); return; }
    if (user) await logSitterNeedsChanges(user.id, id, notes);
    const data = await sitterUser(id);
    if (data?.users) await notifyUser(n => n.createNotification(data.users.id, 'sitter_needs_changes', '⚠️ Changes needed on your profile', notes));
    showMsg('Sent back for changes');
    reload();
  };

  const reject = async (id) => {
    const user = await currentAdmin();
    const { error } = await saveHost(id, { status: 'rejected' });
    if (error) { showMsg('Could not reject: ' + error.message, 'error'); return; }
    if (user) await logSitterRejected(user.id, id);
    const data = await sitterUser(id);
    if (data?.users) {
      const { data: contact } = await supabase.rpc('get_user_contact', { target_id: data.users.id });
      await notifyUser(n => n.notifySitterRejected(data.users.id, contact?.[0]?.email, 'Application did not meet our standards. Please reapply with improvements.'));
    }
    showMsg('Host rejected');
    reload();
  };

  // Suspend: the host is told why, and their upcoming bookings in `cancel`
  // are cancelled with a full refund (parents are not told the reason).
  const suspend = async (id, { reason, cancel = [] }) => {
    const user = await currentAdmin();
    const { error } = await saveHost(id, { status: 'suspended', review_notes: reason });
    if (error) { showMsg('Could not suspend: ' + error.message, 'error'); return; }
    if (user) await logSitterSuspended(user.id, id, true, reason);
    const data = await sitterUser(id);
    const hostUserId = data?.users?.id;
    if (hostUserId) await notifyUser(n => n.notifySitterSuspended(hostUserId, null, null, 'Your host account is suspended: ' + reason + ' Contact support@fursday.in if you have questions.'));
    const failed = [];
    for (const b of cancel) {
      const r = await cancelForFursday(b, 'Your host is no longer available on Fursday.', hostUserId);
      if (r.error) failed.push(b.booking_ref + ' (' + r.error.message + ')');
    }
    const cancelled = cancel.length - failed.length;
    showMsg(failed.length ? 'Host suspended, but these bookings could not be cancelled: ' + failed.join(', ') + '. Cancel or move them in Bookings.'
      : 'Host suspended' + (cancelled ? ' · ' + cancelled + ' upcoming ' + (cancelled === 1 ? 'booking' : 'bookings') + ' cancelled with a full refund' : ''), failed.length ? 'error' : undefined);
    reload();
  };

  const reinstate = async (id) => {
    const user = await currentAdmin();
    const { error } = await saveHost(id, { status: 'active', review_notes: null });
    if (error) { showMsg('Could not reinstate: ' + error.message, 'error'); return; }
    if (user) await logSitterSuspended(user.id, id, false);
    const data = await sitterUser(id);
    if (data?.users) await notifyUser(n => n.createNotification(data.users.id, 'sitter_reinstated', 'Your host account is active again', 'You can take bookings on Fursday again. Welcome back.'));
    showMsg('Host reinstated ✓');
    reload();
  };

  const toggleTop = async (id, current) => {
    const user = await currentAdmin();
    const { error } = await saveHost(id, { is_top_sitter: !current });
    if (error) { showMsg('Could not update: ' + error.message, 'error'); return; }
    if (user) await logTopSitterToggled(user.id, id, !current);
    if (!current) {
      const data = await sitterUser(id);
      if (data?.users) {
        const { data: contact } = await supabase.rpc('get_user_contact', { target_id: data.users.id });
        await notifyUser(n => n.notifyTopSitterAwarded(data.users.id, contact?.[0]?.email, contact?.[0]?.phone));
      }
    }
    showMsg(current ? 'Top Host badge removed' : 'Top Host badge awarded');
    reload();
  };

  // The blue tick means a Fursday team member met the host or saw the home in person.
  // Only the date is kept on the public profile; who gave it and what was checked go to the audit log.
  const toggleVerified = async (id, current) => {
    const note = (window.prompt(current
      ? 'Why is the Fursday Verified tick being removed? (this is kept in the admin history)'
      : 'What did you visit and check? For example: "Met Priya at her home in Sector 50, saw the balcony and the fenced area" (kept in the admin history, not shown to parents)') || '').trim();
    if (note.length < 10) { if (note) showMsg('Please write at least 10 characters so the history is useful.', 'error'); return; }
    const user = await currentAdmin();
    const { error } = await saveHost(id, { fursday_verified_at: current ? null : new Date().toISOString() });
    if (error) { showMsg(/fursday_verified_at/.test(error.message || '') ? 'Run migration 063 (Fursday Verified) first, then try again.' : 'Could not update: ' + error.message, 'error'); return; }
    if (user) await logHostVerified(user.id, id, !current, note);
    if (!current) {
      const data = await sitterUser(id);
      if (data?.users) await notifyUser(n => n.createNotification(data.users.id, 'host_verified', 'You are Fursday Verified', 'A Fursday team member has confirmed your details in person. A blue tick now shows next to your name for pet parents.'));
    }
    showMsg(current ? 'Fursday Verified tick removed' : 'Fursday Verified tick given ✓');
    reload();
  };

  // Boarding hosts: the team has looked at the photos of the home. Only the date is public.
  const toggleHomePhotos = async (id, current) => {
    const note = (window.prompt(current
      ? 'Why is the home photos check being removed? (kept in the admin history)'
      : 'What did you check in the home photos? For example: "6 clear photos, balcony is fenced, matches the description" (kept in the admin history)') || '').trim();
    if (note.length < 10) { if (note) showMsg('Please write at least 10 characters so the history is useful.', 'error'); return; }
    const user = await currentAdmin();
    const { error } = await saveHost(id, { home_photos_reviewed_at: current ? null : new Date().toISOString() });
    if (error) { showMsg(/home_photos_reviewed_at/.test(error.message || '') ? 'Run migration 067 (Checked by Fursday) first, then try again.' : 'Could not update: ' + error.message, 'error'); return; }
    if (user) await logHomePhotosReviewed(user.id, id, !current, note);
    showMsg(current ? 'Home photos check removed' : 'Home photos marked as reviewed ✓');
    reload();
  };

  // Granting picks the first batch with a free slot and copies its rate and end date onto the host.
  const toggleFounding = async (id, current) => {
    let patch = { is_founding_sitter: false, founding_tier: null, founding_pct: null, founding_until: null };
    let plan = null;
    if (!current) {
      const cfg = await loadFoundingConfig();
      const tier = nextFoundingTier(sitters, cfg);
      if (!tier) { showMsg('Both Founding batches are full. Raise the slots in Settings, or remove the perk from a host first.', 'error'); return; }
      plan = foundingPlan(tier, cfg);
      patch = { is_founding_sitter: true, ...plan };
    }
    const { error } = await saveHost(id, patch);
    if (error) { showMsg(/founding_(tier|pct|until)/.test(error.message || '') ? 'Run migration 052 (Founding tiers) first, then try again.' : 'Could not update: ' + error.message, 'error'); return; }
    if (plan) {
      const data = await sitterUser(id);
      if (data?.users) await notifyUser(n => n.createNotification(data.users.id, 'founding_granted', 'You are a Founding Host', 'Fursday\'s fee on your bookings is ' + plan.founding_pct + '% until ' + fmtDate(plan.founding_until) + '. After that the standard 15% applies.'));
    }
    showMsg(current ? 'Founding Host perk removed' : 'Founding Host granted (batch ' + plan.founding_tier + '): ' + plan.founding_pct + '% commission until ' + fmtDate(plan.founding_until));
    reload();
  };

  return { approve, requestChanges, reject, suspend, reinstate, toggleTop, toggleFounding, toggleVerified, toggleHomePhotos, showMsg, reload };
}

const Avatar = ({ sitter, size = 48 }) => (sitter.profile_photo_url
  ? <img src={sitter.profile_photo_url} alt={'Photo of ' + (sitter.users?.name || 'host')} style={{ width: size, height: size, borderRadius: radius.md, objectFit: 'cover', flexShrink: 0 }} />
  : <div style={{ ...ui.iconTile, width: size, height: size }}><Icon name="user" /></div>);

const chipStyle = (tone) => ({ ...ui.badge(tone), fontSize: font.sm, padding: '5px 10px', borderRadius: radius.sm });

const isReady = (s) => missingRequired(hostChecklist(s, null)).length === 0;

// Every checklist item as a tick or cross, with a button that sends the host
// one message listing exactly what is missing.
function ChecklistPanel({ sitter: s, phoneVerifiedAt, actions }) {
  const items = hostChecklist(s, phoneVerifiedAt);
  const gaps = missingAll(items);
  const required = missingRequired(items);
  return (
    <div style={{ background: color.bg, borderRadius: radius.md, padding: '10px 12px' }}>
      <div style={{ fontSize: font.sm, fontWeight: 700, marginBottom: 6 }}>
        Checklist: {items.length - gaps.length} of {items.length} done{required.length ? ' · ' + required.length + ' required missing' : ''}
      </div>
      <div style={A.row(6)}>
        {items.map(i => (
          <span key={i.id} style={chipStyle(i.done ? 'success' : i.required ? 'danger' : 'warning')}>
            <Icon name={i.done ? 'check' : 'alert'} size={13} /> {i.label}{i.required ? '' : ' (optional)'}
          </span>
        ))}
      </div>
      {s.user_id && (
        <div style={{ marginTop: 10 }}>
          <KycReview sitter={s} onDecided={(approved, cleaned) => { actions.showMsg(approved ? 'KYC approved. The host is told.' : 'KYC sent back to the host.' + (cleaned ? '' : ' Delete the photos by hand.'), cleaned ? 'success' : 'error'); actions.reload(); }} />
        </div>
      )}
      {gaps.length > 0 && (
        <button onClick={() => actions.requestChanges(s.id, requestText(items))} style={{ ...A.small, marginTop: 10 }}>Request missing items</button>
      )}
    </div>
  );
}

// ── Pending review queue ─────────────────────────────────────────────────────
export function PendingQueue({ sitters, actions }) {
  const pending = sitters.filter(s => s.status === 'pending').sort((a, b) => (a.created_at > b.created_at ? 1 : -1));
  const phoneVerifiedAt = usePhoneVerified(pending);
  if (pending.length === 0) return <EmptyState icon="check" title="No pending applications" text="New host applications appear here for review." />;
  return (
    <div style={A.stack(12)}>
      {pending.map(s => {
        const waiting = s.created_at ? daysSince(s.created_at) : 0;
        return (
          <article key={s.id} style={{ ...ui.card, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <Avatar sitter={s} size={64} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: font.lg, fontWeight: 700 }}>{s.users?.name || 'Unknown'}</div>
                <div style={A.muted}>{[s.users?.phone, s.cities?.name].filter(Boolean).join(' · ')}</div>
                {s.users?.email && <div style={A.muted}>{s.users.email}</div>}
              </div>
              <div style={{ ...A.stack(4), alignItems: 'flex-end' }}>
                <StatusBadge status={s.status} />
                {phoneVerifiedAt(s) && <PhoneBadge verifiedAt={phoneVerifiedAt(s)} />}
                {waiting >= 2 && <Badge tone="danger" icon="clock">Waiting {waiting} days</Badge>}
              </div>
            </div>
            <div style={A.row(6)}>
              {idOnFile(s) && <span style={chipStyle('info')}><Icon name="shield" size={14} /> ID: {idText(s)}</span>}
              {s.upi_id && <span style={chipStyle('success')}><Icon name="wallet" size={14} /> UPI: {s.upi_id}</span>}
            </div>
            <ChecklistPanel sitter={s} phoneVerifiedAt={phoneVerifiedAt(s)} actions={actions} />
            {s.bio && <div style={{ fontSize: font.md, color: color.text, lineHeight: 1.6, padding: '10px 12px', background: color.bg, borderRadius: radius.md }}>{s.bio}</div>}
            {s.sitter_services?.length > 0 && (
              <div style={A.row(6)}>
                {s.sitter_services.map((sv, i) => <Badge key={i} tone="navy">{serviceLabel(sv.service_type)} · {rsPaise(sv.price_paise)}</Badge>)}
              </div>
            )}
            {(s.base_area || s.base_pincode) && <div style={A.muted}>Works from {[s.base_area, s.base_pincode].filter(Boolean).join(' ')} · up to {s.service_radius_km || 5} km</div>}
            <div style={{ fontSize: font.sm, color: color.faint }}>Applied: {new Date(s.created_at).toLocaleDateString('en-IN')}</div>
            <div style={A.row(8)}>
              <button onClick={() => actions.approve(s.id)} disabled={!isReady(s)} title={isReady(s) ? '' : 'Required checklist items are missing'}
                style={{ ...A.primary, flex: 2, minWidth: 140, ...(isReady(s) ? null : A.disabled) }}>
                <Icon name="check" size={18} />Approve
              </button>
              <button onClick={() => actions.requestChanges(s.id)} style={{ ...A.secondary, flex: 1, minWidth: 130 }}>Needs changes</button>
              <button onClick={() => actions.reject(s.id)} style={{ ...A.danger, flex: 1, minWidth: 100 }}>Reject</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

const STATUS_OPTIONS = ['all', 'active', 'pending', 'needs_changes', 'suspended', 'rejected', 'draft'];

// ── Sitter directory ─────────────────────────────────────────────────────────
export default function SitterDirectory({ sitters, bookings, actions, onMessage }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [city, setCity] = useState('all');
  const [details, setDetails] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [suspending, setSuspending] = useState(null);
  const [suspendBusy, setSuspendBusy] = useState(false);
  const deleter = useAccountDelete({ onMessage: (text, isError) => { if (text) actions.showMsg(text, isError ? 'error' : undefined); }, onDone: () => { setOpenId(null); actions.reload(); } });
  const suspendOrReinstate = (s) => (s.status === 'suspended' ? actions.reinstate(s.id) : setSuspending(s));
  const askDelete = (s) => deleter.start([{ id: s.user_id, name: s.users?.name }], 'Delete ' + (s.users?.name || 'this host') + '?');
  const confirmSuspend = async (opts) => {
    setSuspendBusy(true);
    await actions.suspend(suspending.id, opts);
    setSuspendBusy(false); setSuspending(null);
  };

  const foundingCfg = useFoundingConfig();
  const foundingOpen = nextFoundingTier(sitters, foundingCfg) != null;
  const cities = useMemo(() => [...new Set(sitters.map(s => s.cities?.name).filter(Boolean))].sort(), [sitters]);
  const cards = useMemo(() => Object.fromEntries(sitters.map(s => [s.id, sitterScorecard(s, bookings)])), [sitters, bookings]);

  const q = query.trim().toLowerCase();
  const filtered = sitters.filter(s => {
    if (status !== 'all' && s.status !== status) return false;
    if (city !== 'all' && s.cities?.name !== city) return false;
    if (details === 'incomplete' && isReady(s)) return false;
    return !q || [s.users?.name, s.users?.phone, s.users?.email, s.upi_id].filter(Boolean).some(v => v.toLowerCase().includes(q));
  });
  const paged = usePaged(filtered, 25, [q, status, city, details].join('|'));
  const open = sitters.find(s => s.id === openId) || null;
  const phoneVerifiedAt = usePhoneVerified(sitters);
  const stats = useMemo(() => Object.fromEntries(sitters.map(s => [s.id, hostStats(s, bookings)])), [sitters, bookings]);
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const tick = (ok) => (ok ? '✓' : '✗');
  const check = (ok, label) => <span style={{ color: ok ? color.success : color.warning, fontWeight: 600, whiteSpace: 'nowrap' }}>{label} {tick(ok)}</span>;
  const servicesText = (s) => (s.sitter_services || []).filter(sv => sv.is_active !== false).map(sv => serviceLabel(sv.service_type) + ' ' + rsPaise(sv.price_paise)).join(' · ');

  const columns = [
    { key: 'name', label: 'Host', render: s => (
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 180 }}>
        <Avatar sitter={s} size={36} />
        <div style={{ minWidth: 0 }}>
          <div style={A.row(6)}>
            <button onClick={stop(() => setOpenId(s.id))} style={{ background: 'none', border: 'none', padding: 0, fontSize: font.md, fontWeight: 600, color: color.navy, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>{s.users?.name || 'Unknown'}</button>
            {s.fursday_verified_at && <VerifiedTick size={16} />}
            {s.is_top_sitter && <Badge tone="saffron" icon="star">Top</Badge>}
            {s.is_founding_sitter && <Badge tone="navy" icon="award">Founding</Badge>}
            {!isReady(s) && <Badge tone="danger" icon="alert">{missingRequired(hostChecklist(s, null)).length} missing</Badge>}
          </div>
          <div style={{ ...A.muted, fontSize: font.xs }}>{s.users?.phone || 'No phone'}</div>
        </div>
      </div>
    ) },
    { key: 'type', label: 'Type and area', render: s => (
      <div style={{ minWidth: 130 }}>
        <div style={{ fontWeight: 600 }}>{hostType(s)}</div>
        <div style={{ ...A.muted, fontSize: font.xs }}>{[s.cities?.name, s.base_area].filter(Boolean).join(' · ') || '—'}</div>
      </div>
    ), nowrap: true },
    { key: 'status', label: 'Status', render: s => <span style={A.row(4)}><StatusBadge status={s.status} />{s.is_paused && <Badge tone="warning" icon="pause">Paused by host</Badge>}</span> },
    { key: 'checks', label: 'Checks', render: s => (
      <div style={A.stack(2)}>
        {check(!!phoneVerifiedAt(s), 'Phone')}
        {check(!!s.aadhaar_verified, 'KYC')}
        {check(!!s.upi_id, 'UPI')}
      </div>
    ) },
    { key: 'services', label: 'Services and prices', render: s => <div style={{ minWidth: 150, fontSize: font.sm }}>{servicesText(s) || <span style={A.muted}>None priced</span>}</div> },
    { key: 'earned', label: 'Earned', align: 'right', nowrap: true, render: s => (stats[s.id].earnedPaise ? rsPaise(stats[s.id].earnedPaise) : '—') },
    { key: 'commission', label: 'Commission', nowrap: true, render: s => commissionText(s, fmtDate) },
    { key: 'open', label: 'Open requests', align: 'right', render: s => stats[s.id].open || '—' },
    { key: 'lastJob', label: 'Last job', nowrap: true, render: s => (stats[s.id].lastJob ? fmtDate(stats[s.id].lastJob) : '—') },
    { key: 'joined', label: 'Joined', nowrap: true, render: s => fmtDate(s.created_at) },
    { key: 'done', label: 'Done', align: 'right', render: s => cards[s.id].completed },
    { key: 'rating', label: 'Rating', align: 'right', nowrap: true, render: s => (cards[s.id].rating ? cards[s.id].rating.toFixed(1) + ' (' + cards[s.id].reviews + ')' : '—') },
    { key: 'accepts', label: 'Accepts', align: 'right', render: s => (cards[s.id].acceptanceRate == null ? '—' : cards[s.id].acceptanceRate + '%') },
    { key: 'cancels', label: 'Cancels', align: 'right', render: s => cards[s.id].cancelRate + '%' },
    { key: 'flags', label: 'Flags', render: s => (cards[s.id].flags.length
      ? <div style={A.stack(4)}>{cards[s.id].flags.map(f => <Badge key={f} tone="danger" icon="alert">{f}</Badge>)}</div>
      : <span style={A.muted}>—</span>) },
    { key: 'actions', label: 'Actions', render: s => (
      <div style={{ ...A.row(6), flexWrap: 'nowrap' }}>
        {(s.status === 'pending' || s.status === 'needs_changes') && (
          <button onClick={stop(() => actions.approve(s.id))} disabled={!isReady(s)} title={isReady(s) ? '' : 'Required checklist items are missing'}
            style={{ ...A.smallPrimary, ...(isReady(s) ? null : A.disabled) }}><Icon name="check" size={14} />Approve</button>
        )}
        {s.status === 'pending' && <button onClick={stop(() => actions.requestChanges(s.id))} style={A.small}>Needs changes</button>}
        {(s.status === 'active' || s.status === 'suspended') && (
          <button onClick={stop(() => suspendOrReinstate(s))} style={s.status === 'suspended' ? A.small : A.smallDanger}>
            <Icon name={s.status === 'suspended' ? 'play' : 'pause'} size={14} />{s.status === 'suspended' ? 'Reinstate' : 'Suspend'}
          </button>
        )}
        <button onClick={stop(() => setOpenId(s.id))} style={A.small} aria-label={'Open ' + (s.users?.name || 'host')}>View</button>
        {onMessage && <button onClick={stop(() => onMessage({ id: s.user_id, name: s.users?.name }))} style={A.small} aria-label={'Message ' + (s.users?.name || 'host')}><Icon name="send" size={14} />Message</button>}
        <button onClick={stop(() => askDelete(s))} style={A.smallDanger} aria-label={'Delete ' + (s.users?.name || 'host')}>Delete</button>
      </div>
    ) },
  ];

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <Notice tone={foundingOpen ? 'saffron' : 'danger'} icon="award">
          Founding Hosts. {foundingSummary(foundingCfg, sitters)}{foundingOpen ? '' : ' — all batches full'}
        </Notice>
      </div>
      <Toolbar>
        <SearchBox label="Search hosts" value={query} onChange={setQuery} placeholder="Search name, phone, email or UPI" />
        <select aria-label="Filter hosts by status" value={status} onChange={e => setStatus(e.target.value)} style={A.select}>
          {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s === 'all' ? 'All statuses' : humanize(s)}</option>)}
        </select>
        <select aria-label="Filter hosts by details" value={details} onChange={e => setDetails(e.target.value)} style={A.select}>
          <option value="all">All details</option>
          <option value="incomplete">Missing required details</option>
        </select>
        <select aria-label="Filter hosts by city" value={city} onChange={e => setCity(e.target.value)} style={A.select}>
          <option value="all">All cities</option>
          {cities.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </Toolbar>
      {filtered.length === 0
        ? <EmptyState icon="users" title="No hosts match" text="Try a different search, status or city." />
        : <>
          <DataTable label="Hosts" columns={columns} rows={paged.visible} onRowClick={s => setOpenId(s.id)} />
          <LoadMore paged={paged} total={filtered.length} />
        </>}
      {open && <SitterDrawer sitter={open} phoneVerifiedAt={phoneVerifiedAt(open)} scorecard={cards[open.id]} bookings={bookings} actions={actions} foundingFull={!foundingOpen}
        onSuspendOrReinstate={() => suspendOrReinstate(open)} onDelete={() => askDelete(open)} onClose={() => setOpenId(null)}
        stats={stats[open.id]} onMessage={onMessage && (() => onMessage({ id: open.user_id, name: open.users?.name }))} />}
      {suspending && <SuspendDialog host={suspending} bookings={bookings} busy={suspendBusy} onCancel={() => setSuspending(null)} onConfirm={confirmSuspend} />}
      {deleter.dialog}
    </div>
  );
}

const AUDIT_LABELS = { approve_sitter: 'Approved', reject_sitter: 'Rejected', suspend_sitter: 'Suspended', reinstate_sitter: 'Reinstated', toggle_top_sitter: 'Top Host badge changed', grant_fursday_verified: 'Fursday Verified given', remove_fursday_verified: 'Fursday Verified removed', review_home_photos: 'Home photos reviewed', remove_home_photos_review: 'Home photos check removed', request_sitter_changes: 'Sent back for changes' };

function SitterDrawer({ sitter: s, phoneVerifiedAt, scorecard: sc, stats, bookings, actions, foundingFull, onSuspendOrReinstate, onDelete, onMessage, onClose }) {
  const [history, setHistory] = useState(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await supabase.from('admin_audit_logs').select('*').eq('resource_id', s.id).order('created_at', { ascending: false }).limit(20);
      if (live) setHistory(data || []);
    })();
    return () => { live = false; };
  }, [s.id, s.status, s.is_top_sitter, s.is_founding_sitter, s.fursday_verified_at]);

  const recent = bookings.filter(b => b.sitter_id === s.id).slice(0, 5);
  const services = (s.sitter_services || []).filter(sv => sv.is_active !== false);

  return (
    <Drawer title={s.users?.name || 'Host'} subtitle={[s.cities?.name, 'Joined ' + fmtDate(s.created_at)].filter(Boolean).join(' · ')} onClose={onClose}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Avatar sitter={s} size={72} />
        <div style={A.stack(6)}>
          <div style={A.row(6)}>
            <StatusBadge status={s.status} />
            {s.is_paused && <Badge tone="warning" icon="pause">Paused by host</Badge>}
            {s.is_top_sitter && <Badge tone="saffron" icon="star">Top Host</Badge>}
            {s.is_founding_sitter && <Badge tone="navy" icon="award">{foundingBadgeText(s)}</Badge>}
            {s.aadhaar_verified && <Badge tone="success" icon="shield">KYC verified</Badge>}
            {s.fursday_verified_at && <Badge tone="navy" icon="check">Fursday Verified {fmtDate(s.fursday_verified_at)}</Badge>}
            {s.home_photos_reviewed_at && <Badge tone="success" icon="home">Home photos reviewed {fmtDate(s.home_photos_reviewed_at)}</Badge>}
            <PhoneBadge verifiedAt={phoneVerifiedAt} />
          </div>
          {s.headline && <div style={{ fontSize: font.md, color: color.text }}>{s.headline}</div>}
        </div>
      </div>

      <div style={A.row(8)}>
        {(s.status === 'pending' || s.status === 'needs_changes') && (
          <button onClick={() => actions.approve(s.id)} disabled={!isReady(s)} style={{ ...A.smallPrimary, ...(isReady(s) ? null : A.disabled) }}><Icon name="check" size={14} />Approve</button>
        )}
        {s.status === 'pending' && <button onClick={() => actions.requestChanges(s.id)} style={A.small}>Needs changes</button>}
        {(s.status === 'active' || s.status === 'suspended') && (
          <button onClick={onSuspendOrReinstate} style={s.status === 'suspended' ? A.small : A.smallDanger}>
            <Icon name={s.status === 'suspended' ? 'play' : 'pause'} size={14} />{s.status === 'suspended' ? 'Reinstate' : 'Suspend'}
          </button>
        )}
        <button onClick={() => actions.toggleFounding(s.id, s.is_founding_sitter)} disabled={!s.is_founding_sitter && foundingFull}
          style={{ ...A.small, ...(!s.is_founding_sitter && foundingFull ? A.disabled : null) }}>
          <Icon name="award" size={14} />{s.is_founding_sitter ? 'Remove Founding' : 'Make Founding Host'}
        </button>
        <button onClick={() => actions.toggleTop(s.id, s.is_top_sitter)} style={A.small}>
          <Icon name="star" size={14} />{s.is_top_sitter ? 'Remove Top Badge' : 'Give Top Badge'}
        </button>
        {s.status === 'active' && (
          <button onClick={() => actions.toggleVerified(s.id, !!s.fursday_verified_at)} style={A.small}>
            <Icon name="check" size={14} />{s.fursday_verified_at ? 'Remove Fursday Verified' : 'Give Fursday Verified'}
          </button>
        )}
        {s.status === 'active' && (s.provider_type === 'boarding' || s.provider_type === 'both') && (
          <button onClick={() => actions.toggleHomePhotos(s.id, !!s.home_photos_reviewed_at)} style={A.small}>
            <Icon name="home" size={14} />{s.home_photos_reviewed_at ? 'Remove home photos check' : 'Mark home photos reviewed'}
          </button>
        )}
        {onMessage && <button onClick={onMessage} style={A.small}><Icon name="send" size={14} />Message</button>}
        <button onClick={onDelete} style={A.smallDanger}>Delete account</button>
      </div>
      {s.status === 'suspended' && s.review_notes && <Notice tone="danger" icon="pause">Suspended: {s.review_notes}</Notice>}

      <section style={ui.card}>
        <SectionHeader title="Scorecard" />
        <div style={A.grid(110)}>
          <KpiTile label="Completed" value={sc.completed} />
          <KpiTile label="Rating" value={sc.rating ? sc.rating.toFixed(1) : '—'} sub={<span style={A.muted}>{sc.reviews} reviews</span>} />
          <KpiTile label="Accepts" value={sc.acceptanceRate == null ? '—' : sc.acceptanceRate + '%'} />
          <KpiTile label="Cancels" value={sc.cancelRate + '%'} tone={sc.cancelRate >= 20 ? 'danger' : undefined} />
          <KpiTile label="Earned (net)" value={stats.earnedPaise ? rsPaise(stats.earnedPaise) : '—'} />
          <KpiTile label="Open requests" value={stats.open} />
        </div>
        {sc.flags.length > 0 && <div style={{ ...A.row(6), marginTop: 10 }}>{sc.flags.map(f => <Badge key={f} tone="danger" icon="alert">{f}</Badge>)}</div>}
      </section>

      <section style={ui.card}>
        <SectionHeader title="Profile" />
        <Facts items={[
          ['Phone', s.users?.phone || '—'], ['Phone verified', phoneVerifiedAt ? 'Yes, ' + fmtDate(phoneVerifiedAt) : 'No'],
          ['Email', s.users?.email || '—'], ['City', s.cities?.name || '—'],
          ['Host type', hostType(s)], ['Commission now', commissionText(s, fmtDate)],
          ['Approved', fmtDate(s.approved_at)], ['Last job', stats.lastJob ? fmtDate(stats.lastJob) : '—'], ['Languages', (s.languages || []).join(', ') || '—'], ['Max pets', s.max_dogs || '—'],
        ]} />
        {s.bio && <p style={{ fontSize: font.md, color: color.text, lineHeight: 1.6, margin: '12px 0 0' }}>{s.bio}</p>}
        {!phoneVerifiedAt && <div style={{ marginTop: 12 }}><Notice tone="warning" icon="alert">This phone number has not been verified by SMS code. Ask the host to verify it in Settings.</Notice></div>}
        {s.review_notes && <div style={{ marginTop: 12 }}><Notice tone="warning" icon="alert">Last review note: {s.review_notes}</Notice></div>}
      </section>

      <section style={ui.card}>
        <SectionHeader title="Checklist" subtitle="Required items must be done before approval." />
        <ChecklistPanel sitter={s} phoneVerifiedAt={phoneVerifiedAt} actions={actions} />
      </section>

      <section style={ui.card}>
        <SectionHeader title="KYC, documents and payout" subtitle="Fursday keeps the ID type and its last four characters. KYC photos are deleted once you decide." />
        <Facts items={[
          ['ID document', idText(s) || 'Not submitted'],
          ['KYC verified', s.aadhaar_verified ? 'Yes' + (s.aadhaar_verified_at ? ', ' + fmtDate(s.aadhaar_verified_at) : '') : 'No'],
          ['UPI', s.upi_id || 'Not set'],
        ]} />
      </section>

      <section style={ui.card}>
        <SectionHeader title="Services and coverage" />
        {services.length === 0 ? <div style={A.muted}>No services listed.</div> : (
          <div style={A.stack(0)}>
            {services.map((sv, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: i ? `1px solid ${color.line}` : 'none', fontSize: font.md }}>
                <span>{serviceLabel(sv.service_type)}</span><span style={{ fontWeight: 600, ...A.num }}>{rsPaise(sv.price_paise)}</span>
              </div>
            ))}
          </div>
        )}
        <div style={{ ...A.muted, marginTop: 10 }}>
          {s.base_area || s.base_pincode
            ? 'Base: ' + [s.base_area, s.base_pincode].filter(Boolean).join(' ') + ' · travels up to ' + (s.service_radius_km || 5) + ' km'
            : 'Base area not set yet' + (s.service_radius_km ? ' · radius ' + s.service_radius_km + ' km' : '')}
        </div>
      </section>

      <section style={ui.card}>
        <SectionHeader title="Recent bookings" />
        {recent.length === 0 ? <div style={A.muted}>No bookings yet.</div> : recent.map((b, i) => (
          <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '8px 0', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: font.md, fontWeight: 600 }}>{b.booking_ref}</div>
              <div style={A.muted}>{serviceLabel(b.service_type)} · {b.booking_date || fmtDate(b.created_at)}</div>
            </div>
            <div style={{ ...A.row(8), flexWrap: 'nowrap' }}>
              <span style={{ ...A.num, fontWeight: 600 }}>{rsPaise(b.gross_amount_paise)}</span>
              <StatusBadge status={b.status} />
            </div>
          </div>
        ))}
      </section>

      <section style={ui.card}>
        <SectionHeader title="Admin history" />
        {history === null ? <div style={A.muted}>Loading history…</div> : history.length === 0 ? <div style={A.muted}>No admin actions yet.</div> : history.map((h, i) => (
          <div key={h.id} style={{ padding: '8px 0', borderTop: i ? `1px solid ${color.line}` : 'none' }}>
            <div style={{ fontSize: font.md, fontWeight: 600 }}>{AUDIT_LABELS[h.action] || humanize(h.action)}</div>
            <div style={A.muted}>{fmtDateTime(h.created_at)}{h.reason ? ' · ' + h.reason : ''}</div>
          </div>
        ))}
      </section>
    </Drawer>
  );
}
