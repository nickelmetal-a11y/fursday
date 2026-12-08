import { careLevel, CARE_LEVELS } from './careLevel';

describe('care level', () => {
  test('a parent starts at level 1 and climbs at 1, 3, 8 and 15 completed bookings', () => {
    expect([0, 1, 2, 3, 7, 8, 14, 15, 99].map(n => careLevel('parent', n).level)).toEqual([1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });

  test('a host keeps the thresholds the header always used: 25, 75, 150, 300', () => {
    expect([0, 24, 25, 74, 75, 149, 150, 299, 300].map(n => careLevel('host', n).level)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5]);
  });

  test('progress and what is left to the next level', () => {
    expect(careLevel('host', 50)).toMatchObject({ level: 2, toNext: 25, pct: 50, nextKey: 'care_host3' });
    expect(careLevel('parent', 0)).toMatchObject({ level: 1, toNext: 1, pct: 0, nextKey: 'care_parent2' });
  });

  test('the top level has nothing left to climb', () => {
    expect(careLevel('parent', 40)).toMatchObject({ level: 5, toNext: 0, pct: 100, nextKey: null });
  });

  test('bad input counts as zero, and an unknown role reads as a parent', () => {
    expect(careLevel('parent', undefined).level).toBe(1);
    expect(careLevel('parent', -4).level).toBe(1);
    expect(careLevel('nobody', 3).level).toBe(3);
    expect(CARE_LEVELS.parent).toHaveLength(5);
    expect(CARE_LEVELS.host).toHaveLength(5);
  });
});
