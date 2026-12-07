// Founding Host tiers (migration 052). Batch 1 and batch 2 each have a number of slots, a commission
// rate and a length in months; all three are app_settings rows (Admin -> Settings -> Founding Hosts).
// The rate and end date are copied onto the host when the perk is granted.
export const STANDARD_COMMISSION_PCT = 15;

export const FOUNDING_DEFAULTS = {
  founding_tier1_slots: '10', founding_tier1_pct: '0', founding_tier1_months: '3',
  founding_tier2_slots: '10', founding_tier2_pct: '5', founding_tier2_months: '3',
};

const whole = (v, fallback) => (/^\d+$/.test(String(v ?? '').trim()) ? parseInt(v, 10) : fallback);

export function foundingConfig(rows) {
  const v = { ...FOUNDING_DEFAULTS, ...Object.fromEntries((rows || []).filter(r => r.value !== '' && r.value != null).map(r => [r.key, r.value])) };
  const tier = (n) => ({
    tier: n,
    slots: whole(v['founding_tier' + n + '_slots'], parseInt(FOUNDING_DEFAULTS['founding_tier' + n + '_slots'], 10)),
    pct: whole(v['founding_tier' + n + '_pct'], parseInt(FOUNDING_DEFAULTS['founding_tier' + n + '_pct'], 10)),
    months: whole(v['founding_tier' + n + '_months'], parseInt(FOUNDING_DEFAULTS['founding_tier' + n + '_months'], 10)),
  });
  return [tier(1), tier(2)];
}

// The commission rate a host's NEW bookings get today, or null when no Founding rate applies.
// A host from before 052 has no end date and keeps the old 0%.
export function foundingPctOf(sitter, at = Date.now()) {
  if (!sitter?.is_founding_sitter) return null;
  if (sitter.founding_until && new Date(sitter.founding_until).getTime() <= at) return null;
  return sitter.founding_pct != null ? Number(sitter.founding_pct) : 0;
}

export const foundingEnded = (sitter, at = Date.now()) =>
  !!sitter?.is_founding_sitter && !!sitter.founding_until && new Date(sitter.founding_until).getTime() <= at;

// Slots are used by every host who holds a tier, even after their period ended. Removing the perk frees the slot.
export function foundingUsed(sitters) {
  const used = { 1: 0, 2: 0 };
  (sitters || []).forEach(s => { if (s.is_founding_sitter) used[s.founding_tier === 2 ? 2 : 1] += 1; });
  return used;
}

export function nextFoundingTier(sitters, config) {
  const used = foundingUsed(sitters);
  const open = config.find(t => used[t.tier] < t.slots);
  return open ? open.tier : null;
}

export function foundingPlan(tier, config, from = new Date()) {
  const t = config.find(c => c.tier === tier);
  const until = new Date(from);
  until.setMonth(until.getMonth() + t.months);
  return { founding_tier: t.tier, founding_pct: t.pct, founding_until: until.toISOString() };
}

export const foundingSummary = (config, sitters) => {
  const used = foundingUsed(sitters);
  return config.map(t => 'Batch ' + t.tier + ' (' + t.pct + '% for ' + t.months + (t.months === 1 ? ' month' : ' months') + '): ' + used[t.tier] + '/' + t.slots).join(' · ');
};
