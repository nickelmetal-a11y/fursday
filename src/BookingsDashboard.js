import React, { useState, useEffect, useRef } from 'react';
import { supabase } from './supabase';
import { useSupportContact, callSupport, openWhatsAppSupport } from './supportContact';
import { useLanguage } from './i18n';
import { color, font, radius, shadow, ui, statusTone, navPadding } from './theme';
import Icon from './ui/Icon';
import ReviewModal from './ReviewModal';
import CancellationPolicyModal from './CancellationPolicyModal';
import ReceiptModal from './ReceiptModal';
import DisputeForm from './DisputeForm';
import TipSheet from './TipSheet';
import StayTimeline from './StayTimeline';
import BookingProgress from './ui/BookingProgress';
import { AddToCalendar, RefundTimeline } from './ui/BookingExtras';
import PreStayChecklist from './ui/PreStayChecklist';
import { RescheduleBlock, NoShowBlock } from './ui/BookingChanges';
import { moneyLine, moneyInHand, moneyCaptured, needsAdminConfirm, requestCancel, checkPayment, cancelBooking as cancelOnServer, serverUnavailable } from './paymentsClient';
import { useOnlinePayments } from './onlinePayments';

const NIGHT_SERVICES = ['boarding', 'housesit'];

const RATE_PROMPT_DAYS = 14;
// A finished job is worth asking about only while the parent still remembers it.
const recentlyCompleted = (b) => {
  const at = new Date(b.completed_at || b.updated_at || b.end_date || b.booking_date || 0).getTime();
  return !!at && Date.now() - at < RATE_PROMPT_DAYS * 86400000;
};

// The code card must describe the booked service: a walk, a drop-in visit, a drop-off, or a stay at home.
const CODE_COPY = {
  walk30: { title: 'bookings_startCodeTitle', hint: 'bookings_otpHintWalk' },
  dropin: { title: 'bookings_startCodeTitle', hint: 'bookings_otpHintVisit' },
  daycare: { title: 'bookings_dropOffCodeTitle', hint: 'bookings_otpHintBoarding' },
  boarding: { title: 'bookings_dropOffCodeTitle', hint: 'bookings_otpHintBoarding' },
  housesit: { title: 'bookings_startCodeTitle', hint: 'bookings_otpHintHousesit' },
};
const codeCopyFor = (serviceType) => CODE_COPY[serviceType] || CODE_COPY.walk30;
// 4 Jan 2026 is a Sunday, so 4 + n is weekday n.
const weekdayLabel = (wd, lang) => new Date(2026, 0, 4 + wd).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short' });

const SERVICE_NAME_KEYS = {
  walk30: 'service_walk',
  boarding: 'service_boarding',
  daycare: 'service_daycare',
  dropin: 'service_dropin',
  housesit: 'service_housesit',
};

const STATUS_LABEL_KEYS = {
  pending: 'bookings_statusPending',
  confirmed: 'bookings_statusConfirmed',
  active: 'bookings_statusActive',
  completed: 'bookings_statusCompleted',
  cancelled: 'bookings_statusCancelled',
};

const PAYMENT_STATUS_KEYS = {
  paid: 'bookings_paymentPaid',
  unpaid: 'bookings_paymentUnpaid',
  pending: 'bookings_paymentPending',
  refunded: 'bookings_paymentRefunded',
  failed: 'bookings_paymentFailed',
  authorized: 'bookings_paymentAuthorized',
  held: 'bookings_paymentHeld',
  voided: 'bookings_paymentVoided',
  partially_refunded: 'bookings_paymentPartRefunded',
};

