export const INSTAGRAM_URL = 'https://www.instagram.com/fursday4u/';
export const FACEBOOK_URL = '';

export function socialLinks() {
  const out = [];
  if (INSTAGRAM_URL) out.push({ id: 'instagram', url: INSTAGRAM_URL, labelKey: 'social_instagram' });
  if (FACEBOOK_URL) out.push({ id: 'facebook', url: FACEBOOK_URL, labelKey: 'social_facebook' });
  return out;
}
