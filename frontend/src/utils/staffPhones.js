// Editing a staff member's Arattai number. The server picks a number in this order
// (functions/src/arattai/notify.js resolvePhone): an override in configs/arattai_notify
// phoneMap, then the staff record, then the user account. So the number belongs on the staff
// record when the person has one; an override is only for people without a staff record, and an
// existing override must be dropped when the staff record is written, or it would keep winning.

// Same as the server's normalizePhone (functions/src/arattai/provider.js).
export const normalizePhone = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith('0')) return `91${d.slice(1)}`;
  return d;
};

const SOURCES = { override: 'set here', 'staff record': 'staff record', 'user account': 'user account' };
export const phoneSourceLabel = (source) => SOURCES[source] || '';

/**
 * What to write to save `input` (blank clears) for a row from listStaffNotificationRecipients:
 * { staff: { id, phone } | null, override: { email, phone | null } | null } or { error }.
 */
export function planPhoneChange(row, input) {
  const typed = String(input || '').trim();
  const phone = typed ? normalizePhone(typed) : '';
  if (typed && phone.length < 10) return { error: 'Enter at least 10 digits.' };
  if (row.staffId) {
    return {
      staff: { id: row.staffId, phone },
      override: row.overridePhone && row.email ? { email: row.email, phone: null } : null,
    };
  }
  if (!row.email) return { error: 'This person has no email or staff record to save a number on.' };
  if (!phone && !row.overridePhone) return { staff: null, override: null };
  return { staff: null, override: { email: row.email, phone: phone || null } };
}
