// The host milestone ladder as the app shows it. The server job that awards these is
// api/payments/_milestones.js; hostMilestones.test.js keeps the two in step.
// "Business" = the host's own price (before commission, tips left out) of completed
// bookings whose payout is ready or paid.
export const UNLOCK_RS = 500;
export const EXPIRY_DAYS = 120;

export const LADDER = [
  { key: 'profile_complete', badge: 'profile_complete', creditRs: 50, hintKey: 'journey_hintProfile' },
  { key: 'first_job', badge: 'first_job', hintKey: 'journey_hintFirstJob' },
  { key: 'loved_by_pets', badge: 'loved_by_pets', hintKey: 'journey_hintLoved' },
  { key: 'business_500', badge: 'rising_host', businessRs: UNLOCK_RS },
  { key: 'business_2000', badge: 'regular_host', businessRs: 2000, creditRs: 50 },
  { key: 'business_7000', badge: 'trusted_host', businessRs: 7000, creditRs: 100 },
  { key: 'business_15000', badge: 'star_host', businessRs: 15000, creditRs: 150 },
];

export const BUSINESS_STEPS = LADDER.filter(s => s.businessRs);

export function businessPaise(bookings) {
  return (bookings || [])
    .filter(b => b.status === 'completed' && b.service_type !== 'meet_greet' && ['ready', 'paid'].includes(b.payout_status))
    .reduce((a, b) => a + Math.max(0, (b.sitter_payout_paise || 0) - (b.tip_paise || 0)), 0);
}

// Totals of the bonus balance by state, in rupees.
export function bonusBalance(milestones) {
  const sum = (status) => (milestones || []).filter(m => m.credit_status === status).reduce((a, m) => a + (m.credit_paise || 0), 0) / 100;
  return { locked: sum('locked'), unlocked: sum('unlocked'), paid: sum('paid'), expired: sum('expired') };
}

export const nextBusinessStep = (businessRs) => BUSINESS_STEPS.find(s => businessRs < s.businessRs) || null;

// Shown on cards so a Trusted or Star host ranks a little higher, all else equal.
export const BADGE_SCORE = { star_host: 3, trusted_host: 3, regular_host: 2, rising_host: 1, profile_complete: 1 };
export const badgeScore = (badges) => (badges || []).reduce((a, b) => Math.max(a, BADGE_SCORE[b] || 0), 0);

// The few badges worth showing on a card: the highest business badge, then the others.
const BUSINESS_BADGES = ['star_host', 'trusted_host', 'regular_host', 'rising_host'];
export function cardBadges(badges) {
  const have = badges || [];
  const top = BUSINESS_BADGES.find(b => have.includes(b));
  return [top, have.includes('loved_by_pets') && 'loved_by_pets', have.includes('profile_complete') && 'profile_complete'].filter(Boolean);
}
