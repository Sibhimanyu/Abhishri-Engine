// Saving phone fields from a form. Each changed field is stored as E.164 numbers (see
// toStoredPhones in functions/src/shared/phone.mjs); a field left as it was is saved untouched,
// so opening and saving an old record never rewrites or blocks on numbers nobody edited.
import { toStoredPhones, parsePhones } from '../../../functions/src/shared/phone.mjs';

export const PHONE_HELP = 'Use 10 digits for an Indian mobile, or + and the country code for any other number.';

/** The message a phone input shows under itself, or null when it reads cleanly. */
export function phoneProblem(raw, { multiple = true } = {}) {
  const { phones, problems } = parsePhones(raw);
  if (problems.length) return `“${problems[0]}” isn't a number we can use. ${PHONE_HELP}`;
  if (!multiple && phones.length > 1) return 'Enter one number here.';
  return null;
}

/**
 * fields: { key: { label, value, multiple? } } from the form; original: the record as loaded
 * (or {} for a new one). Returns { updates: { key: storedValue }, error } where error names the
 * first changed field that still has a problem.
 */
export function storePhoneFields(fields, original = {}) {
  const updates = {};
  for (const [key, { label, value, multiple = true }] of Object.entries(fields)) {
    const raw = String(value ?? '');
    if (raw.trim() === String(original[key] ?? '').trim()) { updates[key] = original[key] ?? raw; continue; }
    const problem = phoneProblem(raw, { multiple });
    if (problem) return { updates: null, error: `${label}: ${problem}` };
    updates[key] = toStoredPhones(raw).value;
  }
  return { updates, error: null };
}
