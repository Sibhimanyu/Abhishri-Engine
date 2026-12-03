// Editing a staff member's Arattai number. A person has one number: their staff record's phone
// (functions/src/shared/person.mjs phoneOf; the server's notify.js resolvePhone reads only that).
// Someone with no staff record has nowhere to keep a number until they are added in the Staff
// Directory.

// Stored as E.164 like every other phone (functions/src/shared/phone.mjs); the server reads
// any stored form through its own normalizePhone, so older values keep working.
import { normalizePhone } from '../../../functions/src/shared/phone.mjs';
import { phoneProblem } from './phoneFields';

/**
 * What to write to save `input` (blank clears) for a row from listStaffNotificationRecipients:
 * { staff: { id, phone } } or { error }.
 */
export function planPhoneChange(row, input) {
  const typed = String(input || '').trim();
  const problem = typed ? phoneProblem(typed, { multiple: false }) : null;
  if (problem) return { error: problem };
  const phone = typed ? normalizePhone(typed) : '';
  if (typed && !phone) return { error: 'Enter a mobile number.' };
  if (!row.staffId) return { error: 'This person has no staff record. Add them in the Staff Directory first.' };
  return { staff: { id: row.staffId, phone } };
}