export default function BookingsDashboard({ onBack, city, onViewReport, onReview, onPayNow, onMessage, onNav }) {
  const { t: tr, lang } = useLanguage();
  const { phone: supportPhone, whatsapp: supportWa } = useSupportContact();
  const onlinePayments = useOnlinePayments();
  const [tab, setTab] = useState('upcoming');
  const [expanded, setExpanded] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  const [reportModal, setReportModal] = useState(null);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [reviewingBooking, setReviewingBooking] = useState(null);
  const [reviewedIds, setReviewedIds] = useState(new Set());
  const [photoCarousel, setPhotoCarousel] = useState(null);
  const [photoReport, setPhotoReport] = useState(null);
  const [confirmingPhotos, setConfirmingPhotos] = useState(false);
  const [cancellingBooking, setCancellingBooking] = useState(null);
  const [viewingReceipt, setViewingReceipt] = useState(null);
  const [receiptData, setReceiptData] = useState(null);
  const [filingDispute, setFilingDispute] = useState(null);
  const [seriesMeta, setSeriesMeta] = useState({});
  const [seriesBusy, setSeriesBusy] = useState(null);
  const [tipping, setTipping] = useState(null);
  const [checking, setChecking] = useState(() => new Set());
  const [notRecorded, setNotRecorded] = useState(() => new Set());
  const [checkFailed, setCheckFailed] = useState(() => new Set());
  // The host's last "on my way" / "arrived" per booking, read from the parent's own notifications.
  const [arrivals, setArrivals] = useState({});
  const pickedTab = useRef(false);
  const checkedOnce = useRef(new Set());

  const pickTab = (id) => { pickedTab.current = true; setTab(id); };

  // A UPI payment can finish after the checkout window closed. Ask the server whether the
  // order was paid, and reload when it was.
  const recheckPayment = async (b, silent) => {
    setChecking(s => new Set(s).add(b.id));
    let recorded = false, failed = false;
    try { recorded = !!(await checkPayment(b.id)).recorded; } catch (e) { failed = true; /* the hourly check will try again */ }
    setChecking(s => { const n = new Set(s); n.delete(b.id); return n; });
    if (!silent) {
      setCheckFailed(s => { const n = new Set(s); if (failed) n.add(b.id); else n.delete(b.id); return n; });
      setNotRecorded(s => { const n = new Set(s); if (recorded || failed) n.delete(b.id); else n.add(b.id); return n; });
    }
    if (recorded) loadBookings();
  };

  const submitReport = async (bookingId, sitterName) => {
    if (!reportReason) return;
    const { error } = await supabase.from('sitter_reports').insert({
      booking_id: bookingId,
      reason: reportReason,
      reported_at: new Date().toISOString(),
    }).select();
    if (error) { alert(tr('bookings_reportErrorPrefix') + error.message); return; }
    setReportModal(null);
    setReportReason('');
    setReportSent(true);
    setTimeout(() => setReportSent(false), 3000);
  };

  const viewPhotoReport = async (booking) => {
    const { data } = await supabase.from('walk_photo_reports').select('*').eq('booking_id', booking.id).single();
    setPhotoReport(data);
    setPhotoCarousel(booking);
  };

  const confirmPhotoReport = async (booking) => {
    setConfirmingPhotos(true);
    const { error: e1 } = await supabase.from('walk_photo_reports').update({ parent_confirmed: true, confirmed_at: new Date().toISOString() }).eq('booking_id', booking.id);
    const { error: e2 } = await supabase.from('bookings').update({ parent_confirmed_photos: true }).eq('id', booking.id);
    setConfirmingPhotos(false);
    if (e1 || e2) { alert(tr('bookings_confirmPhotosErrorPrefix') + (e1 || e2).message); return; }
    setPhotoCarousel(null);
    loadBookings();
  };

  // WhatsApp when Fursday has a number for it, else a phone call; the booking reference travels with the message.
  const needHelp = (booking) => {
    if (supportWa) openWhatsAppSupport(supportWa, tr('bookings_helpPrefill', { ref: booking.booking_ref || '' }));
    else callSupport(supportPhone);
  };

  const viewReceipt = async (booking) => {
    const sitterData = booking.sitter_profiles;
    const { data: petData } = await supabase.from('pet_profiles').select('*').eq('id', booking.pet_id).single();
    setReceiptData({ booking, sitter: sitterData, pet: petData });
    setViewingReceipt(true);
  };


  const loadBookings = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data } = await supabase
        .from('bookings')
        .select('*, sitter_profiles(id, user_id, users(name), rating, total_bookings, cancellation_policy, profile_photo_url, aadhaar_verified)')
        .eq('pet_parent_id', user.id)
        .order('created_at', { ascending: false });
      const dataWithContact = await Promise.all((data || []).map(async (b) => {
        const sitterUserId = b.sitter_profiles?.user_id;
        if (!sitterUserId) return b;
        const { data: contact } = await supabase.rpc('get_user_contact', { target_id: sitterUserId });
        return { ...b, sitter_profiles: { ...b.sitter_profiles, users: { ...b.sitter_profiles.users, phone: contact?.[0]?.phone } } };
      }));
      setBookings(dataWithContact);
      // Whatever is happening right now comes first: open on the Active tab unless the parent chose another.
      if (dataWithContact.some(b => b.status === 'active') && !pickedTab.current) setTab('active');
      const seriesIds = [...new Set((data || []).map(b => b.series_id).filter(Boolean))];
      if (seriesIds.length) {
        try {
          const { data: rows } = await supabase.from('booking_series').select('*').in('id', seriesIds);
          setSeriesMeta(Object.fromEntries((rows || []).map(r => [r.id, r])));
        } catch (e) { /* plan status unknown: shown as active */ }
      }
      const { data: myReviews } = await supabase.from('reviews').select('booking_id').eq('reviewer_id', user.id);
      setReviewedIds(new Set((myReviews || []).map(r => r.booking_id)));
      try {
        const liveIds = (data || []).filter(b => ['confirmed', 'active'].includes(b.status)).map(b => b.id);
        if (liveIds.length) {
          const { data: notes } = await supabase.from('notifications').select('booking_id,type,created_at')
            .eq('user_id', user.id).in('type', ['sitter_on_way', 'sitter_arrived']).in('booking_id', liveIds);
          const latest = {};
          (notes || []).forEach(n => { if (!latest[n.booking_id] || String(n.created_at) > String(latest[n.booking_id].at)) latest[n.booking_id] = { type: n.type, at: n.created_at }; });
          setArrivals(latest);
        }
      } catch (e) { /* the status chip is a nicety */ }

      // TIER 3: Check for no-shows (confirmed booking past scheduled time, still active)
      if (data) {
        for (const booking of data) {
          const bookingTime = new Date(`${booking.booking_date}T${booking.time_slot}`);
          const now = new Date();
          const isNoShow = booking.status === 'active' && bookingTime < now && (now - bookingTime) > 60 * 60 * 1000; // 1 hour late

          if (isNoShow) {
            try {
              const { notifyNoShow } = await import('./notificationService');
              await notifyNoShow(
                user.id,
                user.email,
                user.phone,
                booking.sitter_profiles?.users?.name || 'Host',
                booking.booking_ref
              );
              // Mark as alerted to avoid duplicate notifications
              await supabase.from('bookings').update({ no_show_alerted: true }).eq('id', booking.id);
            } catch(noShowErr) { console.error('No-show notification failed:', noShowErr); }
          }
        }
      }
    }
    setLoading(false);
  };

  useEffect(() => { loadBookings(); }, []);

  // Once, for each booking that has a checkout order but no recorded payment.
  useEffect(() => {
    bookings.filter(b => b.razorpay_order_id && ['pending', 'confirmed'].includes(b.status) && !moneyInHand(b) && !checkedOnce.current.has(b.id))
      .forEach(b => { checkedOnce.current.add(b.id); recheckPayment(b, true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings]);

  // A UPI app can finish a payment after this page stopped listening: keep asking for a few minutes.
  const bookingsRef = useRef([]);
  bookingsRef.current = bookings;
  useEffect(() => {
    let polls = 0;
    const timer = setInterval(() => {
      polls += 1;
      if (polls > 30) { clearInterval(timer); return; }
      bookingsRef.current.filter(b => b.razorpay_order_id && ['pending', 'confirmed'].includes(b.status) && !moneyInHand(b)).forEach(b => recheckPayment(b, true));
    }, 10000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upcomingAll = bookings.filter(b => ['pending','confirmed'].includes(b.status));
  const active = bookings.filter(b => b.status === 'active');
  const past = bookings.filter(b => ['completed','cancelled'].includes(b.status));

  // A weekly plan shows as one card for its remaining visits.
  const seriesGroups = Object.values(upcomingAll.filter(b => b.series_id).reduce((acc, b) => {
    (acc[b.series_id] = acc[b.series_id] || { id: b.series_id, items: [] }).items.push(b);
    return acc;
  }, {})).map(g => ({ ...g, items: [...g.items].sort((a, b) => String(a.booking_date).localeCompare(String(b.booking_date))) }));
  const upcoming = upcomingAll.filter(b => !b.series_id);
  const upcomingCount = upcoming.length + seriesGroups.length;
  const tabBookings = tab === 'upcoming' ? upcoming : tab === 'active' ? active : past;
  const showSeries = tab === 'upcoming' ? seriesGroups : [];

  const notifySitter = async (b, title, body) => {
    try {
      const to = b.sitter_profiles?.user_id;
      if (!to) return;
      const { createNotification } = await import('./notificationService');
      await createNotification(to, 'series_update', title, body);
    } catch (e) { console.error('Plan notification failed:', e); }
  };

  const setSeriesStatus = async (group, status) => {
    setSeriesBusy(group.id);
    const { error } = await supabase.from('booking_series').update({ status }).eq('id', group.id);
    setSeriesBusy(null);
    if (error) { alert(tr('bookings_seriesFailed')); return; }
    setSeriesMeta(m => ({ ...m, [group.id]: { ...(m[group.id] || {}), id: group.id, status } }));
    await notifySitter(group.items[0], status === 'paused' ? 'Walk plan paused' : 'Walk plan resumed',
      status === 'paused' ? 'The pet parent paused the plan. Please hold off until they resume it.' : 'The pet parent resumed the plan. Visits continue as booked.');
  };

  const cancelRemaining = async (group) => {
    if (!window.confirm(tr('bookings_seriesCancelConfirm', { n: group.items.length }))) return;
    setSeriesBusy(group.id);
    let failed = false;
    for (const b of group.items) {
      let handled = false;
      if (needsAdminConfirm(b)) {
        // A paid, accepted visit is cancelled once Fursday confirms.
        try { await requestCancel(b.id, 'Plan cancelled by parent'); } catch (e) { failed = true; }
        continue;
      }
      if (moneyInHand(b)) {
        try { await cancelOnServer(b.id, 'Plan cancelled by parent'); handled = true; }
        catch (e) { if (!serverUnavailable(e)) { failed = true; continue; } }
      }
      if (!handled) {
        const { error } = await supabase.from('bookings').update({ status: 'cancelled', cancellation_reason: 'Plan cancelled by parent', cancelled_at: new Date().toISOString() }).eq('id', b.id);
        if (error) failed = true;
      }
    }
    try { await supabase.from('booking_series').update({ status: 'ended' }).eq('id', group.id); } catch (e) { /* no series table yet */ }
    setSeriesBusy(null);
    if (failed) alert(tr('bookings_seriesFailed'));
    await notifySitter(group.items[0], 'Walk plan cancelled', 'The remaining ' + group.items.length + ' visits in this plan were cancelled.');
    loadBookings();
  };

  const smallButton = { minHeight:44, padding:'0 12px', fontSize:13 };
  const rowButton = { ...ui.secondaryButton, ...smallButton, flex:1 };
  const sheetBackdrop = { position:'fixed', inset:0, background:'rgba(21,25,42,0.5)', zIndex:1000, display:'flex', alignItems:'flex-end', justifyContent:'center' };
  const sheet = { background:color.surface, borderRadius:'20px 20px 0 0', padding:'20px 20px calc(20px + env(safe-area-inset-bottom))', width:'100%', maxWidth:480, boxSizing:'border-box', maxHeight:'90vh', overflowY:'auto' };
  const closeButton = (onClick) => (
    <button type="button" onClick={onClick} aria-label={tr('common_close')}
      style={{ width:36, height:36, borderRadius:radius.pill, border:'none', background:color.tile, color:color.text, display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', flexShrink:0 }}>
      <Icon name="plus" size={20} style={{ transform:'rotate(45deg)' }} />
    </button>
  );

  return (
    <div className="fw-tabpage" style={{ ...ui.page, paddingBottom: navPadding }}>
      <div style={ui.header}>
        <div style={{ minWidth:0 }}>
          <h1 style={ui.headerTitle}>{tr('bookings_title')}</h1>
          <div style={{ color:color.muted, fontSize:font.sm }}>{tr('bookings_subtitle')}</div>
        </div>
      </div>

      <div style={{ padding:'16px 16px 0' }}>
        {!loading && active.length > 0 && tab !== 'active' && (
          <button type="button" onClick={() => pickTab('active')}
            style={{ width:'100%', marginBottom:12, background:color.successSoft, border:`1px solid ${color.success}`, borderRadius:radius.md, padding:'12px 14px', display:'flex', alignItems:'center', gap:10, textAlign:'left', cursor:'pointer', fontFamily:font.family }}>
            <span aria-hidden="true" style={{ width:10, height:10, borderRadius:radius.pill, background:color.success, flexShrink:0 }} />
            <span style={{ flex:1, fontSize:font.md, fontWeight:700, color:color.success, lineHeight:1.4 }}>{tr('bookings_activeNowBanner', { n: active.length })}</span>
            <Icon name="chevronRight" size={16} color={color.success} />
          </button>
        )}
        <div style={{ background:color.tile, borderRadius:radius.md, padding:4, display:'flex', gap:4, marginBottom:16 }}>
          {[
            { id:'upcoming', label:tr('bookings_tabUpcoming'), count:upcomingCount },
            { id:'active', label:tr('bookings_tabActive'), count:active.length },
            { id:'past', label:tr('bookings_tabPast'), count:past.length },
          ].map(tb => {
            const on = tab === tb.id;
            return (
              <button key={tb.id} type="button" aria-pressed={on} onClick={() => pickTab(tb.id)}
                style={{ flex:1, minHeight:40, padding:'0 6px', borderRadius:radius.sm, border:'none', background:on ? color.surface : 'transparent', boxShadow:on ? shadow.card : 'none', color:on ? color.ink : color.muted, fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:font.family, display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}>
                {tb.label}
                {tb.count > 0 && <span style={{ minWidth:18, height:18, padding:'0 5px', boxSizing:'border-box', borderRadius:radius.pill, background:on ? color.navy : color.line, color:on ? 'white' : color.text, fontSize:font.xs, fontWeight:700, display:'inline-flex', alignItems:'center', justifyContent:'center', fontVariantNumeric:'tabular-nums' }}>{tb.count}</span>}
              </button>
            );
          })}
        </div>

        {loading && (
          <div aria-busy="true">
            <span style={{ position:'absolute', width:1, height:1, overflow:'hidden', clip:'rect(0 0 0 0)', whiteSpace:'nowrap' }}>{tr('bookings_loadingBookings')}</span>
            {[0, 1, 2].map(i => (
              <div key={i} style={{ ...ui.card, marginBottom:12 }}>
                <div style={{ height:14, width:'45%', borderRadius:6, background:color.tile, marginBottom:8 }} />
                <div style={{ height:12, width:'30%', borderRadius:6, background:color.tile, marginBottom:14 }} />
                <div style={{ height:44, borderRadius:radius.md, background:color.tile }} />
              </div>
            ))}
          </div>
        )}

        <div className="fw-cols2">
        {!loading && showSeries.map(g => {
          const first = g.items[0];
          const meta = seriesMeta[g.id] || {};
          const paused = meta.status === 'paused';
          const name = first.sitter_profiles?.users?.name || tr('bookings_sitterFallback');
          const weekdays = (Array.isArray(meta.weekdays) && meta.weekdays.length ? meta.weekdays : [...new Set(g.items.map(b => new Date(b.booking_date + 'T00:00:00').getDay()))])
            .map(Number).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
          const fmt = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
          const remaining = g.items.reduce((a, b) => a + Math.round((b.gross_amount_paise || 0) / 100), 0);
          const busy = seriesBusy === g.id;
          return (
            <section key={g.id} aria-label={tr('bookings_seriesTitle', { service: SERVICE_NAME_KEYS[first.service_type] ? tr(SERVICE_NAME_KEYS[first.service_type]) : first.service_type, days: weekdays.map(w => weekdayLabel(w, lang)).join(', '), name })}
              style={{ ...ui.card, marginBottom:12, border:`1px solid ${paused ? color.line : color.navy}` }}>
              <div style={{ display:'flex', gap:12, alignItems:'flex-start', marginBottom:10 }}>
                <div style={{ ...ui.iconTile, width:44, height:44 }}><Icon name="repeat" size={22} /></div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:15, fontWeight:700, color:color.ink, lineHeight:1.35 }}>
                    {tr('bookings_seriesTitle', { service: SERVICE_NAME_KEYS[first.service_type] ? tr(SERVICE_NAME_KEYS[first.service_type]) : first.service_type, days: weekdays.map(w => weekdayLabel(w, lang)).join(', '), name })} · {tr('bookings_seriesLeft', { n: g.items.length })}
                  </div>
                  <div style={{ fontSize:font.sm, color:color.muted, marginTop:2 }}>{tr('bookings_seriesNext', { date: fmt(first.booking_date), time: first.time_slot })}</div>
                </div>
                <span style={ui.badge(paused ? 'warning' : 'success')}>{tr(paused ? 'bookings_seriesPaused' : 'bookings_seriesActive')}</span>
              </div>
              <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginBottom:10 }}>
                {g.items.slice(0, 4).map(b => <span key={b.id} style={{ ...ui.badge(statusTone[b.status] || 'info'), fontSize:font.sm }}>{fmt(b.booking_date)}</span>)}
                {g.items.length > 4 && <span style={{ ...ui.badge('info'), fontSize:font.sm }}>{tr('bookings_seriesMore', { n: g.items.length - 4 })}</span>}
              </div>
              <div style={{ fontSize:font.sm, color:color.text, marginBottom:10, fontVariantNumeric:'tabular-nums' }}>{tr('bookings_seriesTotal', { amount: remaining })}</div>
              {paused && <div role="status" style={{ background:color.warningSoft, color:color.warning, borderRadius:radius.md, padding:'9px 12px', fontSize:font.sm, lineHeight:1.5, marginBottom:10 }}>{tr('bookings_seriesPausedNote', { name })}</div>}
              <div style={{ display:'flex', gap:8 }}>
                <button type="button" disabled={busy} onClick={() => setSeriesStatus(g, paused ? 'active' : 'paused')} style={{ ...rowButton, color:color.navy }}>
                  <Icon name={paused ? 'play' : 'pause'} size={16} /> {tr(paused ? 'bookings_seriesResume' : 'bookings_seriesPause')}
                </button>
                <button type="button" disabled={busy} onClick={() => cancelRemaining(g)} style={{ ...ui.dangerButton, flex:1, border:`1px solid ${color.line}` }}>
                  {tr('bookings_seriesCancelRest')}
                </button>
              </div>
            </section>
          );
        })}

        {!loading && tabBookings.length === 0 && showSeries.length === 0 && (
          <div style={{ ...ui.card, textAlign:'center', padding:28, gridColumn:'1 / -1' }}>
            <div style={{ ...ui.iconTile, margin:'0 auto 12px' }}><Icon name="calendar" /></div>
            <div style={{ fontSize:font.lg, fontWeight:600, color:color.ink, marginBottom:4 }}>
              {tab==='upcoming'?tr('bookings_noUpcoming'):tab==='active'?tr('bookings_noActive'):tr('bookings_noPast')}
            </div>
            <div style={{ fontSize:font.md, color:color.muted, lineHeight:1.6 }}>
              {tab==='upcoming'?tr('bookings_noUpcomingHint'):tr('bookings_historyHint')}
            </div>
          </div>
        )}

        {!loading && tabBookings.map(b => {
          const scLabel = tr(STATUS_LABEL_KEYS[b.status] || STATUS_LABEL_KEYS.pending);
          const tone = statusTone[b.status] || 'warning';
          const isOpen = expanded === b.id;
          const sitterName = b.sitter_profiles && b.sitter_profiles.users ? b.sitter_profiles.users.name : tr('bookings_sitterFallback');
          const sitterPhone = b.sitter_profiles && b.sitter_profiles.users ? b.sitter_profiles.users.phone : '';
          const sitterRating = b.sitter_profiles ? b.sitter_profiles.rating : null;
          const needsPayment = b.status === 'confirmed' && !moneyInHand(b);
          // A request whose checkout was started but not finished can still be paid.
          const unfinishedCheckout = b.status === 'pending' && !moneyInHand(b) && !!b.razorpay_order_id;
          const money = moneyLine(b, tr, sitterName);
          const accent = b.status === 'active' ? color.success : needsPayment ? color.navy : null;

          return (
            // The 20px radius + 12px gap identify a booking card in the scenario tests.
            <div key={b.id} style={{ background:color.surface, borderRadius:20, marginBottom:12, overflow:'hidden', border:`1px solid ${accent || color.line}`, boxShadow:accent ? `inset 0 0 0 1px ${accent}` : 'none' }}>
              <div onClick={() => setExpanded(isOpen ? null : b.id)} tabIndex={0} aria-expanded={isOpen}
                onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setExpanded(isOpen ? null : b.id); } }}
                style={{ padding:16, cursor:'pointer' }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12, marginBottom:8 }}>
                  <div style={{ minWidth:0 }}>
                    <div style={{ fontSize:15, fontWeight:700, color:color.ink, marginBottom:2 }}>{SERVICE_NAME_KEYS[b.service_type] ? tr(SERVICE_NAME_KEYS[b.service_type]) : b.service_type}</div>
                    <div style={{ fontSize:font.sm, color:color.muted }}>{tr('bookings_withSitter', { name: sitterName })}</div>
                  </div>
                  <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:6, flexShrink:0 }}>
                    <div style={{ fontSize:15, fontWeight:700, color:color.ink, fontVariantNumeric:'tabular-nums' }}>Rs.{Math.round((b.gross_amount_paise||0)/100)}</div>
                    <span style={ui.badge(tone)}>{scLabel}</span>
                  </div>
                </div>
                <div style={{ display:'flex', flexWrap:'wrap', gap:14, alignItems:'center' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                    <Icon name="calendar" size={14} color={color.muted} />
                    <span style={{ fontSize:font.sm, color:color.text }}>{b.booking_date}</span>
                  </div>
                  <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                    <Icon name="clock" size={14} color={color.muted} />
                    <span style={{ fontSize:font.sm, color:color.text }}>{b.time_slot}</span>
                  </div>
                  {sitterRating > 0 && (
                    <div style={{ display:'flex', alignItems:'center', gap:4 }}>
                      <Icon name="starFilled" size={13} color={color.saffron} />
                      <span style={{ fontSize:font.sm, fontWeight:600, color:color.ink }}>{sitterRating}</span>
                    </div>
                  )}
                </div>
                <BookingProgress booking={b} />
                {b.status === 'confirmed' && !b.start_verified_at && <PreStayChecklist booking={b} hostName={sitterName} />}
                {['confirmed', 'active'].includes(b.status) && arrivals[b.id] && (
                  <div role="status" style={{ marginTop:10, background:color.successSoft, borderRadius:radius.md, padding:'9px 12px', display:'flex', alignItems:'center', gap:8 }}>
                    <span style={{ width:8, height:8, borderRadius:radius.pill, background:color.success, flexShrink:0 }} />
                    <span style={{ fontSize:font.sm, color:color.success, fontWeight:600 }}>
                      {tr(arrivals[b.id].type === 'sitter_arrived' ? 'bookings_hostArrived' : 'bookings_hostOnWay', { name: sitterName, time: new Date(arrivals[b.id].at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) })}
                    </span>
                  </div>
                )}
                {b.status === 'completed' && !reviewedIds.has(b.id) && recentlyCompleted(b) && (
                  <div onClick={(e) => e.stopPropagation()} style={{ marginTop:10, background:color.infoSoft, borderRadius:radius.md, padding:'10px 12px' }}>
                    <div style={{ fontSize:font.sm, fontWeight:700, color:color.navy, marginBottom:2 }}>{tr('bookings_ratePromptTitle', { name: sitterName })}</div>
                    <div style={{ fontSize:font.sm, color:color.text, lineHeight:1.5, marginBottom:8 }}>{tr('bookings_ratePromptBody')}</div>
                    <button type="button" onClick={() => setReviewingBooking(b)} style={{ ...ui.primaryButton, ...smallButton, width:'100%' }}>
                      {tr('bookings_ratePromptCta')}
                    </button>
                  </div>
                )}
                {b.status === 'pending' && (
                  <div style={{ marginTop:12, background:color.warningSoft, borderRadius:radius.md, padding:'9px 12px', display:'flex', alignItems:'center', gap:8 }}>
                    <Icon name="clock" size={15} color={color.warning} />
                    <span style={{ fontSize:font.sm, color:color.warning, fontWeight:600 }}>{tr('bookings_waitingForAccept', { name: sitterName })}</span>
                  </div>
                )}
                {money && (
                  <div role="status" style={{ marginTop:10, background:color[money.tone + 'Soft'] || color.tile, borderRadius:radius.md, padding:'9px 12px', display:'flex', alignItems:'center', gap:8 }}>
                    <Icon name={money.icon} size={15} color={color[money.tone]} />
                    <span style={{ fontSize:font.sm, color:color[money.tone], fontWeight:600, lineHeight:1.4 }}>{money.text}</span>
                  </div>
                )}
                {b.status === 'cancelled' && <RefundTimeline booking={b} />}
                {['pending','confirmed'].includes(b.status) && b.cancel_requested_at && (
                  <div role="status" style={{ marginTop:10, background:color.warningSoft, borderRadius:radius.md, padding:'9px 12px', display:'flex', alignItems:'center', gap:8 }}>
                    <Icon name="info" size={15} color={color.warning} />
                    <span style={{ fontSize:font.sm, color:color.warning, fontWeight:600, lineHeight:1.4 }}>{tr(b.cancel_requested_by === 'host' ? 'bookings_cancelRequestedByHost' : 'bookings_cancelRequested', { name: sitterName })}</span>
                  </div>
                )}
                {b.status === 'confirmed' && <NoShowBlock booking={b} role="parent" otherName={sitterName} onChanged={loadBookings} />}
                {['pending','confirmed'].includes(b.status) && <RescheduleBlock booking={b} role="parent" otherName={sitterName} onChanged={loadBookings} />}
                {['pending','confirmed'].includes(b.status) && !b.cancel_requested_at && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); setCancellingBooking(b); }}
                    style={{ ...ui.dangerButton, marginTop:10, width:'100%', border:`1px solid ${color.line}` }}>
                    {tr(needsAdminConfirm(b) ? 'bookings_requestCancel' : 'bookings_cancelBooking')}
                  </button>
                )}
                {needsPayment && onlinePayments === false && (
                  <div role="status" style={{ marginTop:10, background:color.infoSoft, borderRadius:radius.md, padding:'10px 12px', display:'flex', alignItems:'flex-start', gap:8 }}>
                    <span style={{ flexShrink:0, marginTop:1 }}><Icon name="wallet" size={16} color={color.navy} /></span>
                    <span style={{ fontSize:font.sm, color:color.navy, lineHeight:1.5 }}>
                      <span style={{ fontWeight:600 }}>{tr('bookings_payDirectLead', { name: sitterName, host: sitterName, amount: Math.round((b.gross_amount_paise||0)/100) })}</span>{' '}{tr('bookings_payDirectRest')}
                    </span>
                  </div>
                )}
                {((needsPayment && onlinePayments === true) || unfinishedCheckout) && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); onPayNow && onPayNow(b); }}
                    style={{ ...ui.primaryButton, marginTop:8, width:'100%', fontSize:14 }}>
                    {tr(needsPayment ? 'bookings_payNowCta' : 'bookings_finishPaymentCta', { name: sitterName, amount: Math.round((b.gross_amount_paise||0)/100) })}
                  </button>
                )}
                {b.razorpay_order_id && ['pending','confirmed'].includes(b.status) && !moneyInHand(b) && (
                  <div style={{ marginTop:8 }}>
                    <button type="button" disabled={checking.has(b.id)} onClick={(e) => { e.stopPropagation(); recheckPayment(b); }}
                      style={{ ...rowButton, width:'100%', flex:'none', color:color.navy }}>
                      {tr(checking.has(b.id) ? 'bookings_checkingPayment' : 'bookings_alreadyPaidCheck')}
                    </button>
                    {notRecorded.has(b.id) && !checking.has(b.id) && <div role="status" style={{ fontSize:font.sm, color:color.muted, marginTop:6, lineHeight:1.5 }}>{tr('bookings_paymentNotFound')}</div>}
                    {checkFailed.has(b.id) && !checking.has(b.id) && <div role="alert" style={{ fontSize:font.sm, color:color.warning, marginTop:6, lineHeight:1.5, fontWeight:600 }}>{tr('bookings_checkFailed')}</div>}
                  </div>
                )}
                {b.status === 'confirmed' && (moneyCaptured(b) || onlinePayments === false) && b.start_otp && (
                  <div onClick={(e) => e.stopPropagation()} style={{ marginTop:12, background:color.navySoft, borderRadius:radius.md, padding:'12px 14px' }}>
                    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:12 }}>
                      {b.sitter_profiles?.profile_photo_url
                        ? <img src={b.sitter_profiles.profile_photo_url} alt={tr('bookings_hostPhotoAlt', { name: sitterName })} style={{ width:48, height:48, borderRadius:'50%', objectFit:'cover', flexShrink:0 }} />
                        : <div aria-hidden="true" style={{ width:48, height:48, borderRadius:'50%', background:color.surface, color:color.navy, display:'flex', alignItems:'center', justifyContent:'center', fontWeight:700, flexShrink:0 }}>{(sitterName || '?').trim().charAt(0).toUpperCase()}</div>}
                      <div style={{ minWidth:0 }}>
                        <div style={{ fontSize:14, fontWeight:700, color:color.ink }}>{sitterName}</div>
                        <div style={{ fontSize:font.sm, color:b.sitter_profiles?.aadhaar_verified ? color.success : color.muted, fontWeight:b.sitter_profiles?.aadhaar_verified ? 600 : 400 }}>
                          {tr(b.sitter_profiles?.aadhaar_verified ? 'bookings_hostIdReviewed' : 'bookings_hostIdNotReviewed')}
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize:font.sm, color:color.ink, marginBottom:10, lineHeight:1.5 }}>{tr('bookings_checkItsThem', { name: sitterName })}</div>
                    <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:13, fontWeight:600, color:color.ink, marginBottom:4 }}>
                      <Icon name="key" size={16} color={color.navy} />
                      {tr(codeCopyFor(b.service_type).title)}
                    </div>
                    <div style={{ fontSize:font.sm, color:color.muted, marginBottom:10, lineHeight:1.5 }}>{tr(codeCopyFor(b.service_type).hint, { name: sitterName })}</div>
                    <div style={{ background:color.surface, borderRadius:radius.sm, padding:'10px 12px', textAlign:'center', fontSize:28, fontWeight:700, letterSpacing:10, color:color.navy, fontVariantNumeric:'tabular-nums' }}>{b.start_otp}</div>
                  </div>
                )}
                {b.status === 'active' && (
                  <div onClick={(e) => e.stopPropagation()} style={{ marginTop:12 }}>
                    <div style={{ background:color.successSoft, borderRadius:radius.md, padding:'9px 12px', display:'flex', alignItems:'center', gap:8, marginBottom:8 }}>
                      <span style={{ width:8, height:8, borderRadius:radius.pill, background:color.success, flexShrink:0 }} />
                      <span style={{ fontSize:font.sm, color:color.success, fontWeight:600 }}>{['boarding','daycare'].includes(b.service_type)?tr('bookings_dogWithSitter',{ name: sitterName }):tr('bookings_walkInProgress')}</span>
                    </div>
                    {sitterPhone && (
                      <a href={'tel:'+sitterPhone} style={{ ...ui.dangerButton, width:'100%', boxSizing:'border-box', textDecoration:'none', display:'flex', alignItems:'center', justifyContent:'center', gap:8, marginBottom:8, border:`1px solid ${color.danger}` }}>
                        {tr('bookings_emergencyContactCta', { phone: sitterPhone })}
                      </a>
                    )}
                    {NIGHT_SERVICES.includes(b.service_type) && <div style={{ marginBottom:8 }}><StayTimeline booking={b} /></div>}
                    {b.start_otp && (
                      <div style={{ background:color.navySoft, borderRadius:radius.md, padding:'12px 14px' }}>
                        <div style={{ fontSize:font.sm, color:color.ink, marginBottom:10, lineHeight:1.5 }}>{tr('bookings_showCodeAtFinish', { name: sitterName })}</div>
                        <div style={{ background:color.surface, borderRadius:radius.sm, padding:'10px 12px', textAlign:'center', fontSize:28, fontWeight:700, letterSpacing:10, color:color.navy, fontVariantNumeric:'tabular-nums' }}>{b.start_otp}</div>
                      </div>
                    )}
                    <div style={{ fontSize:font.sm, color:color.muted, marginTop:10, lineHeight:1.5 }}>{tr('bookings_howToEnd', { name: sitterName })}</div>
                  </div>
                )}
                {(b.status === 'confirmed' || (b.status !== 'completed' && moneyInHand(b))) && (
                  <div onClick={(e) => e.stopPropagation()} style={{ display:'flex', flexWrap:'wrap', gap:8, marginTop:10 }}>
                    {b.status === 'confirmed' && <AddToCalendar booking={b} otherName={sitterName} />}
                    {moneyInHand(b) && (
                      <button type="button" onClick={() => viewReceipt(b)} style={{ ...rowButton, flex:'1 1 120px' }}>
                        {tr('bookings_receiptBtn')}
                      </button>
                    )}
                  </div>
                )}
                <div style={{ display:'flex', gap:8, marginTop:10 }}>
                  <button type="button" onClick={(e) => { e.stopPropagation(); onMessage && onMessage(b, sitterName, sitterPhone, b.sitter_profiles?.user_id); }}
                    style={{ ...rowButton, color:color.navy }}>
                    <Icon name="message" size={16} /> {tr('bookings_message')}
                  </button>
                  {sitterPhone && (
                    <a onClick={(e) => e.stopPropagation()} href={'tel:'+sitterPhone} style={{ ...rowButton, boxSizing:'border-box', textDecoration:'none' }}>
                      <Icon name="phone" size={16} /> {tr('bookings_call')}
                    </a>
                  )}
                  <button type="button" onClick={(e) => { e.stopPropagation(); needHelp(b); }} style={{ ...rowButton, color:color.muted }}>
                    <Icon name="info" size={16} /> {tr('bookings_needHelp')}
                  </button>
                </div>
              </div>

              {isOpen && (
                <div style={{ padding:'0 16px 16px', borderTop:`1px solid ${color.line}` }}>
                  <div style={{ fontSize:font.xs, color:color.muted, margin:'14px 0 6px', fontWeight:600, textTransform:'uppercase', letterSpacing:0.5 }}>{tr('bookings_detailsHeading')}</div>
                  {[
                    { label:tr('bookings_labelRef'), val:b.booking_ref },
                    { label:tr('bookings_labelPayment'), val:PAYMENT_STATUS_KEYS[b.payment_status] ? tr(PAYMENT_STATUS_KEYS[b.payment_status]) : b.payment_status },
                    { label:tr('bookings_labelNotes'), val:b.parent_notes || tr('bookings_none') },
                  ].filter(x => x.val).map((x,i) => (
                    <div key={i} style={{ display:'flex', justifyContent:'space-between', gap:12, padding:'8px 0', borderTop:i ? `1px solid ${color.line}` : 'none' }}>
                      <span style={{ fontSize:font.sm, color:color.muted, flexShrink:0 }}>{x.label}</span>
                      <span style={{ fontSize:font.sm, color:color.ink, fontWeight:500, textAlign:'right' }}>{x.val}</span>
                    </div>
                  ))}
                  <div style={{ display:'flex', flexDirection:'column', gap:8, marginTop:10 }}>
                    {b.status === 'active' && (
                      <button type="button" onClick={() => callSupport(supportPhone)}
                        style={{ ...ui.dangerButton, width:'100%', background:color.dangerSoft, border:'none', display:'flex', alignItems:'center', justifyContent:'center', gap:8 }}>
                        {tr('bookings_emergencySupportCta')}
                      </button>
                    )}
                    {(b.status === 'pending' || b.status === 'confirmed') && (
                      <button type="button" onClick={() => setCancellingBooking(b)} style={{ ...ui.dangerButton, width:'100%', border:`1px solid ${color.line}` }}>
                        {tr('bookings_cancelThisBooking')}
                      </button>
                    )}
                    {NIGHT_SERVICES.includes(b.service_type) && ['confirmed', 'completed'].includes(b.status) && <StayTimeline booking={b} />}
                    {b.status === 'completed' && (b.tip_paise > 0
                      ? <div role="status" style={{ ...ui.badge('success'), alignSelf:'flex-start', fontSize:font.sm, padding:'6px 10px' }}><Icon name="heart" size={14} />{tr('bookings_tipped', { amount: Math.round(b.tip_paise / 100) })}</div>
                      : <button type="button" onClick={() => setTipping(b)} style={{ ...ui.secondaryButton, ...smallButton, width:'100%', color:color.navy }}>
                          <Icon name="heart" size={16} /> {tr('bookings_addTip')}
                        </button>)}
                    {b.status === 'completed' && b.sitter_uploaded_photos && (
                      <button type="button" onClick={() => viewPhotoReport(b)} style={{ ...ui.secondaryButton, ...smallButton, width:'100%', color:color.navy }}>
                        {tr('bookings_viewWalkProof')}
                      </button>
                    )}
                    {b.status === 'completed' && (
                      <>
                        <div style={{ display:'flex', gap:8 }}>
                          <button type="button" onClick={() => viewReceipt(b)} style={rowButton}>
                            {tr('bookings_receiptBtn')}
                          </button>
                          <button type="button" onClick={() => onViewReport && onViewReport(b)} style={rowButton}>
                            {tr('bookings_walkReportBtn')}
                          </button>
                          {reviewedIds.has(b.id) ? (
                            <div style={{ flex:1, minHeight:44, borderRadius:radius.md, background:color.successSoft, color:color.success, fontSize:13, fontWeight:600, display:'flex', alignItems:'center', justifyContent:'center' }}>
                              {tr('bookings_reviewedLabel')}
                            </div>
                          ) : (
                            <button type="button" onClick={() => setReviewingBooking(b)} style={{ ...ui.primaryButton, ...smallButton, flex:1 }}>
                              {tr('bookings_reviewBtn')}
                            </button>
                          )}
                        </div>
                        <div style={{ fontSize:font.xs, color:color.muted, lineHeight:1.5 }}>{tr('bookings_disputeWindowNote')}</div>
                        <div style={{ display:'flex', gap:8 }}>
                          <button type="button" onClick={() => onNav && onNav('book', { repeatBooking: b })} style={{ ...rowButton, color:color.navy, borderColor:color.navy }}>
                            {tr('bookings_bookAgain')}
                          </button>
                          <button type="button" onClick={() => setFilingDispute(b)} style={{ ...rowButton, color:color.muted }}>
                            {tr('bookings_disputeBtn')}
                          </button>
                        </div>
                      </>
                    )}
                    {(b.status === 'completed' || b.status === 'active') && (
                      <button type="button" onClick={() => setReportModal({ id: b.id, name: sitterName })}
                        style={{ minHeight:40, background:'none', border:'none', color:color.muted, fontSize:font.sm, fontWeight:600, cursor:'pointer', fontFamily:font.family }}>
                        {tr('bookings_reportProblemSitter')}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        </div>
      </div>

      {reportSent && (
        <div role="status" style={{ position:'fixed', top:'calc(12px + env(safe-area-inset-top))', left:16, right:16, maxWidth:448, margin:'0 auto', background:color.success, color:'white', borderRadius:radius.md, padding:'12px 16px', fontSize:13, fontWeight:600, zIndex:2000 }}>
          {tr('bookings_reportSubmittedToast')}
        </div>
      )}
      {reportModal && (
        <div style={sheetBackdrop}>
          <div role="dialog" aria-modal="true" style={sheet}>
            <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12, marginBottom:4 }}>
              <div style={{ fontSize:font.lg, fontWeight:700, color:color.ink, paddingTop:6 }}>{tr('bookings_reportSitterTitle', { name: reportModal.name })}</div>
              {closeButton(() => { setReportModal(null); setReportReason(''); })}
            </div>
            <div style={{ fontSize:13, color:color.muted, marginBottom:16 }}>{tr('bookings_reportIntro')}</div>
            {[
              { key:'bookings_reasonLate', text:'Host was late or no-show' },
              { key:'bookings_reasonCare', text:'Pet was not cared for properly' },
              { key:'bookings_reasonRude', text:'Host was rude or unprofessional' },
              { key:'bookings_reasonSafety', text:'Safety concern during walk' },
              { key:'bookings_reasonOtherIssue', text:'Other issue' },
            ].map(reason => {
              const on = reportReason === reason.text;
              return (
                <button type="button" key={reason.text} onClick={() => setReportReason(reason.text)} aria-pressed={on}
                  style={{ display:'flex', alignItems:'center', width:'100%', minHeight:48, textAlign:'left', fontFamily:'inherit', padding:'0 14px', borderRadius:radius.md, border:`1px solid ${on ? color.navy : color.line}`, background:on ? color.navySoft : color.surface, marginBottom:8, fontSize:14, cursor:'pointer', fontWeight:on ? 600 : 400, color:on ? color.navy : color.ink }}>
                  {tr(reason.key)}
                </button>
              );
            })}
            <div style={{ display:'flex', gap:8, marginTop:8 }}>
              <button type="button" onClick={() => { setReportModal(null); setReportReason(''); }} style={{ ...ui.secondaryButton, flex:1, color:color.muted }}>
                {tr('common_cancel')}
              </button>
              <button type="button" onClick={() => submitReport(reportModal.id, reportModal.name)} disabled={!reportReason}
                style={{ ...ui.primaryButton, flex:2, background:reportReason ? color.danger : color.line, color:reportReason ? 'white' : color.faint, cursor:reportReason ? 'pointer' : 'not-allowed' }}>
                {tr('bookings_submitReport')}
              </button>
            </div>
          </div>
        </div>
      )}

      {reviewingBooking && (
        <ReviewModal
          booking={{ ...reviewingBooking, sitter_name: reviewingBooking.sitter_profiles?.users?.name || tr('bookings_sitterFallback') }}
          onClose={() => setReviewingBooking(null)}
          onSubmitted={() => { setReviewedIds(prev => new Set([...prev, reviewingBooking.id])); setReviewingBooking(null); loadBookings(); }}
        />
      )}

      {cancellingBooking && (
        <CancellationPolicyModal
          booking={cancellingBooking}
          onClose={() => setCancellingBooking(null)}
          onCancelled={() => { setCancellingBooking(null); loadBookings(); }}
        />
      )}

      {viewingReceipt && receiptData && (
        <ReceiptModal
          booking={receiptData.booking}
          sitter={receiptData.sitter}
          pet={receiptData.pet}
          onClose={() => { setViewingReceipt(false); setReceiptData(null); }}
        />
      )}

      {tipping && (
        <TipSheet booking={{ ...tipping, sitterName: tipping.sitter_profiles?.users?.name || tr('bookings_sitterFallback') }}
          onDone={(res) => { setTipping(null); if (res) loadBookings(); }} />
      )}

      {filingDispute && (
        <DisputeForm
          booking={filingDispute}
          sitterName={filingDispute.sitter_profiles?.users?.name || tr('bookings_sitterFallback')}
          onClose={() => setFilingDispute(null)}
          onDisputeFiled={() => { setFilingDispute(null); loadBookings(); }}
        />
      )}

      {photoCarousel && photoReport && (
        <div style={sheetBackdrop}>
          <div role="dialog" aria-modal="true" style={sheet}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, marginBottom:16 }}>
              <div style={{ fontSize:font.lg, fontWeight:700, color:color.ink }}>{tr('bookings_walkProofPhotosTitle')}</div>
            </div>

            {photoReport.photo_urls && photoReport.photo_urls.length > 0 && (
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:16 }}>
                {photoReport.photo_urls.map((url, i) => (
                  <div key={i} style={{ position:'relative', width:'100%', paddingBottom:'100%', overflow:'hidden', borderRadius:radius.md, background:color.tile }}>
                    <img src={url} alt={tr('bookings_walkProofAlt', { n: i+1 })} style={{ position:'absolute', top:0, left:0, width:'100%', height:'100%', objectFit:'cover' }} />
                  </div>
                ))}
              </div>
            )}

            <div style={{ background:color.successSoft, borderRadius:radius.md, padding:'12px 14px', marginBottom:16, fontSize:13 }}>
              <div style={{ color:color.success, fontWeight:600, marginBottom:4 }}>{tr('bookings_proofProvidedMsg')}</div>
              <div style={{ fontSize:font.sm, color:color.text }}>{tr('bookings_photosUploadedOn', { date: new Date(photoReport.created_at).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN') })}</div>
              {photoReport.parent_confirmed && <div style={{ fontSize:font.sm, color:color.success, marginTop:6 }}>{tr('bookings_photosConfirmedMsg')}</div>}
            </div>

            <div style={{ display:'flex', gap:8 }}>
              <button type="button" onClick={() => setPhotoCarousel(null)} style={{ ...ui.secondaryButton, flex:1 }}>
                {tr('common_close')}
              </button>
              {!photoReport.parent_confirmed && (
                <button type="button" onClick={() => confirmPhotoReport(photoCarousel)} disabled={confirmingPhotos}
                  style={{ ...ui.primaryButton, flex:1, cursor:confirmingPhotos?'not-allowed':'pointer', opacity:confirmingPhotos?0.7:1 }}>
                  {confirmingPhotos ? tr('bookings_confirmingPhotos') : tr('bookings_confirmPhotosBtn')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
