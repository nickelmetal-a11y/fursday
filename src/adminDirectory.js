// Numbers for the admin Hosts and Parents tables. Both use the latest bookings the panel loaded,
// so for a very busy person they show what happened recently, not all time.
import { sitterNetPaise } from './adminInsights';
import { foundingEnded, foundingPctOf } from './foundingTiers';

const latest = (dates) => dates.filter(Boolean).sort().pop() || null;

export function hostStats(sitter, bookings = []) {
  const mine = bookings.filter(b => b.sitter_id === sitter.id);
  const done = mine.filter(b => b.status === 'completed');
  return {
    earnedPaise: done.reduce((sum, b) => sum + sitterNetPaise(b, sitter), 0),
    lastJob: latest(done.map(b => b.booking_date || b.created_at)),
    open: mine.filter(b => b.status === 'pending').length,
  };
}

export function parentStats(userId, bookings = []) {
  const mine = bookings.filter(b => b.pet_parent_id === userId);
  const done = mine.filter(b => b.status === 'completed');
  const cancelled = mine.filter(b => b.status === 'cancelled').length;
  return {
    total: mine.length,
    completed: done.length,
    cancelled,
    cancelRate: mine.length ? Math.round((cancelled / mine.length) * 100) : 0,
    bookedPaise: done.reduce((sum, b) => sum + (b.gross_amount_paise || 0), 0),
    upcoming: mine.filter(b => ['pending', 'confirmed', 'active'].includes(b.status)).length,
    lastBooking: latest(mine.map(b => b.booking_date || b.created_at)),
  };
}

export const HOST_TYPE = { sitter: 'Walk', boarding: 'Home boarding', both: 'Walk + boarding' };
export const hostType = (s) => HOST_TYPE[s.provider_type] || HOST_TYPE.sitter;

// "0% until 10 Mar 2027", "5% until ...", or "15%" for everyone else (including a host whose Founding period ended).
export function commissionText(sitter, fmtDate, at = Date.now()) {
  const pct = foundingPctOf(sitter, at);
  if (pct == null) return foundingEnded(sitter, at) ? '15% (Founding ended)' : '15%';
  return pct + '%' + (sitter.founding_until ? ' until ' + fmtDate(sitter.founding_until) : ' (Founding)');
}
