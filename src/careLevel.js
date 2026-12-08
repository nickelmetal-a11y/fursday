// Care level: a quiet five-step indicator at the top of Home (parents) and Jobs (hosts).
// Parents climb with completed bookings. Hosts climb with completed jobs, on the same
// thresholds the host header has always used (25, 75, 150, 300). These are recognition
// levels only, never commission tiers: Fursday's commission does not depend on them
// (see Terms section 7 and the Founding Host tiers).
export const CARE_LEVELS = {
  parent: [
    { min: 0, key: 'care_parent1' },
    { min: 1, key: 'care_parent2' },
    { min: 3, key: 'care_parent3' },
    { min: 8, key: 'care_parent4' },
    { min: 15, key: 'care_parent5' },
  ],
  host: [
    { min: 0, key: 'care_host1' },
    { min: 25, key: 'care_host2' },
    { min: 75, key: 'care_host3' },
    { min: 150, key: 'care_host4' },
    { min: 300, key: 'care_host5' },
  ],
};

export function careLevel(role, completed) {
  const steps = CARE_LEVELS[role] || CARE_LEVELS.parent;
  const done = Math.max(0, Math.floor(Number(completed) || 0));
  let index = 0;
  steps.forEach((s, i) => { if (done >= s.min) index = i; });
  const next = steps[index + 1] || null;
  const floor = steps[index].min;
  return {
    index,
    level: index + 1,
    total: steps.length,
    key: steps[index].key,
    nextKey: next ? next.key : null,
    toNext: next ? next.min - done : 0,
    pct: next ? Math.round(((done - floor) / (next.min - floor)) * 100) : 100,
    completed: done,
  };
}
