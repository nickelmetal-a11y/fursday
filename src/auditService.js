import { supabase } from './supabase';

export const logAdminAction = async (adminId, action, resourceType, resourceId, oldValue = null, newValue = null, reason = null) => {
  try {
    const userAgent = navigator.userAgent;

    // Supabase resolves {data, error} on an RLS/DB failure rather than
    // throwing, so the fallback write below only ever fired for a genuine
    // thrown exception (e.g. a network failure) — a denied insert (a real
    // possibility now that admin_audit_logs has a real INSERT policy, see
    // migration 021) was silently swallowed with zero record of it.
    const { error } = await supabase.from('admin_audit_logs').insert({
      admin_id: adminId,
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      old_value: oldValue ? JSON.stringify(oldValue) : null,
      new_value: newValue ? JSON.stringify(newValue) : null,
      reason,
      user_agent: userAgent,
      status: 'success',
    });
    if (error) throw error;
  } catch (error) {
    console.error('Failed to log admin action:', error);
    // Log error but don't throw - don't block user action if logging fails
    await supabase.from('admin_audit_logs').insert({
      admin_id: adminId,
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      status: 'error',
      error_message: error.message,
      user_agent: navigator.userAgent,
    }).catch(e => console.error('Critical: Failed to log action error', e));
  }
};

export const logAdminActionFailed = async (adminId, action, resourceType, resourceId, errorMessage) => {
  try {
    const { error } = await supabase.from('admin_audit_logs').insert({
      admin_id: adminId,
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      status: 'failed',
      error_message: errorMessage,
      user_agent: navigator.userAgent,
    });
    if (error) throw error;
  } catch (error) {
    console.error('Failed to log admin error action:', error);
  }
};

// Helper functions for specific actions
export const logSitterApproved = (adminId, sitterId) => logAdminAction(adminId, 'approve_sitter', 'sitter_profiles', sitterId, { status: 'pending' }, { status: 'active' });
export const logSitterRejected = (adminId, sitterId) => logAdminAction(adminId, 'reject_sitter', 'sitter_profiles', sitterId, { status: 'pending' }, { status: 'rejected' });
export const logSitterNeedsChanges = (adminId, sitterId, notes) => logAdminAction(adminId, 'request_sitter_changes', 'sitter_profiles', sitterId, { status: 'pending' }, { status: 'needs_changes' }, notes);
export const logSitterSuspended = (adminId, sitterId, suspended, reason = null) => logAdminAction(adminId, suspended ? 'suspend_sitter' : 'reinstate_sitter', 'sitter_profiles', sitterId, null, null, reason);
export const logTopSitterToggled = (adminId, sitterId, isTopSitter) => logAdminAction(adminId, 'toggle_top_sitter', 'sitter_profiles', sitterId, { is_top_sitter: !isTopSitter }, { is_top_sitter: isTopSitter });
export const logHomePhotosReviewed = (adminId, sitterId, reviewed, note) => logAdminAction(adminId, reviewed ? 'review_home_photos' : 'remove_home_photos_review', 'sitter_profiles', sitterId, null, null, note);
export const logHostVerified = (adminId, sitterId, verified, note) => logAdminAction(adminId, verified ? 'grant_fursday_verified' : 'remove_fursday_verified', 'sitter_profiles', sitterId, { fursday_verified: !verified }, { fursday_verified: verified }, note);
export const logPayoutMarkedPaid = (adminId, bookingId, amount) => logAdminAction(adminId, 'mark_payout_paid', 'bookings', bookingId, { payout_status: 'pending' }, { payout_status: 'paid' }, `Marked Rs.${amount} as paid`);
