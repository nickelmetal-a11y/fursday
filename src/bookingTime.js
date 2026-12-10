// A booking's date is an IST calendar day and its time_slot reads '7:00 AM' or '07:00'.
// The same rules as api/payments/_lib.js (istTime, scheduledEnd), used for calendar entries.
const HOUR = 3600e3;
const WALK_MINUTES = { walk30: 30, walk60: 60 };

export function istTime(date, slot) {
  if (!date) return null;
  const m = String(slot || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  let h = m ? parseInt(m[1], 10) : 0;
  const min = m ? m[2] : '00';
  if (m && m[3]) { const pm = m[3].toUpperCase() === 'PM'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  const d = new Date(String(date).slice(0, 10) + 'T' + String(h).padStart(2, '0') + ':' + min + ':00+05:30');
  return Number.isNaN(d.getTime()) ? null : d;
}

export const serviceStartTime = (b) => istTime(b?.booking_date, b?.time_slot);

export function serviceEndTime(b) {
  const start = serviceStartTime(b);
  if (!start) return null;
  if (['boarding', 'housesit'].includes(b.service_type) && b.end_date) return istTime(b.end_date, b.time_slot);
  if (b.service_type === 'daycare') return b.pickup_time ? istTime(b.booking_date, b.pickup_time) : new Date(start.getTime() + 8 * HOUR);
  return new Date(start.getTime() + (WALK_MINUTES[b.service_type] || 30) * 60000);
}

// Banks need 5 to 7 working days to show a refund; this is the 7th working day after the start.
export function addWorkingDays(from, days) {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left -= 1;
  }
  return d;
}

const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// One calendar entry for a booking. The start code is never put in it: calendars are synced and shared.
export function calendarEvent(b, { title, details }) {
  const start = serviceStartTime(b);
  const end = serviceEndTime(b);
  if (!start || !end) return null;
  const location = [b.address_flat, b.address_tower, b.address_society, b.address_area].filter(Boolean).join(', ');
  return { title, details, location, start, end: end.getTime() > start.getTime() ? end : new Date(start.getTime() + 30 * 60000), uid: b.id || b.booking_ref };
}

export function googleCalendarUrl(ev) {
  const q = [
    ['action', 'TEMPLATE'], ['text', ev.title], ['dates', stamp(ev.start) + '/' + stamp(ev.end)],
    ['details', ev.details || ''], ['location', ev.location || ''],
  ];
  return 'https://calendar.google.com/calendar/render?' + q.map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
}

const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// Lines over 75 characters are folded onto continuation lines that start with a space (RFC 5545).
const fold = (line) => line.length <= 74 ? line : line.match(/.{1,74}/g).join('\r\n ');

export function icsText(ev, { reminder } = {}) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fursday//Bookings//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', 'UID:' + ev.uid + '@fursday.in', 'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + stamp(ev.start), 'DTEND:' + stamp(ev.end), 'SUMMARY:' + esc(ev.title),
    'DESCRIPTION:' + esc(ev.details), ...(ev.location ? ['LOCATION:' + esc(ev.location)] : []),
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(reminder || ev.title), 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}
