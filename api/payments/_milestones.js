// Host milestones (migration 051), run by the hourly sweep. The ladder is mirrored in
// src/hostMilestones.js for the host's progress card; a test keeps the two in step.
// "Business" is the host's own price (before Fursday's commission, tips left out) of
// completed bookings whose payout is ready or paid: refunded or disputed jobs never count.
const L = require('./_lib');

const RS = 100;
const LADDER = [
  { key: 'profile_complete', badge: 'profile_complete', creditPaise: 50 * RS },
  { key: 'first_job', badge: 'first_job' },
  { key: 'loved_by_pets', badge: 'loved_by_pets' },
  { key: 'business_500', badge: 'rising_host', unlock: true },
  { key: 'business_2000', badge: 'regular_host', businessPaise: 2000 * RS, creditPaise: 50 * RS },
  { key: 'business_7000', badge: 'trusted_host', businessPaise: 7000 * RS, creditPaise: 100 * RS, clean: true },
  { key: 'business_15000', badge: 'star_host', businessPaise: 15000 * RS, creditPaise: 150 * RS, tellAdmins: true },
];
const TRUSTED_MIN_RATING = 4.3, TRUSTED_RATING_AFTER = 3;
const DEFAULT_UNLOCK_RS = 500, DEFAULT_EXPIRY_DAYS = 120;
const CHUNK = 40;

const COPY = {
  profile_complete: ['Your profile is complete', 'Well done. You have earned a Rs.50 bonus. It unlocks once you have done Rs.{unlock} of bookings through Fursday, and it is paid with your next payout.'],
  first_job: ['First job done', 'Your first Fursday job is complete. Thank you, and well done.'],
  loved_by_pets: ['Loved by pets', 'You got your first 5-star review.'],
  business_500: ['Rising host', 'You have done Rs.{unlock} of bookings through Fursday.'],
  business_2000: ['Regular host', 'Rs.2,000 of bookings done. A Rs.50 bonus is yours, paid with your next payout.'],
  business_7000: ['Trusted host', 'Rs.7,000 of bookings with a clean record. You are a Trusted host now, with a Rs.100 bonus paid with your next payout.'],
  business_15000: ['Star host', 'Rs.15,000 of bookings done. You are a Star host, with a Rs.150 bonus paid with your next payout.'],
};

const chunks = (list) => { const out = []; for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK)); return out; };
async function inList(table, select, column, ids, extra = '') {
  const rows = [];
  for (const part of chunks(ids)) rows.push(...(await L.rest(table + '?select=' + select + '&' + column + '=in.(' + part.join(',') + ')' + extra) || []));
  return rows;
}
const fill = (text, unlockRs) => text.replace('{unlock}', String(unlockRs));
const rupees = (paise) => 'Rs.' + Math.round(paise / RS);

