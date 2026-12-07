import { supabase } from './supabase';

// True when no other account uses this number. Fails open (true) if the check itself
// cannot run, e.g. before migration 050: the database index still refuses a duplicate.
export async function phoneAvailable(phone) {
  try {
    const { data, error } = await supabase.rpc('phone_available', { p: phone });
    if (error) return true;
    return data !== false;
  } catch { return true; }
}

export const isPhoneTaken = (error) =>
  !!error && (error.code === '23505' || /phone_unique|phone_exists/i.test(String(error.code || ''))) &&
  /phone/i.test(String(error.message || '') + String(error.details || '') + String(error.code || ''));
