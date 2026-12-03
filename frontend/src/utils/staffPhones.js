// Editing a staff member's Arattai number. The server picks a number in this order
// (functions/src/arattai/notify.js resolvePhone): an override in configs/arattai_notify
// phoneMap, then the staff record, then the user account. So the number belongs on the staff
// record when the person has one; an override is only for people without a staff record, and an
// existing override must be dropped when the staff record is written, or it would keep winning.

// Stored as E.164 like every other phone (functions/src/shared/phone.mjs); the server reads
// any stored form through its own normalizePhone, so older values keep working.
import { normalizePhone } from '../../../functions/src/shared/phone.mjs';
import { phoneProblem } from './phoneFields';

const SOURCES = { override: 'set here', 'staff record': 'staff record', 'user account': 'user account' };
export const phoneSourceLabel = (source) => SOURCES[source] || '';

/**
 * What to write to save `input` (blank clears) for a row from listStaffNotificationRecipients:
 * { staff: { id, phone } | null, override: { email, phone | null } | null } or { error }.
 */
export function planPhoneChange(row, input) {
  const typed = String(input || '').trim();
  const problem = typed ? phoneProblem(typed, { multiple: false }) : null;
  if (problem) return { error: problem };
  const phone = typed ? normalizePhone(typed) : '';
  if (typed && !phone) return { error: 'Enter a mobile number.' };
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
