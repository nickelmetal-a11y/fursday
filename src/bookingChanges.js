import { serviceStartTime } from './bookingTime';

// Rules for moving a booking and for a no-show. api/payments/[action].js enforces the same
// numbers on the server; this file only decides what the app offers.
export const RESCHEDULE_MAX = 3;
export const PARENT_NOTICE_HOURS = 24;
export const RESCHEDULE_EXPIRY_HOURS = 24;
export const NO_SHOW_WAIT_MIN = 30;
export const NO_SHOW_WINDOW_HOURS = 48;
export const HOST_ARRIVED_WAIT_MIN = 15;
export const NIGHT_SERVICES = ['boarding', 'housesit'];
// The host comes to the pet's home, so a parent no-show needs proof the host was there first.
export const TRAVEL_SERVICES = ['walk30', 'walk60', 'dropin', 'housesit'];

const MIN = 60000;
const HOUR = 3600e3;

export function nightsOf(b) {
  if (!NIGHT_SERVICES.includes(b?.service_type) || !b?.booking_date || !b?.end_date) return 0;
  const a = new Date(String(b.booking_date).slice(0, 10) + 'T00:00:00Z');
  const z = new Date(String(b.end_date).slice(0, 10) + 'T00:00:00Z');
  return Math.max(0, Math.round((z - a) / 86400000));
}

// The request waiting on a booking, or null.
export function rescheduleRequest(b) {
  if (!b?.reschedule_requested_at) return null;
  return {
    by: b.reschedule_requested_by === 'host' ? 'host' : 'parent',
    date: b.reschedule_new_date,
    time: b.reschedule_new_time,
    endDate: b.reschedule_new_end_date,
    reason: b.reschedule_reason || '',
    at: b.reschedule_requested_at,
  };
}

// When a request stops being valid: a day after it was made, or when the original time arrives.
export function rescheduleExpiresAt(b) {
  const asked = b?.reschedule_requested_at ? new Date(b.reschedule_requested_at).getTime() : null;
  if (!asked) return null;
  const start = serviceStartTime(b)?.getTime();
  const day = asked + RESCHEDULE_EXPIRY_HOURS * HOUR;
  return new Date(start && start < day ? start : day);
}

// Can this person ask to move the booking? A parent needs a day's notice; after that the
// cancellation policy applies. A host can ask any time before the start.
export function canRequestReschedule(b, role, now = new Date()) {
  if (!b || !['pending', 'confirmed'].includes(b.status)) return false;
  if (b.reschedule_requested_at || b.cancel_requested_at || b.no_show_reported_at) return false;
  if ((b.reschedule_count || 0) >= RESCHEDULE_MAX) return false;
  const start = serviceStartTime(b);
  if (!start) return false;
  const ahead = start.getTime() - now.getTime();
  if (ahead <= 0) return false;
  return role === 'host' ? true : ahead >= PARENT_NOTICE_HOURS * HOUR;
}

// Past the grace period with nobody having started: either side may report the other.
export function noShowEligible(b, now = new Date()) {
  if (!b || b.status !== 'confirmed' || b.start_verified_at || b.no_show_reported_at || b.cancel_requested_at) return false;
  const start = serviceStartTime(b);
  if (!start) return false;
  const late = now.getTime() - start.getTime();
  return late >= NO_SHOW_WAIT_MIN * MIN && late <= NO_SHOW_WINDOW_HOURS * HOUR;
}

export const noShowReported = (b) => !!b?.no_show_reported_at && b.status === 'confirmed';

// What an admin has to decide: a report the two sides disagree about, or a booking still
// unstarted 45 minutes after its start (the hourly check has asked the admins to look).
export const ADMIN_ALERT_MIN = 45;
export function needsNoShowReview(b, now = new Date()) {
  if (!b || b.status !== 'confirmed' || b.start_verified_at || b.cancel_requested_at) return false;
  if (b.no_show_reported_at) return true;
  const start = serviceStartTime(b);
  if (!start) return false;
  const late = now.getTime() - start.getTime();
  return late >= ADMIN_ALERT_MIN * MIN && late <= NO_SHOW_WINDOW_HOURS * HOUR;
}
