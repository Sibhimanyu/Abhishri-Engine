// What onboarding a staff member writes, decided in one place. Staff sign in with email, with an Arattai code, both, or neither
// (docs/roles-and-permissions.md, docs/adr): with email (Google or password: needs an email,
// which is also the staff record's id, plus an allowed_users/{email} access record), with a
// one-time code on Arattai (teachers: needs their own mobile; the record gets a generated id and
// arattaiSignIn, and the server creates their account on first sign-in), or not at all.
import { normalizePhone } from '../../../functions/src/shared/phone.mjs';
import { phoneProblem } from './phoneFields';
import { ACCESS_ROLES, appRoleFor, roleIsEmailOnly } from './userAccess';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * form: { signInEmail, signInArattai (booleans), accessRole (with email sign-in; default teacher), name, email, phone, ...other staff fields }.
 * ctx: { newId: a fresh staff id for records not keyed by email,
 *        signInPhones: { e164: name } of active staff who already sign in with Arattai }.
 * Returns { error } or { error: null, staffId, staff, access: { id, data } | null }.
 */
export function planStaffOnboarding(form, { newId, signInPhones = {} } = {}) {
  const fail = (error) => ({ error, staffId: null, staff: null, access: null });
  const name = String(form.name || '').trim();
  if (!name) return fail('Full name is required.');

  const email = String(form.email || '').trim().toLowerCase();
  const rawPhone = String(form.phone || '').trim();
  if (email && !EMAIL_RE.test(email)) return fail('That email address doesn\'t look right.');
  if (rawPhone) {
    const problem = phoneProblem(rawPhone, { multiple: false });
    if (problem) return fail(`Mobile number: ${problem}`);
  }
  const phone = rawPhone ? normalizePhone(rawPhone) || '' : '';

  const byEmail = form.signInEmail === true;
  const byArattai = form.signInArattai === true;
  const staff = { ...form, name, email, phone, arattaiSignIn: false };
  delete staff.signInEmail;
  delete staff.signInArattai;
  delete staff.accessRole;
  const role = ACCESS_ROLES.some((r) => r.value === form.accessRole) ? form.accessRole : 'teacher';

  if (byEmail && !email) return fail('Enter the email they will sign in with.');
  if (byEmail && byArattai && roleIsEmailOnly(role)) return fail('Admins and front office sign in with email only. Turn off the Arattai code.');
  if (byArattai) {
    if (!phone) return fail('Enter their own mobile number: the sign-in code is sent there on Arattai.');
    const taken = signInPhones[phone];
    if (taken) return fail(`${taken} already signs in with this mobile number. Each person needs their own.`);
    staff.arattaiSignIn = true;
    // Their Arattai account's role (teacher or staff); admin/front office are never Arattai.
    staff.appRole = appRoleFor(role) || 'teacher';
  }
  if (byEmail) {
    return { error: null, staffId: email, staff, access: { id: email, data: { email, displayName: name, role } } };
  }
  return { error: null, staffId: newId, staff, access: null };
}
