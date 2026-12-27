import { matchReasons } from './matching';

const TODAY = '2026-12-27';
const pet = (o = {}) => ({ name: 'Bruno', size: 'medium', energy_level: 'moderate', behavior_strangers: 'friendly', behavior_leash: 'good', age_years: 3, ...o });
const host = (o = {}) => ({ provider_type: 'sitter', highlights: [], home_details: {}, requiresVaccination: false, ...o });
const ids = (r) => ({ good: r.good.map(x => x.id), ask: r.ask.map(x => x.id) });

describe('matchReasons', () => {
  test('no pet or no host gives nothing', () => {
    expect(matchReasons(null, host(), TODAY)).toEqual({ good: [], ask: [], score: 0 });
    expect(matchReasons(pet(), null, TODAY).good).toEqual([]);
  });

  test('no overlap gives no reasons', () => {
    expect(ids(matchReasons(pet(), host(), TODAY))).toEqual({ good: [], ask: [] });
  });

  test('vaccination: good when valid, ask when missing or lapsed, silent when the host does not require it', () => {
    const h = host({ requiresVaccination: true });
    expect(ids(matchReasons(pet({ vaccination_cert_url: 'x', vaccinated_until: '2027-03-01' }), h, TODAY)).good).toEqual(['vaccOk']);
    expect(ids(matchReasons(pet(), h, TODAY)).ask).toEqual(['vacc']);
    expect(ids(matchReasons(pet({ vaccination_cert_url: 'x', vaccinated_until: '2026-01-01' }), h, TODAY)).ask).toEqual(['vacc']);
    expect(ids(matchReasons(pet(), host(), TODAY))).toEqual({ good: [], ask: [] });
  });

  test('size: only for boarding hosts that listed sizes', () => {
    const b = host({ provider_type: 'boarding', home_details: { sizes: ['small', 'medium'] } });
    expect(ids(matchReasons(pet({ size: 'medium' }), b, TODAY)).good).toEqual(['size']);
    expect(ids(matchReasons(pet({ size: 'giant' }), b, TODAY)).ask).toEqual(['size']);
    expect(ids(matchReasons(pet({ size: 'giant' }), host({ home_details: { sizes: ['small'] } }), TODAY))).toEqual({ good: [], ask: [] });
  });

  test('puppy, senior, medication and large-breed highlights', () => {
    expect(ids(matchReasons(pet({ is_puppy: true }), host({ highlights: ['Puppies'] }), TODAY)).good).toEqual(['puppy']);
    expect(ids(matchReasons(pet({ age_years: 9 }), host({ highlights: ['Senior dogs'] }), TODAY)).good).toEqual(['senior']);
    expect(ids(matchReasons(pet({ medication_notes: 'one pill a day' }), host({ highlights: ['Medication'] }), TODAY)).good).toEqual(['medication']);
    expect(ids(matchReasons(pet({ size: 'large' }), host({ highlights: ['Large breeds'] }), TODAY)).good).toEqual(['large']);
    expect(ids(matchReasons(pet({ age_years: 3 }), host({ highlights: ['Senior dogs', 'Puppies'] }), TODAY)).good).toEqual([]);
  });

  test('a shy pet is matched with a quiet home; a reactive pet is asked about other pets', () => {
    const quiet = host({ provider_type: 'boarding', home_details: { kids: 'none', other_pets: 'none', someone_home: 'all_day' } });
    expect(ids(matchReasons(pet({ behavior_strangers: 'shy' }), quiet, TODAY)).good).toEqual(['noKids', 'noOtherPets', 'homeAllDay']);
    const busy = host({ provider_type: 'both', home_details: { other_pets: 'dogs' } });
    expect(ids(matchReasons(pet({ behavior_leash: 'reactive' }), busy, TODAY)).ask).toEqual(['otherPets']);
    expect(ids(matchReasons(pet({ behavior_strangers: 'friendly' }), busy, TODAY)).ask).toEqual([]);
  });

  test('a hyper pet is matched with a garden or park', () => {
    const g = host({ provider_type: 'boarding', home_details: { outdoor: ['garden'] } });
    expect(ids(matchReasons(pet({ energy_level: 'hyper' }), g, TODAY)).good).toEqual(['outdoor']);
    expect(ids(matchReasons(pet({ energy_level: 'lazy' }), g, TODAY)).good).toEqual([]);
  });

  test('at most 3 good and 2 ask lines, score favours good over ask', () => {
    const h = host({ provider_type: 'boarding', requiresVaccination: true, highlights: ['Puppies', 'Medication'], home_details: { sizes: ['small'], kids: 'none', other_pets: 'none', someone_home: 'all_day' } });
    const r = matchReasons(pet({ is_puppy: true, behavior_strangers: 'shy', medication_notes: 'x', size: 'small', vaccination_cert_url: 'x', vaccinated_until: '2027-01-01' }), h, TODAY);
    expect(r.good).toHaveLength(3);
    const worse = matchReasons(pet({ size: 'giant' }), host({ provider_type: 'boarding', requiresVaccination: true, home_details: { sizes: ['small'] } }), TODAY);
    expect(worse.ask).toHaveLength(2);
    expect(worse.score).toBeLessThan(0);
    expect(r.score).toBeGreaterThan(0);
  });
});
