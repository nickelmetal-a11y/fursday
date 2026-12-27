import { hostChecklist, missingRequired, missingAll, requestText } from './hostChecklist';

const complete = {
  profile_photo_url: 'x.jpg', bio: 'I have looked after dogs for ten years.', id_type: 'pan', id_last4: '234F', aadhaar_verified: true, upi_id: 'a@upi',
  sitter_services: [{ service_type: 'walk', price_paise: 30000, is_active: true }], base_area: 'Baner',
  headline: 'Calm walks', experience_text: '3 years', languages: ['English'],
};

test('a complete host has nothing missing', () => {
  const items = hostChecklist(complete, '2026-01-01');
  expect(missingAll(items)).toEqual([]);
  expect(requestText(items)).toBe('');
});

test('a bare host is missing every required item', () => {
  const items = hostChecklist({ bio: 'short' }, null);
  expect(missingRequired(items).map(i => i.id)).toEqual(['photo', 'bio', 'id', 'kyc', 'upi', 'services', 'area']);
});

test('a host from before migration 053 with only an Aadhaar number still counts as having an ID', () => {
  const { id_type, id_last4, ...legacy } = complete;
  const items = hostChecklist({ ...legacy, aadhaar_number: '123412341234' }, '2026-01-01');
  expect(missingRequired(items)).toEqual([]);
});

test('phone and headline are recommended, not required', () => {
  const items = hostChecklist(complete, null);
  expect(missingRequired(items)).toEqual([]);
  expect(missingAll(items).map(i => i.id)).toEqual(['phone']);
});

test('boarding hosts also need home details and photos', () => {
  const ids = hostChecklist({ ...complete, provider_type: 'boarding' }, 'x').filter(i => !i.done).map(i => i.id);
  expect(ids).toEqual(['home', 'home_photos']);
});

test('KYC is required and stays missing until an admin has approved it', () => {
  const { aadhaar_verified, ...noKyc } = complete;
  expect(missingRequired(hostChecklist(noKyc, 'x')).map(i => i.id)).toEqual(['kyc']);
});

test('request text names the missing required items first', () => {
  const text = requestText(hostChecklist({ ...complete, upi_id: '' }, 'x'));
  expect(text).toMatch(/before we can approve you: your UPI ID/);
});
