// The checks Fursday can honestly show on a host's profile. Each row is done or "not yet"; nothing is guessed.
// `card` is the shape from toSitterCard.
export function hostChecks(card) {
  const rows = [
    { id: 'kyc', done: !!card.verified, at: card.kycAt || null },
    { id: 'phone', done: !!card.phoneVerifiedAt, at: card.phoneVerifiedAt || null },
  ];
  if (card.provider_type === 'boarding' || card.provider_type === 'both') rows.push({ id: 'home', done: !!card.homePhotosReviewedAt, at: card.homePhotosReviewedAt || null });
  rows.push({ id: 'visit', done: !!card.fursdayVerified, at: card.fursdayVerifiedAt || null });
  return rows;
}

export const checksDone = (rows) => rows.filter(r => r.done).length;
