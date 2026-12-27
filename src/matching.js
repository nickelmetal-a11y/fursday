// "Why this host fits {pet}": plain rules over data we already store. A reason appears only when a real
// signal overlaps; nothing is invented, and a pair with no overlap gets no reasons at all.
//   pet  = a pet_profiles row (energy_level, behavior_strangers, behavior_leash, size, is_puppy, age_years, ...)
//   host = a card from toSitterCard (highlights, home_details, provider_type, requiresVaccination)

const SHY = ['shy', 'cautious'];
const isPuppy = (pet) => !!pet.is_puppy || (pet.age_years != null && pet.age_years !== '' && Number(pet.age_years) < 1);
const isSenior = (pet) => Number(pet.age_years) >= 8;
const vaccinationValid = (pet, today) => !!pet.vaccination_cert_url && !!pet.vaccinated_until && String(pet.vaccinated_until).slice(0, 10) >= today;

export function matchReasons(pet, host, today = new Date().toISOString().slice(0, 10)) {
  const none = { good: [], ask: [], score: 0 };
  if (!pet || !host) return none;
  const home = host.home_details || {};
  const highlights = host.highlights || [];
  const boarding = host.provider_type === 'boarding' || host.provider_type === 'both';
  const vars = { pet: pet.name || '' };
  const good = [];
  const ask = [];
  const add = (list, id) => list.push({ id, key: (list === good ? 'match_' : 'ask_') + id, vars });

  const sizes = Array.isArray(home.sizes) ? home.sizes : [];
  const nervous = SHY.includes(pet.behavior_strangers) || pet.behavior_leash === 'reactive';

  if (host.requiresVaccination) add(vaccinationValid(pet, today) ? good : ask, vaccinationValid(pet, today) ? 'vaccOk' : 'vacc');
  if (boarding && pet.size && sizes.length) add(sizes.includes(pet.size) ? good : ask, 'size');
  if (isPuppy(pet) && highlights.includes('Puppies')) add(good, 'puppy');
  if (isSenior(pet) && highlights.includes('Senior dogs')) add(good, 'senior');
  if (String(pet.medication_notes || '').trim() && highlights.includes('Medication')) add(good, 'medication');
  if (['large', 'giant'].includes(pet.size) && highlights.includes('Large breeds') && !good.some(r => r.id === 'size')) add(good, 'large');
  if (boarding && SHY.includes(pet.behavior_strangers) && home.kids === 'none') add(good, 'noKids');
  if (boarding && nervous && home.other_pets === 'none') add(good, 'noOtherPets');
  if (boarding && nervous && ['dogs', 'cats', 'both'].includes(home.other_pets) && (pet.behavior_strangers === 'cautious' || pet.behavior_leash === 'reactive')) add(ask, 'otherPets');
  if (boarding && home.someone_home === 'all_day' && (isPuppy(pet) || isSenior(pet) || SHY.includes(pet.behavior_strangers))) add(good, 'homeAllDay');
  if (boarding && pet.energy_level === 'hyper' && Array.isArray(home.outdoor) && (home.outdoor.includes('garden') || home.outdoor.includes('park_nearby'))) add(good, 'outdoor');

  return { good: good.slice(0, 3), ask: ask.slice(0, 2), score: good.length * 10 - ask.length * 6 };
}
