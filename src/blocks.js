import { supabase } from './supabase';

// [value stored in content_reports.reason, i18n key]
export const REPORT_REASONS = [
  ['abusive', 'report_reasonAbusive'],
  ['harassment', 'report_reasonHarass'],
  ['inappropriate', 'report_reasonInappropriate'],
  ['fake', 'report_reasonFake'],
  ['unsafe', 'report_reasonUnsafe'],
  ['spam', 'report_reasonSpam'],
  ['other', 'report_reasonOther'],
];

// Before migration 056 the table is missing; an empty list keeps every screen working.
export async function loadBlockedIds(myId) {
  if (!myId) return new Set();
  try {
    const { data, error } = await supabase.from('user_blocks').select('blocked_id').eq('blocker_id', myId);
    if (error) return new Set();
    return new Set((data || []).map((r) => r.blocked_id));
  } catch {
    return new Set();
  }
}

export async function blockUser(myId, targetId) {
  const { error } = await supabase.from('user_blocks').insert({ blocker_id: myId, blocked_id: targetId });
  return { error: error && error.code !== '23505' ? error : null };
}

export async function unblockUser(myId, targetId) {
  const { error } = await supabase.from('user_blocks').delete().eq('blocker_id', myId).eq('blocked_id', targetId);
  return { error: error || null };
}

export async function sendReport({ reporterId, reportedUserId, kind, refId, reason, details }) {
  const { error } = await supabase.from('content_reports').insert({
    reporter_id: reporterId,
    reported_user_id: reportedUserId || null,
    kind,
    ref_id: refId ? String(refId) : null,
    reason,
    details: details && details.trim() ? details.trim().slice(0, 500) : null,
  });
  return { error: error || null };
}