async function hostMilestones(now) {
  const out = { awarded: 0, unlocked: 0, expired: 0 };
  const hosts = await L.rest('sitter_profiles?select=id,user_id,badges,avg_rating,review_count&status=eq.active');
  if (!hosts?.length) return out;

  const settings = {};
  for (const r of await L.rest('app_settings?select=key,value&key=in.(bonus_unlock_business_rs,bonus_expiry_days)') || []) settings[r.key] = Number(r.value);
  const unlockRs = settings.bonus_unlock_business_rs > 0 ? settings.bonus_unlock_business_rs : DEFAULT_UNLOCK_RS;
  const unlockPaise = unlockRs * RS;
  const expiryMs = (settings.bonus_expiry_days > 0 ? settings.bonus_expiry_days : DEFAULT_EXPIRY_DAYS) * 24 * L.HOUR;

  const sitterIds = hosts.map(h => h.id), userIds = hosts.map(h => h.user_id);
  const jobs = await inList('bookings', 'sitter_id,status,service_type,sitter_payout_paise,tip_paise,payout_status', 'sitter_id', sitterIds, '&status=eq.completed');
  const rows = await inList('host_milestones', '*', 'sitter_id', sitterIds);
  const fiveStar = new Set((await inList('reviews', 'sitter_id', 'sitter_id', sitterIds, '&rating=eq.5')).map(r => r.sitter_id));
  const people = new Map((await inList('users', 'id,name,phone_verified_at', 'id', userIds)).map(u => [u.id, u]));
  let disputes = [];
  try { disputes = await inList('disputes', 'reported_user_id,status', 'reported_user_id', userIds); } catch { /* before migration 021 */ }
  const underDispute = new Set(disputes.filter(d => !L.CLOSED_DISPUTE.includes(d.status)).map(d => d.reported_user_id));

  for (const h of hosts) {
    const mine = jobs.filter(b => b.sitter_id === h.id && b.service_type !== 'meet_greet');
    const business = mine.filter(b => ['ready', 'paid'].includes(b.payout_status))
      .reduce((a, b) => a + Math.max(0, (b.sitter_payout_paise || 0) - (b.tip_paise || 0)), 0);
    const have = new Map(rows.filter(r => r.sitter_id === h.id).map(r => [r.key, r]));
    const badges = new Set(h.badges || []);
    const reached = [];

    const clean = !underDispute.has(h.user_id) && !((h.review_count || 0) >= TRUSTED_RATING_AFTER && Number(h.avg_rating) < TRUSTED_MIN_RATING);
    const met = {
      profile_complete: !!people.get(h.user_id)?.phone_verified_at,
      first_job: mine.length > 0,
      loved_by_pets: fiveStar.has(h.id),
    };
    for (const step of LADDER) {
      if (have.has(step.key)) continue;
      const ok = step.key in met ? met[step.key]
        : business >= (step.unlock ? unlockPaise : step.businessPaise) && (!step.clean || clean);
      if (!ok) continue;
      const open = business >= unlockPaise;
      const row = {
        sitter_id: h.id, user_id: h.user_id, key: step.key, credit_paise: step.creditPaise || 0,
        credit_status: step.creditPaise ? (open ? 'unlocked' : 'locked') : null,
        unlocked_at: step.creditPaise && open ? new Date(now).toISOString() : null,
        expires_at: step.creditPaise && !open ? new Date(now + expiryMs).toISOString() : null,
      };
      await L.rest('host_milestones', 'POST', row, 'return=minimal');
      have.set(step.key, row);
      badges.add(step.badge);
      reached.push(step);
      out.awarded++;
    }
    if (reached.length) await L.rest('sitter_profiles?id=eq.' + encodeURIComponent(h.id), 'PATCH', { badges: [...badges] }, 'return=minimal');
    for (const step of reached) {
      const [title, body] = COPY[step.key];
      await L.notify(h.user_id, 'milestone_reached', title, fill(body, unlockRs));
      if (step.tellAdmins) {
        for (const a of await L.rest('users?select=id&is_admin=eq.true') || []) {
          await L.notify(a.id, 'milestone_reached', 'Star host: ' + (people.get(h.user_id)?.name || 'a host'), 'This host reached Rs.15,000 of bookings. Feature them on Instagram, and pay their Rs.150 bonus in Payouts.');
        }
      }
    }

    // Locked bonuses open once the business target is reached, and lapse after the expiry.
    const locked = [...have.values()].filter(r => r.credit_status === 'locked' && r.id);
    if (business >= unlockPaise && locked.length) {
      for (const r of locked) await L.rest('host_milestones?id=eq.' + encodeURIComponent(r.id), 'PATCH', { credit_status: 'unlocked', unlocked_at: new Date(now).toISOString(), expires_at: null }, 'return=minimal');
      const total = locked.reduce((a, r) => a + r.credit_paise, 0);
      await L.notify(h.user_id, 'bonus_unlocked', rupees(total) + ' bonus unlocked', 'You have done ' + rupees(unlockPaise) + ' of bookings. Your bonus is paid with your next payout.');
      out.unlocked++;
    } else {
      for (const r of locked.filter(x => x.expires_at && new Date(x.expires_at).getTime() < now)) {
        await L.rest('host_milestones?id=eq.' + encodeURIComponent(r.id), 'PATCH', { credit_status: 'expired' }, 'return=minimal');
        await L.notify(h.user_id, 'bonus_expired', rupees(r.credit_paise) + ' bonus expired', 'The bonus was not unlocked in time. Your badges and your profile are unaffected, and new milestones still earn bonuses.');
        out.expired++;
      }
    }
  }
  return out;
}

module.exports = { hostMilestones, LADDER, TRUSTED_MIN_RATING, TRUSTED_RATING_AFTER, DEFAULT_UNLOCK_RS, DEFAULT_EXPIRY_DAYS };
