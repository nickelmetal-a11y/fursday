import { idOnFile } from './hostId';

// The phone number the admin panel loads for each host (users.phone, through get_user_contact).
const phoneOnFile = (s) => {
  const digits = String(s.users?.phone ?? s.phone ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(ten);
};

// What a host must have filled in before approval (required) and what makes the
// profile stronger (not blocking). `ask` is the plain-language line sent to the host.
// Required (owner, 2026-12-31): photo, phone number, ID details, KYC approved, UPI, a priced service, base area.
export function hostChecklist(s, phoneVerifiedAt) {
  const services = (s.sitter_services || []).filter(sv => sv.is_active !== false && sv.price_paise > 0);
  const boarding = s.provider_type === 'boarding' || s.provider_type === 'both';
  const items = [
    { id: 'photo', label: 'Profile photo', required: true, done: !!s.profile_photo_url, ask: 'a clear profile photo of your face' },
    { id: 'phone', label: 'Phone number', required: true, done: phoneOnFile(s), ask: 'your phone number (Settings)' },
    { id: 'id', label: 'ID document', required: true, done: !!idOnFile(s), ask: 'your PAN, driving licence or voter ID number (Edit Profile)' },
    { id: 'kyc', label: 'KYC (ID photo and selfie)', required: true, done: !!s.aadhaar_verified, ask: 'your KYC: a photo of your ID and a selfie (Edit Profile)' },
    { id: 'upi', label: 'UPI ID for payouts', required: true, done: !!(s.upi_id || '').trim(), ask: 'your UPI ID for payouts (Edit Profile, Payout tab)' },
    { id: 'services', label: 'Services and prices', required: true, done: services.length > 0, ask: 'at least one service with a price' },
    { id: 'area', label: 'Base area', required: true, done: !!(s.base_area || s.base_pincode), ask: 'your base area and how far you travel' },
    { id: 'phoneVerified', label: 'Phone verified', required: false, done: !!phoneVerifiedAt, ask: 'verify your phone number in Settings' },
    { id: 'bio', label: 'About you (bio)', required: false, done: (s.bio || '').trim().length >= 20, ask: 'an About you section of at least a couple of sentences' },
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
