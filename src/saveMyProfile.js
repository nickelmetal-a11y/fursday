import { supabase } from './supabase';

// Update, then insert if there is no row yet. Not upsert: since migration 031
// the app cannot read users.email/phone, and Postgres refuses an upsert
// (ON CONFLICT DO UPDATE) that writes a column the caller cannot read.
export async function saveMyProfile(id, fields, email) {
  const { data, error } = await supabase.from('users').update(fields).eq('id', id).select('id');
  if (error) return { error };
  if (data?.length) return { error: null };
  const { error: insertError } = await supabase.from('users').insert({ id, email, ...fields });
  return { error: insertError };
}
