import { reportNoHost } from './paymentsClient';
import { trackEvent } from './growth';

// A parent looked for a host and none was available: log it and tell the Fursday team (once per search per session).
// Measurement and alerts must never get in the way, so every failure is swallowed.
export async function tellTeamNoHost({ context, city, service, pet, userId = null }) {
  try {
    const key = 'fursday_nohost_' + [context, city, service, pet].join('|');
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch (e) { /* private window: send anyway */ }
  try {
    await trackEvent('no_host', { userId, meta: { context, city, service, pet } });
    await reportNoHost({ context, city, service, pet });
  } catch (e) { /* the team can still see the event or the next search */ }
}
