/**
 * Which phone numbers may sign in to the parent portal for a student.
 *
 * Consumed by BOTH sides of the system (same reasoning as feeTx.mjs, which see):
 *   - backend:  functions/src/students/portal.js keeps students/{id}.portalPhones in
 *     step with the record, and answers the portal's reads for a signed-in number
 *   - frontend: the student profile shows admins which numbers currently have access
 *
 * Parents sign in with an SMS code, and Firebase reports the number as E.164
 * (+919876543210). Records hold whatever staff typed: "98765 43210", "098765-43210",
 * "+91 98765 43210", occasionally two numbers in one field. Everything is compared
 * in E.164 so the same phone always means the same parent.
 */

export const PARENT_ROLES = ['father', 'mother'];

/** One typed number as E.164, or null if it isn't a usable mobile number. */
export function normalizePhone(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  let digits = s.replace(/\D/g, '');
  const international = s.startsWith('+') || digits.startsWith('00');
  if (digits.startsWith('00')) digits = digits.slice(2);

  if (!international || digits.startsWith('91')) {
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    // Indian mobile numbers are 10 digits starting 6-9; landlines can't receive the code.
    return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
  }
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

/**
 * The key Arattai uses for a person: digits only, and a bare Indian mobile (98765 43210,
 * 098765 43210) gets its 91 so it matches the same number written with the country code.
 * Not E.164 and not validated. Stored values depend on it (chat ids, teacher sign-in lookup
 * hashes), so its output must never change. The CommonJS server code keeps a copy in
 * functions/src/arattai/provider.js; arattaiNumber.test.js keeps the two identical.
 */
export function arattaiNumber(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith('0')) return `91${d.slice(1)}`;
  return d;
}

// A run of digits as people type a number: optional + or 00, then digits with spaces, dots,
// brackets or hyphens between them ("(+91) 98765-43210", "0091 98765 43210").
const CANDIDATE = /(?:\+|\b00)?\d[\d\s().-]*\d/g;
const SEPARATOR = /[,/;|&]|\bor\b/i;
const COUNTRY_HINT = /\b(u\.?\s?k|u\.?\s?s\.?a?|u\.?a\.?e|uae|dubai|qatar|oman|kuwait|saudi|singapore|malaysia|canada|australia|aus|germany|abroad|foreign|nri)\b/i;
const digitsOf = (s) => s.replace(/\D/g, '');

/**
 * Every number in a phone field, which may hold several ("98765 43210, 91234 56789"), notes
 * ("8122071413 (U.K.-7818983457)") or junk ("-"). phones: usable numbers as E.164, in order,
 * without repeats. problems: the bits that look like a number but aren't one we can use (too
 * short, foreign without a +, or labelled with words we can't interpret), as typed, so a
 * form can say what to fix.
 */
export function parsePhones(raw) {
  const text = String(raw ?? '');
  const phones = [];
  const problems = [];
  const add = (p) => { if (!phones.includes(p)) phones.push(p); };
  let lastEnd = 0;
  for (const m of text.matchAll(CANDIDATE)) {
    const candidate = m[0].replace(/[\s().-]+$/, '').trim();
    // A country named right before a number ("U.K.-7818983457") means it isn't Indian; don't
    // guess its code. Other words ("Mob: 98765 43210") are just labels.
    const before = text.slice(lastEnd, m.index).split(SEPARATOR).pop();
    lastEnd = m.index + m[0].length;
    if (COUNTRY_HINT.test(before)) { problems.push(before.replace(/^[\s(]+/, '') + candidate); continue; }
    const one = normalizePhone(candidate);
    if (one) { add(one); continue; }
    // Two numbers with only spaces between them: every 10-digit block must be a mobile.
    const d = digitsOf(candidate);
    const blocks = d.length > 10 && d.length % 10 === 0 ? d.match(/\d{10}/g).map((b) => normalizePhone(b)) : [];
    if (blocks.length && blocks.every(Boolean)) { blocks.forEach(add); continue; }
    problems.push(candidate);
  }
  return { phones, problems };
}

/** Every usable number in a field that may hold more than one ("98765 43210 / 91234 56789"). */
export function phonesIn(raw) {
  return parsePhones(raw).phones;
}

/** How a number is shown: "+91 98765 43210" for an Indian mobile, the E.164 form otherwise. */
export function formatPhone(raw) {
  const p = normalizePhone(raw);
  if (!p) return String(raw ?? '').trim();
  return p.startsWith('+91') ? `+91 ${p.slice(3, 8)} ${p.slice(8)}` : p;
}

/** Every number in a field, formatted for display, joined by ", ". */
export function formatPhones(raw) {
  const { phones } = parsePhones(raw);
  return phones.length ? phones.map(formatPhone).join(', ') : String(raw ?? '').trim();
}

/**
 * What a phone field saves: its usable numbers as E.164, joined by ", " (readers accept that
 * and older free-typed values alike). problems as in parsePhones; a form should refuse to save
 * a field it changed while problems remain.
 */
export function toStoredPhones(raw) {
  const { phones, problems } = parsePhones(raw);
  return { value: phones.join(', '), problems };
}

/**
 * An admin can take a parent's access away without deleting their number from the
 * record: portalAccess.father === false. Missing means allowed, so every student
 * that existed before the portal gets access for both parents.
 */
export function hasPortalAccess(student, role) {
  return student?.portalAccess?.[role] !== false;
}

/** The numbers allowed to sign in for this student, sorted so the stored array is stable. */
export function portalPhonesFor(student) {
  const phones = PARENT_ROLES
    .filter(role => hasPortalAccess(student, role))
    .flatMap(role => phonesIn(student?.[`${role}Phone`]));
  return [...new Set(phones)].sort();
}
