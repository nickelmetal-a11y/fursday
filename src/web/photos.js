// Stock photos (Unsplash licence, free for commercial use). Credits: public/web/photos/CREDITS.md.
// They show pets only and never imply a person or pet is a Fursday host or customer. Dogs only (owner, 2026-12-28).
const base = '/web/photos/';

export const PHOTOS = {
  corgi: { src: base + 'corgi-yorkie.jpg', alt: 'A corgi and a small terrier trotting down a dirt path at sunset' },
  walk: { src: base + 'city-walk.jpg', alt: 'A happy spotted pet on a city pavement during a walk' },
  beagle: { src: base + 'beagle-smile.jpg', alt: 'A smiling beagle with its tongue out' },
  spaniel: { src: base + 'spaniel-park.jpg', alt: 'A brown spaniel looking happy on a wooded trail' },
  golden: { src: base + 'golden-rose.jpg', alt: 'A golden retriever puppy sitting with a flower in its mouth' },
  terrier: { src: base + 'jack-russell.jpg', alt: 'A tricolour terrier looking at the camera against a pink wall' },
  husky: { src: base + 'husky.jpg', alt: 'A husky with blue eyes and a teal collar' },
  collie: { src: base + 'collie-beach.jpg', alt: 'A fluffy collie smiling on a beach' },
};

// Small square crops of the photos above for the Home service tiles (320px, about 17 KB each).
export const SERVICE_PHOTOS = {
  walk30: base + 'svc-walk.jpg',
  boarding: base + 'svc-boarding.jpg',
  daycare: base + 'svc-daycare.jpg',
  broadcast: base + 'svc-ask.jpg',
};
