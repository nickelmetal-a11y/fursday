import { idOnFile } from './hostId';

// What a host must have filled in before approval (required) and what makes the
// profile stronger (not blocking). `ask` is the plain-language line sent to the host.
export function hostChecklist(s, phoneVerifiedAt) {
  const services = (s.sitter_services || []).filter(sv => sv.is_active !== false && sv.price_paise > 0);
  const boarding = s.provider_type === 'boarding' || s.provider_type === 'both';
  const items = [
    { id: 'photo', label: 'Profile photo', required: true, done: !!s.profile_photo_url, ask: 'a clear profile photo of your face' },
    { id: 'bio', label: 'About you (bio)', required: true, done: (s.bio || '').trim().length >= 20, ask: 'an About you section of at least a couple of sentences' },
    { id: 'id', label: 'ID document', required: true, done: !!idOnFile(s), ask: 'your PAN, driving licence or voter ID number (Edit Profile)' },
    { id: 'kyc', label: 'KYC (ID photo and selfie)', required: true, done: !!s.aadhaar_verified, ask: 'your KYC: a photo of your ID and a selfie (Edit Profile)' },
    { id: 'upi', label: 'UPI ID for payouts', required: true, done: !!(s.upi_id || '').trim(), ask: 'your UPI ID for payouts (Edit Profile, Payout tab)' },
    { id: 'services', label: 'Services and prices', required: true, done: services.length > 0, ask: 'at least one service with a price' },
    { id: 'area', label: 'Base area', required: true, done: !!(s.base_area || s.base_pincode), ask: 'your base area and how far you travel' },
    { id: 'phone', label: 'Phone verified', required: false, done: !!phoneVerifiedAt, ask: 'verify your phone number in Settings' },
    { id: 'headline', label: 'Headline', required: false, done: !!(s.headline || '').trim(), ask: 'a one-line headline' },
    { id: 'experience', label: 'Experience', required: false, done: !!(s.experience_text || s.experience_years), ask: 'your experience with pets' },
    { id: 'languages', label: 'Languages', required: false, done: (s.languages || []).length > 0, ask: 'the languages you speak' },
  ];
  if (boarding) {
    items.push({ id: 'home', label: 'Home details', required: false, done: !!s.home_details && Object.keys(s.home_details).length > 0, ask: 'your home details (Home tab)' });
    items.push({ id: 'home_photos', label: 'Home photos', required: false, done: (s.home_photos || []).length > 0, ask: 'photos of your home' });
  }
  return items;
}

export const missingRequired = (items) => items.filter(i => i.required && !i.done);
export const missingAll = (items) => items.filter(i => !i.done);

export function requestText(items) {
  const must = missingRequired(items);
  const nice = items.filter(i => !i.required && !i.done);
  if (!must.length && !nice.length) return '';
  let text = must.length ? 'Please add before we can approve you: ' + must.map(i => i.ask).join('; ') + '.' : '';
  if (nice.length) text += (text ? ' ' : '') + 'It also helps parents trust you if you add: ' + nice.map(i => i.ask).join('; ') + '.';
  return text + ' Open Edit Profile, add these, and we will review again.';
}
