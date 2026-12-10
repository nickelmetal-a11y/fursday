import { useState, useEffect } from 'react';
import { supabase } from './supabase';

// Admin -> Settings -> Online payment (app_settings.online_payments). Anything but 'on', including a
// missing row, means off, so a parent is never sent to a checkout that cannot open. Admins always get true.
export const onlinePaymentsOn = (value) => String(value || '').trim().toLowerCase() === 'on';

// null while loading, then true or false.
export function useOnlinePayments() {
  const [on, setOn] = useState(null);
  useEffect(() => {
    let live = true;
    (async () => {
      let value = null;
      try {
        const { data } = await supabase.from('app_settings').select('key,value').eq('key', 'online_payments');
        value = data && data[0] ? data[0].value : null;
      } catch (e) { /* unknown: treated as off */ }
      let result = onlinePaymentsOn(value);
      // Admin accounts always see the Pay button, so payments can be tested while the switch is off for everyone else.
        // is_admin_account needs no two-factor session (the customer app signs in with an emailed code only).
      if (!result) {
        try { const { data } = await supabase.rpc('is_admin_account'); result = data === true; } catch (e) { /* not an admin */ }
      }
      if (live) setOn(result);
    })();
    return () => { live = false; };
  }, []);
  return on;
}
